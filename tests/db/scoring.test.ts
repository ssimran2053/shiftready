// Ticket B4 (REQ-FUNC-025, 026, 027, 129, 131; REQ-NONFUNC-005). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in throwaway schemas. Providers are fakes: no network, no key, no paid call.

import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { logPreflight, ModelActionError, ProviderError, runModelAction, type ModelActionSpec, type RunMetadata } from '@/lib/audit';
import { loadLocalEnv, migrate, MIGRATIONS_DIR } from '@/scripts/migrate';
import { seed } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/scoring.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const MODEL = 'claude-sonnet-5-5';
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

describe.skipIf(!url)('B4 audit additions (lib/audit.ts)', () => {
  const SCHEMA = schemaName('audit');
  let admin: Sql;
  let sql: Sql;
  const meta: RunMetadata = { schema: 1, model: MODEL, sdkVersion: 'test', effort: 'medium', thinking: 'adaptive', maxTokens: 500, promptVersion: 'p.v2', promptHash: 'h' };
  const quiet = { log: () => {}, env: {} };
  const spec = (over: Partial<ModelActionSpec> = {}): ModelActionSpec => ({
    actorId: randomUUID(),
    flow: 'handoff_score',
    bounds: { model: MODEL, maxInputTokens: 500, maxOutputTokens: 500, attempts: 2 },
    inputTokens: 300,
    runMetadata: meta,
    inputRef: 'attempt:x:run:y',
    ...over,
  });

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 4, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(sql);
    await seed(sql, { asOf: AS_OF });
    await sql`insert into model_prices values (${MODEL}, 2000000, 10000000)`;
    await sql`update access_limits set kill_switch = false, daily_budget_microusd = 1000000000, total_budget_microusd = 1000000000`;
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  it('a final ProviderError is audited once and ends the action: one marker, no second call, reservation kept', async () => {
    const provider = vi.fn(async () => {
      throw new ProviderError('run_superseded', undefined, true);
    });
    const err = await runModelAction(sql, spec(), provider, quiet).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ModelActionError);
    expect(err).toMatchObject({ reason: 'provider_failed' });
    expect(provider).toHaveBeenCalledTimes(1);
    const id = (err as ModelActionError).actionId;
    const rows = await sql<{ output_json: unknown; input_tokens: number | null }[]>`select output_json, input_tokens from audit_log where request_id = ${id}`;
    expect(rows).toEqual([{ output_json: { attempt: 1, ok: false, error: 'run_superseded' }, input_tokens: null }]);
    const [u] = await sql<{ attempts_started: number; actual_microusd: string | null }[]>`select attempts_started, actual_microusd from model_usage where action_id = ${id}`;
    expect(u).toEqual({ attempts_started: 1, actual_microusd: null });
  });

  it('a ProviderError without `final` still gets its one retry (behavior unchanged)', async () => {
    const provider = vi.fn(async (attempt: number) => {
      if (attempt === 1) throw new ProviderError('bad output', { inputTokens: 10, outputTokens: 10 });
      return { output: 'ok', usage: { inputTokens: 10, outputTokens: 10 } };
    });
    const r = await runModelAction(sql, spec(), provider, quiet);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(r).toMatchObject({ output: 'ok', attempts: 2, settled: true });
  });

  it('logPreflight writes one estimate row with its own request_id and reserves nothing', async () => {
    const actor = randomUUID();
    const usageBefore = (await sql`select count(*)::int as n from model_usage`)[0]!.n;
    const resBefore = (await sql`select count(*)::int as n from action_reservations`)[0]!.n;
    const r = await logPreflight(sql, {
      actorId: actor, flow: 'handoff_score_preflight', model: MODEL, runMetadata: meta, keyVersion: '1.0',
      inputRef: 'attempt:a:run:b', inputTokens: 1234, latencyMs: 5, outputExtra: { fake: true },
    });
    const rows = await sql`select id, request_id, actor_id, flow, model, prompt_version, input_ref, key_version, request_config, output_json, input_tokens, output_tokens
                             from audit_log where actor_id = ${actor}`;
    expect(rows).toEqual([{
      id: r.id, request_id: r.requestId, actor_id: actor, flow: 'handoff_score_preflight', model: MODEL, prompt_version: 'p.v2',
      input_ref: 'attempt:a:run:b', key_version: '1.0', request_config: meta, output_json: { fake: true, estimate: true },
      input_tokens: 1234, output_tokens: null,
    }]);
    expect(r.requestId).not.toBe(r.id);
    expect((await sql`select count(*)::int as n from model_usage`)[0]!.n).toBe(usageBefore);
    expect((await sql`select count(*)::int as n from action_reservations`)[0]!.n).toBe(resBefore);
  });
});
