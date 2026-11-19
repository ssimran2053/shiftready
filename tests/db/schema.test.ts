// Ticket L1.1 (F017, F072, F114, N036). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Runs every migration inside a throwaway schema, so the database's public schema is untouched.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLocalEnv, migrate, MIGRATIONS_DIR } from '@/scripts/migrate';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/schema.test.ts skipped: DATABASE_URL is not set (.env.local).');

const SCHEMA = `l11_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;

const EXPECTED_TABLES = [
  // access_limits, guest_profiles, model_prices, model_usage come from 0002_guest_access.sql (L1.2).
  // demo_accounts, login_attempts, user_sessions come from 0005_demo_accounts.sql (L1.2 follow-up).
  'access_limits', 'action_reservations', 'attempts', 'audit_log', 'backtest_runs', 'chart_lines', 'demo_accounts',
  'educator_reviews', 'feedback', 'feedback_items', 'guest_profiles', 'incident_feed_status', 'incident_reports', 'login_attempts',
  'model_prices', 'model_usage', 'patients', 'preceptor_weekly_digests', 'profiles', 'reviewer_signoffs', 'scenario_secrets',
  'scenarios', 'schema_migrations', 'scoring_key_items', 'scoring_keys', 'unit_warnings', 'units', 'user_sessions',
];

const EXCLUDED_TABLES = [
  'policies', 'policy_versions', 'policy_chunks', 'qa_answers', 'escalation_rules', 'voice_leases',
  'competency_frameworks', 'learner_skill_snapshots', 'content_revisions',
];

// SDD §12.2 L964-970.
const EXPECTED_ENUMS: Record<string, string[]> = {
  user_role: ['learner', 'educator', 'clinical_reviewer', 'admin'],
  content_status: ['draft', 'approved', 'retired'],
  verdict: ['covered', 'partial', 'missed', 'blocked_by_unrecognized_cue'],
  triage_tier: ['auto_approved', 'standard_sample', 'priority_review'],
  cue_family: ['deterioration_recognition', 'handoff_completeness', 'fall_safety', 'medication_safety'],
  incident_category: ['delayed_escalation', 'missed_lab_followup', 'handoff_omission', 'fall', 'medication_event'],
  warning_level: ['none', 'watch', 'alert'],
};

function one<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (row === undefined) throw new Error('expected one row');
  return row;
}

describe.skipIf(!url)('L1.1 schema (db/migrations)', () => {
  let admin: ReturnType<typeof postgres>;
  let sql: ReturnType<typeof postgres>;
  let firstRun: string[] = [];
  let unitId = '';

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    firstRun = await migrate(sql);
    unitId = one(await sql<{ id: string }[]>`insert into units (name) values ('Test Unit') returning id`).id;
  });

  afterAll(async () => {
    await sql?.end();
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end();
  });

  it('applies each migration once and is a no-op on re-run', async () => {
    expect(firstRun).toEqual(['0001_lean_schema.sql', '0002_guest_access.sql', '0003_scoring_runs.sql', '0004_guest_huddle_cleanup.sql', '0005_demo_accounts.sql', '0006_app_role.sql']);
    expect(await migrate(sql)).toEqual([]);
  });

  it('creates exactly the lean table set', async () => {
    const rows = await sql<{ t: string }[]>`
      select table_name as t from information_schema.tables
      where table_schema = ${SCHEMA} and table_type = 'BASE TABLE' order by 1`;
    expect(rows.map((r) => r.t)).toEqual(EXPECTED_TABLES);
    for (const t of EXCLUDED_TABLES) expect(rows.map((r) => r.t)).not.toContain(t);
  });

  it('creates the 7 SDD enums with their labels in order', async () => {
    const rows = await sql<{ name: string; labels: string[] }[]>`
      select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
      from pg_type t join pg_enum e on e.enumtypid = t.oid
      join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = ${SCHEMA} group by t.typname`;
    expect(Object.fromEntries(rows.map((r) => [r.name, r.labels]))).toEqual(EXPECTED_ENUMS);
  });

  it('needs no extensions and has no vector columns', async () => {
    const text = readFileSync(path.join(MIGRATIONS_DIR, '0001_lean_schema.sql'), 'utf8');
    expect(text).not.toMatch(/^\s*create extension/im);
    const rows = await sql`
      select 1 from information_schema.columns where table_schema = ${SCHEMA} and udt_name = 'vector'`;
    expect(rows).toHaveLength(0);
  });

  it('audit_log accepts inserts and rejects update and delete (F114)', async () => {
    await sql`insert into audit_log (flow) values ('schema_test')`;
    await expect(sql`update audit_log set flow = 'changed'`).rejects.toThrow(/audit_log is append-only/);
    await expect(sql`delete from audit_log`).rejects.toThrow(/audit_log is append-only/);
    const { n } = one(await sql<{ n: number }[]>`select count(*)::int as n from audit_log`);
    expect(n).toBe(1);
  });

  it('reserve_action allows 60 per hour and rejects the 61st', async () => {
    const user = randomUUID();
    for (let i = 0; i < 60; i++) await sql`select reserve_action(${user}::uuid, 'score')`;
    await expect(sql`select reserve_action(${user}::uuid, 'score')`).rejects.toThrow(/rate_limited/);
    const other = randomUUID();
    await expect(sql`select reserve_action(${other}::uuid, 'score')`).resolves.toHaveLength(1);
  });

  it('rejects an incident whose category and cue_family disagree (F072)', async () => {
    const insert = (category: string, cue: string) => sql`
      insert into incident_reports (unit_id, occurred_at, reported_at, category, cue_family, severity, shift, generator_seed, source)
      values (${unitId}, now(), now(), ${category}::incident_category, ${cue}::cue_family, 'minor', 'day', 1, 'seed')`;
    await expect(insert('fall', 'medication_safety')).rejects.toThrow(/check constraint/);
    await expect(insert('fall', 'fall_safety')).resolves.toBeDefined();
  });

  it('rejects an incident reported before it occurred', async () => {
    await expect(sql`
      insert into incident_reports (unit_id, occurred_at, reported_at, category, cue_family, severity, shift, generator_seed, source)
      values (${unitId}, now(), now() - interval '1 day', 'fall', 'fall_safety', 'minor', 'day', 1, 'seed')`).rejects.toThrow(/check constraint/);
  });

  it('rejects non-synthetic patients (F017)', async () => {
    await expect(sql`
      insert into patients (synthea_id, display_name, fhir_bundle_json, chart_json, is_synthetic)
      values ('x', 'X', '{}', '{}', false)`).rejects.toThrow(/check constraint/);
  });

  it('rejects an approved huddle without an approver', async () => {
    await expect(sql`
      insert into preceptor_weekly_digests (unit_id, status, summary_json)
      values (${unitId}, 'approved_published', '{}')`).rejects.toThrow(/check constraint/);
    await expect(sql`
      insert into preceptor_weekly_digests (unit_id, summary_json) values (${unitId}, '{}')`).resolves.toBeDefined();
  });

  // Ticket B4: 0003_scoring_runs.sql.
  it('adds the B4 scoring-run columns, all nullable', async () => {
    const rows = await sql<{ t: string; c: string; type: string; nullable: string }[]>`
      select table_name as t, column_name as c, data_type as type, is_nullable as nullable
        from information_schema.columns
       where table_schema = ${SCHEMA}
         and (table_name, column_name) in (('attempts','scoring_run_id'), ('attempts','scoring_claimed_at'),
              ('feedback','scoring_run_id'), ('feedback','scoring_json'),
              ('feedback_items','evidence_char_end'), ('feedback_items','hold_json'))
       order by 1, 2`;
    expect(rows).toEqual([
      { t: 'attempts', c: 'scoring_claimed_at', type: 'timestamp with time zone', nullable: 'YES' },
      { t: 'attempts', c: 'scoring_run_id', type: 'uuid', nullable: 'YES' },
      { t: 'feedback', c: 'scoring_json', type: 'jsonb', nullable: 'YES' },
      { t: 'feedback', c: 'scoring_run_id', type: 'uuid', nullable: 'YES' },
      { t: 'feedback_items', c: 'evidence_char_end', type: 'integer', nullable: 'YES' },
      { t: 'feedback_items', c: 'hold_json', type: 'jsonb', nullable: 'YES' },
    ]);
  });

  it('feedback: one per attempt and one per scoring run', async () => {
    const idx = await sql<{ def: string }[]>`
      select indexdef as def from pg_indexes where schemaname = ${SCHEMA} and tablename = 'feedback' order by indexname`;
    const defs = idx.map((r) => r.def);
    expect(defs.some((d) => /UNIQUE INDEX one_feedback_per_attempt .*\(attempt_id\)/.test(d))).toBe(true);
    expect(defs.some((d) => /UNIQUE INDEX .*\(scoring_run_id\)/.test(d))).toBe(true);
  });

  it('feedback_items.evidence_char_end needs a start and must be after it', async () => {
    const [c] = await sql<{ def: string }[]>`
      select pg_get_constraintdef(oid) as def from pg_constraint
       where conname = 'feedback_items_evidence_end_check' and connamespace = ${SCHEMA}::regnamespace`;
    expect(c!.def).toMatch(/evidence_char_end IS NULL/);
    expect(c!.def).toMatch(/evidence_char_start IS NOT NULL/);
    expect(c!.def).toMatch(/evidence_char_end > evidence_char_start/);
  });

  it('keeps reviewer_signoffs empty', async () => {
    const { n } = one(await sql<{ n: number }[]>`select count(*)::int as n from reviewer_signoffs`);
    expect(n).toBe(0);
  });
});
