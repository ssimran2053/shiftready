// KNOWN_ISSUES C21 (Sim, Nov 15, 2026): the seed refuses to write while the database still holds the
// Bed 12 patient under its legacy identifier. The guard only reads and refuses.
// Needs a reachable Postgres at DATABASE_URL (.env.local). Everything runs in a throwaway schema.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { renamePatientId } from '@/scripts/rename-patient-id';
import { seed } from '@/scripts/seed';
import { assertNoLegacyPatient, LEGACY_PATIENT_IDS, LegacyPatientIdError, loadChartFiles, writeChart } from '@/scripts/synthea-to-chart';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/seed-legacy-guard.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SCHEMA = `c21_guard_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const NEW = 'synthetic-bed12';
const OLD = 'synthea-bed12';

describe('the legacy identifier list', () => {
  it('names synthea-bed12 as the one legacy id of synthetic-bed12', () => {
    expect(LEGACY_PATIENT_IDS).toEqual({ [NEW]: [OLD] });
  });

  it('the content files use the new identifier, so the guard is looking for the right patient', () => {
    const chart = loadChartFiles(path.join(ROOT, 'content/fhir/bed12.bundle.json'), path.join(ROOT, 'content/charts/bed12.overlay.json'));
    expect(chart.patient.synthea_id).toBe(NEW);
  });
});

describe.skipIf(!url)('seed guard against a legacy patient identifier', () => {
  let admin: Sql;
  let sql: Sql;
  let links: Awaited<ReturnType<typeof relationships>>;

  /** One line per table: row count and a hash of every row with its transaction id. Any write changes it. */
  const fingerprint = async () => {
    const tables = await sql<{ table_name: string }[]>`
      select table_name from information_schema.tables where table_schema = ${SCHEMA} and table_type = 'BASE TABLE' order by 1`;
    const out: Record<string, string> = {};
    for (const { table_name } of tables) {
      const [r] = await sql.unsafe<{ n: number; h: string | null }[]>(
        `select count(*)::int as n, md5(string_agg(x::text || ':' || x.xmin::text, '|' order by x::text)) as h from "${table_name}" x`,
      );
      out[table_name] = `${r!.n}:${r!.h ?? '-'}`;
    }
    return out;
  };
  const relationships = async () => ({
    patients: await sql<{ id: string; synthea_id: string }[]>`select id, synthea_id from patients order by synthea_id`,
    lines: await sql<{ id: string; patient_id: string; line_no: number }[]>`select id, patient_id, line_no from chart_lines order by line_no`,
    scenarios: await sql<{ id: string; patient_id: string }[]>`select id, patient_id from scenarios order by id`,
    keyItems: await sql<{ id: string; chart_line_id: string | null }[]>`select id, chart_line_id from scoring_key_items order by id`,
    feedbackItems: await sql<{ id: string; chart_line_id: string | null }[]>`select id, chart_line_id from feedback_items order by id`,
    attempts: await sql<{ id: string; scenario_id: string }[]>`select id, scenario_id from attempts order by id`,
  });
  const chart = () => loadChartFiles(path.join(ROOT, 'content/fhir/bed12.bundle.json'), path.join(ROOT, 'content/charts/bed12.overlay.json'));

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(sql);
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  it('a fresh database seeds normally and gets the new identifier', async () => {
    expect((await sql<{ n: number }[]>`select count(*)::int as n from patients`)[0]!.n).toBe(0);
    await expect(assertNoLegacyPatient(sql, NEW)).resolves.toBeUndefined();
    const s = await seed(sql, { asOf: AS_OF });
    expect(s.chartLines).toBe(20);
    links = await relationships();
    expect(links.patients.map((p) => p.synthea_id)).toEqual([NEW]);
    expect(links.lines).toHaveLength(20);
    expect(links.keyItems.filter((k) => k.chart_line_id)).toHaveLength(11);
    expect(links.feedbackItems).toHaveLength(132);
    expect(links.attempts).toHaveLength(12);
  });

  it('a database holding only the new identifier reseeds normally, on the same ids', async () => {
    await seed(sql, { asOf: AS_OF });
    expect(await relationships()).toEqual(links);
  });

  it('the guard itself writes nothing, whatever it finds', async () => {
    const before = await fingerprint();
    await assertNoLegacyPatient(sql, NEW);
    await assertNoLegacyPatient(sql, 'some-other-patient');
    expect(await fingerprint()).toEqual(before);
  });

  describe('when the database still holds the legacy identifier', () => {
    beforeAll(async () => {
      // Put the schema into the state of a database seeded before the rename.
      const r = await renamePatientId(sql, NEW, OLD, { apply: true });
      expect(r.status).toBe('renamed');
      expect((await relationships()).patients.map((p) => p.synthea_id)).toEqual([OLD]);
    });

    it('the seed refuses before its first write and the database is unchanged', async () => {
      const before = await fingerprint();
      const run = seed(sql, { asOf: AS_OF });
      await expect(run).rejects.toBeInstanceOf(LegacyPatientIdError);
      expect(await fingerprint()).toEqual(before);
      // Units and profiles are the seed's first two steps: their rows were not rewritten either.
      expect(before.units).toBe((await fingerprint()).units);
      expect(before.profiles).toBe((await fingerprint()).profiles);
    });

    it('the message tells the operator to run the rename dry run, review it, then apply', async () => {
      const error = await seed(sql, { asOf: AS_OF }).then(() => null, (e: Error) => e);
      expect(error).toBeInstanceOf(LegacyPatientIdError);
      const message = error!.message;
      expect(message).toContain(`still holds the patient as "${OLD}"`);
      expect(message).toContain('Nothing was written.');
      expect(message).toContain(`dry run: pnpm tsx scripts/rename-patient-id.ts --from ${OLD} --to ${NEW}`);
      expect(message).toContain('read the report');
      expect(message).toContain('--apply');
      expect(message).toContain('separately reviewed step');
      // The dry run comes before the apply in the instruction.
      expect(message.indexOf('dry run')).toBeLessThan(message.indexOf('--apply'));
    });

    it('writing the chart directly is refused too, and creates no second patient', async () => {
      const before = await fingerprint();
      await expect(writeChart(sql, chart())).rejects.toBeInstanceOf(LegacyPatientIdError);
      expect(await fingerprint()).toEqual(before);
      expect((await sql<{ n: number }[]>`select count(*)::int as n from patients`)[0]!.n).toBe(1);
    });

    it('with both identifiers present it refuses and asks for manual resolution, changing nothing', async () => {
      const [extra] = await sql<{ id: string }[]>`
        insert into patients (synthea_id, display_name, fhir_bundle_json, chart_json)
        values (${NEW}, 'C21 guard fixture', '{}'::jsonb, '{}'::jsonb) returning id`;
      const before = await fingerprint();
      const error = await seed(sql, { asOf: AS_OF }).then(() => null, (e: Error) => e);
      expect(error).toBeInstanceOf(LegacyPatientIdError);
      expect(error!.message).toContain(`Both "${OLD}" and "${NEW}" exist`);
      expect(error!.message).toContain('Nothing was written.');
      expect(error!.message).toContain('resolved by hand');
      expect(error!.message).not.toContain('--apply');
      await expect(writeChart(sql, chart())).rejects.toThrow(/Both .* exist/);
      expect(await fingerprint()).toEqual(before);
      expect((await relationships()).patients.map((p) => p.synthea_id)).toEqual([OLD, NEW]);
      // Test cleanup of the fixture row, in the throwaway schema. Nothing in the product deletes it.
      await sql`delete from patients where id = ${extra!.id}`;
    });

    it('after the reviewed rename, the seed runs again and keeps every id and relationship', async () => {
      const dry = await renamePatientId(sql, OLD, NEW, { apply: false });
      expect(dry).toMatchObject({ status: 'renamed', applied: false });
      await expect(seed(sql, { asOf: AS_OF })).rejects.toBeInstanceOf(LegacyPatientIdError); // a dry run changes nothing
      const applied = await renamePatientId(sql, OLD, NEW, { apply: true });
      expect(applied).toMatchObject({ status: 'renamed', applied: true, patientId: links.patients[0]!.id });
      const s = await seed(sql, { asOf: AS_OF });
      expect(s.chartLines).toBe(20);
      // Same patient uuid, same 20 chart line ids, same key-item, feedback-item, scenario and attempt links.
      expect(await relationships()).toEqual(links);
      expect((await sql<{ n: number }[]>`select count(*)::int as n from patients p where p::text like ${`%${OLD}%`}`)[0]!.n).toBe(0);
    });
  });
});

// Static checks, no database.
describe('guard source', () => {
  const importer = readFileSync(path.join(ROOT, 'scripts/synthea-to-chart.ts'), 'utf8');
  const seedSource = readFileSync(path.join(ROOT, 'scripts/seed.ts'), 'utf8');
  const start = importer.indexOf('export async function assertNoLegacyPatient');
  const guard = importer.slice(start, importer.indexOf('\n}\n', start));

  it('the guard only selects: it cannot rename, delete or merge', () => {
    expect(start).toBeGreaterThan(-1);
    expect(guard).toContain('select synthea_id from patients');
    expect(guard.replace(/'[^']*'|`[^`]*Nothing was written[^`]*`/g, '')).not.toMatch(/\b(insert|update|delete|truncate|alter|drop)\b/i);
    expect(guard).not.toMatch(/renamePatientId|sql\.begin/);
  });

  it('the seed calls the guard before its first write', () => {
    const call = seedSource.indexOf('await assertNoLegacyPatient(sql, chart.patient.synthea_id);');
    expect(call).toBeGreaterThan(-1);
    expect(call).toBeLessThan(seedSource.indexOf('insert into'));
    expect(call).toBeLessThan(seedSource.indexOf('sql.begin'));
  });

  it('the seed gained no deletion and no rename for this', () => {
    expect(seedSource).not.toMatch(/rename-patient-id|renamePatientId|synthea-bed12/);
    expect(seedSource).not.toMatch(/delete from patients/i);
  });
});
