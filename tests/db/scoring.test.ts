// Ticket B4 (REQ-FUNC-025, 026, 027, 129, 131; REQ-NONFUNC-005). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in throwaway schemas. Providers are fakes: no network, no key, no paid call.

import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLocalEnv, migrate, MIGRATIONS_DIR } from '@/scripts/migrate';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/scoring.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const schemaName = (tag: string) => `b4_${tag}_${randomUUID().replace(/-/g, '').slice(0, 10)}`;

describe.skipIf(!url)('B4 migration 0003_scoring_runs', () => {
  let admin: Sql;
  const schemas: string[] = [];
  const clients: Sql[] = [];
  let earlyDir = '';

  async function fresh(tag: string): Promise<Sql> {
    const name = schemaName(tag);
    await admin.unsafe(`create schema ${name}`);
    schemas.push(name);
    const c = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: name } });
    clients.push(c);
    return c;
  }

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    // A directory holding only 0001 and 0002: the state of a database before B4.
    earlyDir = mkdtempSync(path.join(tmpdir(), 'b4-mig-'));
    for (const f of ['0001_lean_schema.sql', '0002_guest_access.sql']) copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(earlyDir, f));
  });

  afterAll(async () => {
    for (const c of clients) await c.end({ timeout: 5 });
    for (const s of schemas) await admin?.unsafe(`drop schema if exists ${s} cascade`);
    await admin?.end({ timeout: 5 });
    if (earlyDir) rmSync(earlyDir, { recursive: true, force: true });
  });

  it('refuses a database that already has duplicate feedback, and changes and deletes nothing', async () => {
    const sql = await fresh('dup');
    expect(await migrate(sql, earlyDir)).toEqual(['0001_lean_schema.sql', '0002_guest_access.sql']);
    // Simulate a database where the 0001 index was dropped and an attempt got two feedback rows.
    await sql`drop index one_feedback_per_attempt`;
    const [u] = await sql<{ id: string }[]>`insert into units (name) values ('Mig unit') returning id`;
    const pid = randomUUID();
    await sql`insert into profiles (id, display_name, role, unit_id) values (${pid}, 'Mig learner', 'learner', ${u!.id})`;
    const [p] = await sql<{ id: string }[]>`
      insert into patients (synthea_id, display_name, fhir_bundle_json, chart_json) values ('mig', 'Mig', '{}', '{}') returning id`;
    const [s] = await sql<{ id: string }[]>`
      insert into scenarios (type, title, patient_id, unit_id, version) values ('handoff', 'Mig', ${p!.id}, ${u!.id}, '1') returning id`;
    const [a] = await sql<{ id: string }[]>`insert into attempts (learner_id, scenario_id, kind) values (${pid}, ${s!.id}, 'handoff') returning id`;
    for (const v of ['k1', 'k2']) {
      await sql`insert into feedback (attempt_id, model, prompt_version, key_version, coverage_json) values (${a!.id}, 'm', 'p', ${v}, '{}')`;
    }
    const before = await sql`select * from feedback order by key_version`;

    await expect(migrate(sql)).rejects.toThrow(/0003_scoring_runs refused: 1 attempt\(s\) have more than one feedback row/);

    expect(await sql`select * from feedback order by key_version`).toEqual(before);
    expect((await sql<{ name: string }[]>`select name from schema_migrations order by 1`).map((r) => r.name)).toEqual([
      '0001_lean_schema.sql',
      '0002_guest_access.sql',
    ]);
    const cols = await sql`
      select 1 from information_schema.columns
       where table_schema = current_schema() and column_name in ('scoring_run_id', 'scoring_json', 'evidence_char_end', 'hold_json')`;
    expect(cols).toHaveLength(0);
  });

  it('migrates a clean database, and a second run has nothing pending', async () => {
    const sql = await fresh('clean');
    expect(await migrate(sql)).toEqual(['0001_lean_schema.sql', '0002_guest_access.sql', '0003_scoring_runs.sql']);
    expect(await migrate(sql)).toEqual([]);
  });
});
