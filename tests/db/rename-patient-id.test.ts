// KNOWN_ISSUES C21 (Sim, Nov 15, 2026): the Bed 12 patient's external identifier is renamed in place.
// Needs a reachable Postgres at DATABASE_URL (.env.local). Everything runs in throwaway schemas.
//
// The tests start from whatever identifier the seed produces today and rename it, so they hold both
// before and after the content files switch to the new identifier.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describeTarget, PatientRenameError, renamePatientId } from '@/scripts/rename-patient-id';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed } from '@/scripts/seed';
import { writeChart, type Chart, type ChartLineRow } from '@/scripts/synthea-to-chart';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/rename-patient-id.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const tag = randomUUID().replace(/-/g, '').slice(0, 12);
const SCHEMA = `c21_test_${tag}`;
const FRESH = `c21_fresh_${tag}`;
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const NEW_ID = 'synthetic-bed12';

describe('renamePatientId input checks (no database)', () => {
  const none = null as unknown as Sql;
  it.each([
    ['same id twice', 'synthea-bed12', 'synthea-bed12'],
    ['one inside the other', 'bed12', 'synthetic-bed12'],
    ['the other inside the one', 'synthetic-bed12-old', 'synthetic-bed12'],
    ['upper case', 'Synthea-bed12', 'synthetic-bed12'],
    ['a quote', "synthea'-bed12", 'synthetic-bed12'],
    ['a regex character', 'synthea.bed12', 'synthetic-bed12'],
    ['too short', 'ab', 'synthetic-bed12'],
    ['empty', '', 'synthetic-bed12'],
  ])('refuses %s before touching the database', async (_name, from, to) => {
    await expect(renamePatientId(none, from, to, { apply: true })).rejects.toBeInstanceOf(PatientRenameError);
  });

  it('describes the target without credentials', () => {
    const shown = describeTarget('postgres://someuser:topsecret@db.example.com:6543/postgres?sslmode=require');
    expect(shown).toBe('db.example.com:6543/postgres');
    expect(shown).not.toMatch(/someuser|topsecret/);
    expect(describeTarget('postgres://u:p@localhost/shiftready')).toBe('localhost:5432/shiftready');
  });
});

describe.skipIf(!url)('renamePatientId on a seeded database', () => {
  let admin: Sql;
  let sql: Sql;
  let OLD = '';
  let TO = '';
  let patientId = '';
  let before: Awaited<ReturnType<typeof snapshot>>;
  let lineRowsBefore: (ChartLineRow & { id: string })[] = [];

  const snapshot = async () => ({
    patients: await sql<{ id: string; synthea_id: string; xmin: string; body: string }[]>`
      select id, synthea_id, xmin::text as xmin, md5(fhir_bundle_json::text || chart_json::text) as body from patients order by id`,
    lines: await sql<{ id: string; line_no: number; ref: string | null; xmin: string }[]>`
      select id, line_no, fhir_resource_ref as ref, xmin::text as xmin from chart_lines order by patient_id, line_no`,
    keyItems: await sql<{ id: string; chart_line_id: string | null }[]>`select id, chart_line_id from scoring_key_items order by id`,
    feedbackItems: await sql<{ id: string; chart_line_id: string | null }[]>`select id, chart_line_id from feedback_items order by id`,
    scenarios: await sql<{ id: string; patient_id: string }[]>`select id, patient_id from scenarios order by id`,
    attempts: (await sql<{ n: number }[]>`select count(*)::int as n from attempts`)[0]!.n,
  });
  /** Every table of the schema with at least one row whose text holds `needle`. */
  const tablesHolding = async (needle: string) => {
    const tables = await sql<{ table_name: string }[]>`
      select table_name from information_schema.tables where table_schema = ${SCHEMA} and table_type = 'BASE TABLE' order by 1`;
    const found: string[] = [];
    for (const { table_name } of tables) {
      const [r] = await sql.unsafe<{ n: number }[]>(`select count(*)::int as n from "${table_name}" x where x::text like $1`, [`%${needle}%`]);
      if (r!.n > 0) found.push(table_name);
    }
    return found;
  };
  const fixturePatient = (id: string, bundle: unknown) =>
    sql<{ id: string }[]>`
      insert into patients (synthea_id, display_name, fhir_bundle_json, chart_json)
      values (${id}, 'C21 fixture', ${sql.json(bundle as never)}, '{}'::jsonb) returning id`;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(sql);
    await seed(sql, { asOf: AS_OF });
    const patients = await sql<{ id: string; synthea_id: string }[]>`select id, synthea_id from patients`;
    expect(patients).toHaveLength(1);
    OLD = patients[0]!.synthea_id;
    patientId = patients[0]!.id;
    TO = OLD === NEW_ID ? 'renamed-test-bed12' : NEW_ID;
    before = await snapshot();
    lineRowsBefore = await sql<(ChartLineRow & { id: string })[]>`
      select id, line_no, section, label, value, fhir_resource_ref, loinc_code, is_abnormal from chart_lines where patient_id = ${patientId} order by line_no`;
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.unsafe(`drop schema if exists ${FRESH} cascade`);
    await admin?.end({ timeout: 5 });
  });

  it('starts from a seeded patient with rows that depend on it', () => {
    expect(before.lines).toHaveLength(20);
    expect(before.keyItems.filter((k) => k.chart_line_id).length).toBe(11);
    expect(before.feedbackItems.length).toBe(132);
    expect(before.scenarios).toEqual([{ id: before.scenarios[0]!.id, patient_id: patientId }]);
    expect(before.attempts).toBe(12);
  });

  it('a dry run reports the rename and changes nothing', async () => {
    const r = await renamePatientId(sql, OLD, TO, { apply: false });
    expect(r).toMatchObject({ status: 'renamed', applied: false, from: OLD, to: TO, patientId, untouched: { chartLines: 20, scenarios: 1 }, otherReferences: [] });
    expect(r.replaced.bundleOccurrences).toBe(46);
    expect(r.replaced.chartJsonOccurrences).toBe(1);
    expect(r.replaced.chartLineRefs).toBe(1);
    expect(await snapshot()).toEqual(before);
    expect(await tablesHolding(TO)).toEqual([]);
  });

  it('answers nothing_to_rename when neither identifier exists, and changes nothing', async () => {
    const r = await renamePatientId(sql, 'no-such-old-id', 'no-such-new-id', { apply: true });
    expect(r).toMatchObject({ status: 'nothing_to_rename', applied: false, patientId: null });
    expect(await snapshot()).toEqual(before);
  });

  it('fails clearly when both identifiers already exist, and changes nothing', async () => {
    const [extra] = await fixturePatient(TO, { note: 'a second patient that already has the new id' });
    const withBoth = await snapshot();
    const attempt = renamePatientId(sql, OLD, TO, { apply: true });
    await expect(attempt).rejects.toBeInstanceOf(PatientRenameError);
    await expect(renamePatientId(sql, OLD, TO, { apply: true })).rejects.toThrow(/Both .* exist\. Nothing was changed/);
    expect(await snapshot()).toEqual(withBoth);
    // Test cleanup of the fixture row only, in the throwaway schema. The script itself never deletes.
    await sql`delete from patients where id = ${extra!.id}`;
    expect(await snapshot()).toEqual(before);
  });

  it('refuses when the old identifier is part of a longer one in the stored data', async () => {
    const [p] = await fixturePatient('amb-old-1', { id: 'amb-old-1', other: 'Patient/amb-old-12' });
    const state = await snapshot();
    await expect(renamePatientId(sql, 'amb-old-1', 'amb-new-1', { apply: true })).rejects.toThrow(/inside a longer identifier/);
    expect(await snapshot()).toEqual(state);
    await sql`delete from patients where id = ${p!.id}`;
  });

  it('refuses when the new identifier exists but old references are still stored', async () => {
    const [p] = await fixturePatient('left-new-1', { id: 'left-new-1', subject: 'Patient/left-old-1' });
    await expect(renamePatientId(sql, 'left-old-1', 'left-new-1', { apply: true })).rejects.toThrow(/still stored in: patients\.fhir_bundle_json/);
    await sql`delete from patients where id = ${p!.id}`;
    expect(await snapshot()).toEqual(before);
  });

  it('renames in place: same internal ids, same relationships, no old identifier left anywhere', async () => {
    const expectedBundle = (await sql<{ b: string }[]>`select fhir_bundle_json::text as b from patients where id = ${patientId}`)[0]!.b.replaceAll(OLD, TO);
    const r = await renamePatientId(sql, OLD, TO, { apply: true });
    expect(r).toMatchObject({
      status: 'renamed', applied: true, patientId,
      replaced: { bundleOccurrences: 46, chartJsonOccurrences: 1, chartLineRefs: 1 },
      untouched: { chartLines: 20, scenarios: 1 }, otherReferences: [],
    });
    const after = await snapshot();
    // One patient, the same uuid, the new external id.
    expect(after.patients.map((p) => [p.id, p.synthea_id])).toEqual([[patientId, TO]]);
    // Same 20 chart lines by id; only line #1's reference changed, and only that row was written.
    expect(after.lines.map((l) => l.id)).toEqual(before.lines.map((l) => l.id));
    const changed = after.lines.filter((l, i) => l.xmin !== before.lines[i]!.xmin);
    expect(changed.map((l) => [l.line_no, l.ref])).toEqual([[1, `Patient/${TO}`]]);
    expect(after.lines.filter((l, i) => l.ref !== before.lines[i]!.ref).map((l) => l.line_no)).toEqual([1]);
    // Everything that points at the patient or its lines is untouched.
    expect(after.keyItems).toEqual(before.keyItems);
    expect(after.feedbackItems).toEqual(before.feedbackItems);
    expect(after.scenarios).toEqual(before.scenarios);
    expect(after.attempts).toBe(before.attempts);
    // The stored bundle is the old one with the identifier swapped, nothing else.
    const [stored] = await sql<{ b: string; c: string }[]>`select fhir_bundle_json::text as b, chart_json::text as c from patients where id = ${patientId}`;
    expect(stored!.b).toBe(expectedBundle);
    expect(stored!.b.split(TO).length - 1).toBe(46);
    expect(stored!.c).toContain(`Patient/${TO}`);
    // Whole schema: the old identifier is gone, the new one is only on the patient and its chart line.
    expect(await tablesHolding(OLD)).toEqual([]);
    expect(await tablesHolding(TO)).toEqual(['chart_lines', 'patients']);
  });

  it('a second run answers already_renamed and writes nothing', async () => {
    const state = await snapshot();
    const r = await renamePatientId(sql, OLD, TO, { apply: true });
    expect(r).toMatchObject({ status: 'already_renamed', applied: false, patientId, replaced: { bundleOccurrences: 0, chartJsonOccurrences: 0, chartLineRefs: 0 } });
    expect(await snapshot()).toEqual(state);
  });

  it('a reseed with the new identifier lands on the same patient and the same chart lines', async () => {
    const [row] = await sql<{ display_name: string; fhir_bundle_json: Chart['patient']['fhir_bundle_json']; chart_json: Chart['patient']['chart_json'] }[]>`
      select display_name, fhir_bundle_json, chart_json from patients where id = ${patientId}`;
    const chart: Chart = {
      patient: { synthea_id: TO, display_name: row!.display_name, fhir_bundle_json: row!.fhir_bundle_json, chart_json: row!.chart_json, is_synthetic: true },
      lines: lineRowsBefore.map(({ id: _id, ...l }) => ({ ...l, fhir_resource_ref: l.fhir_resource_ref?.replaceAll(OLD, TO) ?? null })),
    };
    expect(await writeChart(sql, chart)).toBe(patientId);
    const after = await snapshot();
    expect(after.patients.map((p) => [p.id, p.synthea_id])).toEqual([[patientId, TO]]);
    expect(after.lines.map((l) => l.id)).toEqual(before.lines.map((l) => l.id));
    expect(after.keyItems).toEqual(before.keyItems);
    expect(after.feedbackItems).toEqual(before.feedbackItems);
  });

  it('without the rename, the same reseed would create a second patient (why the order matters)', async () => {
    const [row] = await sql<{ display_name: string; fhir_bundle_json: Chart['patient']['fhir_bundle_json']; chart_json: Chart['patient']['chart_json'] }[]>`
      select display_name, fhir_bundle_json, chart_json from patients where id = ${patientId}`;
    const other = 'another-new-bed12';
    const chart: Chart = {
      patient: { synthea_id: other, display_name: row!.display_name, fhir_bundle_json: row!.fhir_bundle_json, chart_json: row!.chart_json, is_synthetic: true },
      lines: lineRowsBefore.map(({ id: _id, ...l }) => l),
    };
    const secondId = await writeChart(sql, chart);
    expect(secondId).not.toBe(patientId);
    expect((await sql<{ n: number }[]>`select count(*)::int as n from patients`)[0]!.n).toBe(2);
    // Test cleanup in the throwaway schema.
    await sql`delete from chart_lines where patient_id = ${secondId}`;
    await sql`delete from patients where id = ${secondId}`;
  });

  it('on a fresh database there is nothing to rename, and the seed path then creates the new identifier', async () => {
    await admin.unsafe(`create schema ${FRESH}`);
    const fresh = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: FRESH } });
    try {
      await migrate(fresh);
      const r = await renamePatientId(fresh, 'synthea-bed12', NEW_ID, { apply: true });
      expect(r).toMatchObject({ status: 'nothing_to_rename', patientId: null });
      expect((await fresh<{ n: number }[]>`select count(*)::int as n from patients`)[0]!.n).toBe(0);
      const [row] = await sql<{ display_name: string; fhir_bundle_json: Chart['patient']['fhir_bundle_json']; chart_json: Chart['patient']['chart_json'] }[]>`
        select display_name, fhir_bundle_json, chart_json from patients where id = ${patientId}`;
      const chart: Chart = {
        patient: { synthea_id: NEW_ID, display_name: row!.display_name, fhir_bundle_json: row!.fhir_bundle_json, chart_json: row!.chart_json, is_synthetic: true },
        lines: lineRowsBefore.map(({ id: _id, ...l }) => ({ ...l, fhir_resource_ref: l.fhir_resource_ref?.replaceAll(OLD, NEW_ID) ?? null })),
      };
      await writeChart(fresh, chart);
      expect(await fresh<{ ref: string }[]>`select fhir_resource_ref as ref from chart_lines where line_no = 1`).toEqual([{ ref: `Patient/${NEW_ID}` }]);
      expect(await fresh<{ synthea_id: string }[]>`select synthea_id from patients`).toEqual([{ synthea_id: NEW_ID }]);
      expect((await renamePatientId(fresh, 'synthea-bed12', NEW_ID, { apply: true })).status).toBe('already_renamed');
    } finally {
      await fresh.end({ timeout: 5 });
    }
  });
});

// Static: the script must not delete, and the seed must not gain an automatic deletion for this.
describe('rename script source', () => {
  it('contains no delete, truncate or drop statement', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const source = readFileSync(path.resolve(import.meta.dirname, '../../scripts/rename-patient-id.ts'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(code).not.toMatch(/delete\s+from|truncate|drop\s+(table|schema)/i);
  });
});
