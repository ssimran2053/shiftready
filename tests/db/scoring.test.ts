// Ticket B4 (REQ-FUNC-025, 026, 027, 129, 131; REQ-NONFUNC-005). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in throwaway schemas. Providers are fakes: no network, no key, no paid call.

import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApi } from '@/lib/api';
import { logPreflight, ModelActionError, ProviderError, runModelAction, type AuditRow, type ModelActionSpec, type RunMetadata } from '@/lib/audit';
import { createSubmitHandler, startAttemptHandler, startAttemptOptions, submitAttemptOptions } from '@/lib/attempts';
import { loadSession, NOTICE_VERSION, signSession } from '@/lib/auth';
import { resolveHandoffItems } from '@/lib/scoring/causal';
import { readScoringReply, retryRoute } from '@/components/handoff/panel-state';
import {
  authorizeScoring,
  createRescoreHandler,
  fakeClient,
  rescoreOptions,
  SCORING_LEASE_MS,
  type FrozenRun,
  type RawResponse,
  type ScoringClient,
  type ScoringDeps,
} from '@/lib/scoring';
import { loadLocalEnv, migrate, MIGRATIONS_DIR } from '@/scripts/migrate';
import { loadScenario, loadSeedAttempts, seed, seedId, UNIT_NORTH, UNIT_WEST } from '@/scripts/seed';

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
    expect(await migrate(sql)).toEqual(['0001_lean_schema.sql', '0002_guest_access.sql', '0003_scoring_runs.sql', '0004_guest_huddle_cleanup.sql', '0005_demo_accounts.sql', '0006_app_role.sql']);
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

// ---------------------------------------------------------------------------
// The scoring paths, end to end through the real wrapper, with counting fake clients.
// ---------------------------------------------------------------------------

describe.skipIf(!url)('B4 scoring runs (submit, rescore, recovery, storage)', () => {
  const SCHEMA = schemaName('run');
  const SECRET = 'b4-test-secret-0123456789abcdef0123456789abcdef';
  const ORIGIN = 'https://app.example';
  const ENV = { SCORING_MODEL: MODEL, SCORING_MAX_INPUT_TOKENS: '30000', SCORING_MAX_OUTPUT_TOKENS: '16000', SCORING_INPUT_MARGIN: '0.10', MODEL_KILL_SWITCH: 'false' };
  const scenarioFile = loadScenario();
  const variants = loadSeedAttempts(scenarioFile, AS_OF).variants;
  const itemId = (code: string) => seedId(`key-item:${scenarioFile.slug}:${scenarioFile.key.purpose}:${code}`);
  const TEXT = variants.h4_covered!.transcript;
  // KNOWN_ISSUES C28: the window-trimming regression, both strings.
  const C28 = [
    { transcript: 'His pressure is not stable and he is resting comfortably in bed with family at the bedside this evening.',
      quote: 'is stable and he is resting comfortably in bed with family at the bedside this evening' },
    { transcript: 'patient is not the patient stablx and resting.', quote: 'patient is stable and resting' },
  ];

  let admin: Sql;
  let one: Sql;
  let sql: Sql;
  let westId = '';
  let northId = '';
  let bed12Id = '';
  let patientId = '';

  type Learner = { id: string; cookie: string };
  async function learner(o: { accepted?: boolean; unitId?: string; expired?: boolean } = {}): Promise<Learner> {
    const id = randomUUID();
    const accepted = o.accepted ?? true;
    await sql`
      insert into profiles (id, display_name, role, unit_id, notice_accepted_at, notice_version)
      values (${id}, ${`B4 learner ${id.slice(0, 8)}`}, 'learner', ${o.unitId ?? westId}, ${accepted ? new Date() : null}, ${accepted ? NOTICE_VERSION : null})`;
    await sql`insert into guest_profiles (profile_id, expires_at, addr_hash) values (${id}, now() + interval '1 hour', 'b4-test')`;
    const token = signSession({ profileId: id, role: 'learner', expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
    return { id, cookie: `sr_learner=${token}` };
  }
  function post(pathname: string, body: unknown, cookie: string): Request {
    const h = new Headers({ host: 'app.example', origin: ORIGIN, cookie });
    return new Request(`${ORIGIN}${pathname}`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  }
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T;

  // A counting client: wraps the deterministic fake, or a scripted generator.
  type Counter = { count: number; gen: number };
  function counting(o: {
    countFail?: boolean;
    count?: number;
    gen?: (n: number, frozen: FrozenRun, transcript: string) => Promise<RawResponse>;
    mode?: 'fake_ok' | 'fake_fail';
  } = {}) {
    const calls: Counter = { count: 0, gen: 0 };
    const factory = (frozen: FrozenRun, transcript: string): ScoringClient => {
      const inner = fakeClient(o.mode ?? 'fake_ok', frozen, transcript);
      return {
        fake: true,
        countTokens: async (body) => {
          calls.count += 1;
          if (o.countFail) throw new Error('count failed');
          return o.count ?? inner.countTokens(body);
        },
        generate: async (body) => {
          calls.gen += 1;
          return o.gen ? o.gen(calls.gen, frozen, transcript) : inner.generate(body);
        },
      };
    };
    return { calls, factory };
  }
  /** A model output built from a seeded variant: blocked items are reported `missed`, as a model would. */
  function variantOutput(name: string, over: Record<string, { verdict: string; quote?: string }> = {}) {
    const v = variants[name]!;
    return {
      items: scenarioFile.key.items.map((k) => {
        const it = { ...(v.items as Record<string, { verdict: string; quote?: string }>)[k.code]!, ...(over[k.code] ?? {}) };
        const verdict = it.verdict === 'blocked_by_unrecognized_cue' ? 'missed' : it.verdict;
        return { keyItemId: itemId(k.code), verdict, evidence: verdict === 'missed' ? '' : (it.quote ?? ''), comment: 'test comment', certainty: 'high' };
      }),
      sbarOrderComment: 'order',
      cexComments: [{ domain: 'communication', comment: 'clear' }],
    };
  }
  const raw = (output: unknown, stop = 'end_turn'): RawResponse => ({
    stop_reason: stop,
    content: [{ type: 'text', text: typeof output === 'string' ? output : JSON.stringify(output) }],
    usage: { input_tokens: 1000, output_tokens: 500 },
  });

  function routes(over: Partial<ScoringDeps> = {}) {
    const deps: Partial<ScoringDeps> = { env: ENV, log: () => {}, ...over };
    const withApi = createApi({ sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} });
    const start = withApi(startAttemptOptions, startAttemptHandler);
    const submit = withApi(submitAttemptOptions, createSubmitHandler(deps));
    const rescore = withApi(rescoreOptions, createRescoreHandler(deps));
    return {
      start: async (l: Learner, scenarioId = bed12Id) => (await json<{ attemptId: string }>(await start(post('/api/attempts', { scenarioId }, l.cookie)))).attemptId,
      submit: (l: Learner, id: string, transcript = TEXT) => submit(post(`/api/attempts/${id}/submit`, { transcript, inputMode: 'typed' }, l.cookie), params(id)),
      rescore: (l: Learner, id: string) => rescore(post(`/api/attempts/${id}/rescore`, {}, l.cookie), params(id)),
    };
  }

  const attempt = async (id: string) =>
    (await sql<{ x: string; status: string; scoring_status: string; transcript: string | null; submitted_at: Date | null; scoring_run_id: string | null; scoring_claimed_at: Date | null }[]>`
      select xmin::text as x, status, scoring_status, transcript, submitted_at, scoring_run_id, scoring_claimed_at from attempts where id = ${id}`)[0]!;
  const feedbackOf = (id: string) => sql<{ id: string; scoring_run_id: string; scoring_json: Record<string, unknown>; coverage_json: Record<string, number>; run_metadata: Record<string, unknown> }[]>`
    select id, scoring_run_id, scoring_json, coverage_json, run_metadata from feedback where attempt_id = ${id}`;
  const auditsOf = (id: string) => sql<{ id: string; request_id: string; flow: string; input_ref: string; output_json: Record<string, unknown>; request_config: Record<string, unknown>; input_tokens: number | null }[]>`
    select id, request_id, flow, input_ref, output_json, request_config, input_tokens from audit_log where input_ref like ${`attempt:${id}:run:%`} order by created_at, flow`;
  const usageOf = (actor: string) => sql<{ action_id: string; attempts_started: number; actual_microusd: string | null }[]>`
    select action_id, attempts_started, actual_microusd::text from model_usage where actor_id = ${actor}`;
  const reservationsOf = (actor: string) => sql`select id from action_reservations where user_id = ${actor}`;
  const setLimits = (o: { kill?: boolean; budget?: number }) =>
    sql`update access_limits set kill_switch = ${o.kill ?? false}, daily_budget_microusd = ${o.budget ?? 1_000_000_000}, total_budget_microusd = ${o.budget ?? 1_000_000_000}`;
  /** A submitted, never-scored attempt: saved directly so the test controls when scoring runs. */
  async function submitted(l: Learner, transcript = TEXT, scoring = 'not_started'): Promise<string> {
    const [a] = await sql<{ id: string }[]>`
      insert into attempts (learner_id, scenario_id, kind, status, scoring_status, transcript, submitted_at, stt_source)
      values (${l.id}, ${bed12Id}, 'handoff', 'submitted', ${scoring}, ${transcript}, now(), 'typed') returning id`;
    return a!.id;
  }
  const deferred = () => {
    let release!: () => void;
    const p = new Promise<void>((r) => (release = r));
    return { p, release };
  };

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    one = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(one);
    await seed(one, { asOf: AS_OF });
    sql = postgres(url!, { max: 12, onnotice: () => {}, connection: { search_path: SCHEMA } });
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
    northId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_NORTH}`)[0]!.id;
    const sc = (await sql<{ id: string; patient_id: string }[]>`select id, patient_id from scenarios where unit_id = ${westId} and status = 'approved'`)[0]!;
    bed12Id = sc.id;
    patientId = sc.patient_id;
    await sql`insert into model_prices values (${MODEL}, 2000000, 10000000)`;
    await setLimits({});
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await one?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  describe('success, storage and identities', () => {
    it('scores on submit: SubmitRes with counts, one feedback, one preflight and one generation row, all linked', async () => {
      await setLimits({});
      const c = counting({ gen: async () => raw(variantOutput('h4_covered')) });
      const spy = vi.fn(resolveHandoffItems);
      const r = routes({ client: c.factory, resolve: spy });
      const l = await learner();
      const id = await r.start(l);
      const res = await r.submit(l, id);
      expect(res.status).toBe(200);
      const body = await json(res);
      const [f] = await feedbackOf(id);
      expect(body).toEqual({
        attemptId: id, feedbackId: f!.id, status: 'submitted', scoringStatus: 'succeeded',
        coverage: f!.coverage_json, acuityInversionFlagged: false, underReviewCount: expect.any(Number),
      });
      const cov = body.coverage as Record<string, number>;
      expect(cov.covered! + cov.partial! + cov.missed! + cov.blocked! + (body.underReviewCount as number)).toBe(cov.total);
      expect(cov.total).toBe(11);
      expect(c.calls).toEqual({ count: 1, gen: 1 });
      expect(spy).toHaveBeenCalledTimes(1);

      const a = await attempt(id);
      expect(a.scoring_status).toBe('succeeded');
      expect(f!.scoring_run_id).toBe(a.scoring_run_id);
      const audits = await auditsOf(id);
      expect(audits.map((x) => x.flow).sort()).toEqual(['handoff_score', 'handoff_score_preflight']);
      const pre = audits.find((x) => x.flow === 'handoff_score_preflight')!;
      const gen = audits.find((x) => x.flow === 'handoff_score')!;
      const ref = `attempt:${id}:run:${a.scoring_run_id}`;
      expect(pre.input_ref).toBe(ref);
      expect(gen.input_ref).toBe(ref);
      // The injected client is a test seam; only SCORING_FAKE_PROVIDER labels a run fake (test below).
      expect(pre.output_json).toEqual({ estimate: true });
      expect(gen.request_id).not.toBe(pre.request_id);
      const sj = f!.scoring_json;
      expect(sj).toMatchObject({ schema: 1, runId: a.scoring_run_id, actionId: gen.request_id, preflightAuditId: pre.id, attemptsUsed: 1,
        promptVersion: 'handoff-score.v2', pipelineVersion: 'b4.3', buildId: 'local', keyVersion: '1.0', fake: false, sbarOrderComment: 'order' });
      expect((sj.coverage as Record<string, number>).underReview).toBe(body.underReviewCount);
      expect(sj.inputs).toMatchObject({ promptText: expect.stringContaining('<transcript>') });
      expect((sj.inputs as { keySnapshot: unknown[] }).keySnapshot).toHaveLength(11);
      expect(f!.run_metadata).toMatchObject({ model: MODEL, promptVersion: 'handoff-score.v2' });
      expect(f!.run_metadata).not.toHaveProperty('fake');
      expect(gen.request_config).toEqual(f!.run_metadata);
      const usage = await usageOf(l.id);
      expect(usage).toHaveLength(1);
      expect(usage[0]!.action_id).toBe(gen.request_id);
      expect(usage[0]!.actual_microusd).not.toBeNull();

      // Items: one per key item, unrounded confidence equal to B3's double, offsets and holds as B3 returned them.
      const resolved = spy.mock.results[0]!.value as ReturnType<typeof resolveHandoffItems>;
      const items = await sql<{ key_item_id: string; verdict: string; evidence: string | null; evidence_char_start: number | null; evidence_char_end: number | null; confidence: string; triage_tier: string; needs_review: boolean; analysis_omitted: boolean; hold_json: Record<string, unknown>; comment: string; chart_line_id: string | null }[]>`
      select key_item_id, verdict, evidence, evidence_char_start, evidence_char_end, confidence::text, triage_tier, needs_review, analysis_omitted, hold_json, comment, chart_line_id
        from feedback_items where feedback_id = ${f!.id}`;
      expect(items).toHaveLength(11);
      for (const it of resolved.items) {
        const row = items.find((x) => x.key_item_id === it.keyItemId)!;
        expect(Number(row.confidence)).toBe(it.confidence);
        expect(row).toMatchObject({ verdict: it.verdict, evidence: it.evidence, evidence_char_start: it.evidenceCharStart, evidence_char_end: it.evidenceCharEnd,
          triage_tier: it.tier, needs_review: it.needsReview, analysis_omitted: it.analysisOmitted, comment: 'test comment' });
        expect(row.hold_json).toEqual({ schema: 1, modelVerdict: it.modelVerdict, context: it.context, contextReasons: [...it.contextReasons],
          ownHolds: [...it.ownHolds], inheritedHold: it.inheritedHold, tierReasons: [...it.tierReasons], confidenceFromKeyItemId: it.confidenceFromKeyItemId });
        if (row.evidence_char_start !== null) expect(TEXT.slice(row.evidence_char_start, row.evidence_char_end!).length).toBeGreaterThan(0);
        expect(row.chart_line_id).not.toBeNull();
      }
    });

    it('an exact repeat after success returns the stored SubmitRes with zero new provider calls', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const l = await learner();
      const id = await r.start(l);
      const first = await json(await r.submit(l, id));
      expect(first.scoringStatus).toBe('succeeded');
      const audits = (await auditsOf(id)).length;
      const again = await json(await r.submit(l, id));
      expect(again).toEqual(first);
      expect(await json(await r.rescore(l, id))).toEqual(first);
      expect(c.calls).toEqual({ count: 1, gen: 1 });
      expect((await auditsOf(id)).length).toBe(audits);
      expect(await usageOf(l.id)).toHaveLength(1);
    });

    it('10 concurrent submits: one claim, one feedback; the others get running', async () => {
      await setLimits({});
      const gate = deferred();
      const c = counting();
      const r = routes({ client: c.factory, hooks: { beforeGeneration: () => gate.p } });
      const l = await learner();
      const id = await r.start(l);
      const winner = r.submit(l, id);
      // Let the winner claim before the others ask.
      for (let i = 0; i < 50 && (await attempt(id)).scoring_status !== 'running'; i += 1) await new Promise((x) => setTimeout(x, 20));
      const losers = await Promise.all(Array.from({ length: 9 }, () => r.submit(l, id)));
      const bodies = await Promise.all(losers.map((x) => json(x)));
      expect(bodies).toEqual(Array(9).fill({ attemptId: id, status: 'submitted', scoringStatus: 'running' }));
      gate.release();
      expect((await json(await winner)).scoringStatus).toBe('succeeded');
      expect(await feedbackOf(id)).toHaveLength(1);
      expect(c.calls).toEqual({ count: 1, gen: 1 });
    });

    it('a retry then success: 2 generation rows, 1 preflight row, 1 feedback, attemptsUsed 2', async () => {
      await setLimits({});
      const c = counting({ gen: async (n) => (n === 1 ? raw('{"items": 3}') : raw(variantOutput('h4_partial'))) });
      const r = routes({ client: c.factory });
      const l = await learner();
      const id = await r.start(l);
      const body = await json(await r.submit(l, id, variants.h4_partial!.transcript));
      expect(body.scoringStatus).toBe('succeeded');
      const audits = await auditsOf(id);
      expect(audits.filter((x) => x.flow === 'handoff_score')).toHaveLength(2);
      expect(audits.filter((x) => x.flow === 'handoff_score_preflight')).toHaveLength(1);
      expect(audits.filter((x) => x.flow === 'handoff_score').map((x) => (x.output_json as { ok: boolean }).ok)).toEqual([false, true]);
      const [f] = await feedbackOf(id);
      expect(f!.scoring_json.attemptsUsed).toBe(2);
      expect(c.calls.gen).toBe(2);
    });

    it('C28 regression on stored rows: both strings end priority_review, held, verdict and evidence kept, counted under review', async () => {
      await setLimits({});
      // H1 has no parent; every other item is reported missed.
      for (const k of C28) {
        const out = variantOutput('h4_covered');
        out.items = out.items.map((i) => (i.keyItemId === itemId('H1') ? { ...i, verdict: 'covered', evidence: k.quote } : { ...i, verdict: 'missed', evidence: '' }));
        const r = routes({ client: counting({ gen: async () => raw(out) }).factory });
        const l = await learner();
        const id = await r.start(l);
        const body = await json(await r.submit(l, id, k.transcript));
        expect(body.scoringStatus).toBe('succeeded');
        const [row] = await sql<{ verdict: string; evidence: string; triage_tier: string; needs_review: boolean; hold_json: { context: string; contextReasons: string[]; ownHolds: string[] } }[]>`
          select i.verdict, i.evidence, i.triage_tier, i.needs_review, i.hold_json from feedback_items i join feedback f on f.id = i.feedback_id
           where f.attempt_id = ${id} and i.key_item_id = ${itemId('H1')}`;
        expect(row).toMatchObject({ verdict: 'covered', evidence: k.quote, triage_tier: 'priority_review', needs_review: true });
        expect(row!.hold_json.ownHolds).toContain('context_hold');
        expect(row!.hold_json.contextReasons).toContain('preceding_negation');
        expect((body.coverage as Record<string, number>).covered).toBe(0);
        expect(body.underReviewCount).toBeGreaterThanOrEqual(1);
      }
    });
  });

  describe('failures and restoration', () => {
    it('two provider failures: failed, notice failed, transcript unchanged, no feedback; a same-text submit does not claim', async () => {
      await setLimits({});
      const c = counting({ mode: 'fake_fail' });
      const r = routes({ client: c.factory });
      const l = await learner();
      const id = await r.start(l);
      const body = await json(await r.submit(l, id));
      expect(body).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'failed' });
      expect(c.calls).toEqual({ count: 1, gen: 2 });
      const a = await attempt(id);
      expect(a).toMatchObject({ status: 'submitted', scoring_status: 'failed', transcript: TEXT });
      expect(await feedbackOf(id)).toHaveLength(0);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed' });
      expect((await attempt(id)).x).toBe(a.x);
      expect(c.calls.gen).toBe(2);
    });

    it('calibration probe (SCORING_CALIBRATION_ATTEMPTS=1): a retryable failure makes exactly one generation call, one marker, one audit row', async () => {
      await setLimits({});
      const c = counting({ mode: 'fake_fail' });
      const r = routes({ client: c.factory, env: { ...ENV, SCORING_CALIBRATION_ATTEMPTS: '1' } });
      const l = await learner();
      const id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'failed' });
      expect(c.calls).toEqual({ count: 1, gen: 1 });
      const usage = await usageOf(l.id);
      expect(usage).toHaveLength(1);
      expect(usage[0]!.attempts_started).toBe(1);
      const [reserved] = await sql<{ attempts_reserved: number; reserved_microusd: string }[]>`select attempts_reserved, reserved_microusd::text from model_usage where actor_id = ${l.id}`;
      // One call at the bounds: 30,000 x $2/M + 16,000 x $10/M = $0.22.
      expect(reserved).toEqual({ attempts_reserved: 1, reserved_microusd: '220000' });
      expect((await auditsOf(id)).filter((x) => x.flow === 'handoff_score')).toHaveLength(1);
      expect(await feedbackOf(id)).toHaveLength(0);
    });

    it('default (setting unset): the same failure reserves and makes two generation calls ($0.44 reserved)', async () => {
      await setLimits({});
      const c = counting({ mode: 'fake_fail' });
      const r = routes({ client: c.factory });
      const l = await learner();
      const id = await r.start(l);
      expect((await json(await r.submit(l, id))).scoringStatus).toBe('failed');
      expect(c.calls).toEqual({ count: 1, gen: 2 });
      const [reserved] = await sql<{ attempts_reserved: number; reserved_microusd: string }[]>`select attempts_reserved, reserved_microusd::text from model_usage where actor_id = ${l.id}`;
      expect(reserved).toEqual({ attempts_reserved: 2, reserved_microusd: '440000' });
    });

    it('the calibration setting in production or Vercel, or with a bad value: no provider call of any kind', async () => {
      await setLimits({});
      for (const extra of [{ NODE_ENV: 'production' }, { VERCEL: '1' }, { VERCEL_ENV: 'preview' }]) {
        const c = counting();
        const r = routes({ client: c.factory, env: { ...ENV, SCORING_CALIBRATION_ATTEMPTS: '1', ...extra } });
        const l = await learner();
        const id = await r.start(l);
        const res = await r.submit(l, id);
        expect(res.status).toBeGreaterThanOrEqual(500);
        // The refusal text stays in the server log; the client gets the generic error.
        const text = await res.text();
        expect(text).not.toMatch(/SCORING_|calibration|Vercel|production/i);
        expect(c.calls).toEqual({ count: 0, gen: 0 });
        // The submission itself is saved and locked; only scoring was refused, and nothing is left running.
        expect(await attempt(id)).toMatchObject({ status: 'submitted', scoring_status: 'not_started', transcript: TEXT, scoring_run_id: null });
        expect(await auditsOf(id)).toHaveLength(0);
        expect(await usageOf(l.id)).toHaveLength(0);
      }
      for (const bad of ['0', '2', '3', '', 'one']) {
        const c = counting();
        const r = routes({ client: c.factory, env: { ...ENV, SCORING_CALIBRATION_ATTEMPTS: bad } });
        const l = await learner();
        const id = await r.start(l);
        expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'unavailable' });
        expect(c.calls).toEqual({ count: 0, gen: 0 });
      }
    });

    it('b4.3: over-length comments and a fourth mini-CEX entry are stored shortened with no retry; the audit row keeps the raw response', async () => {
      await setLimits({});
      const long = 'L'.repeat(199) + '😀' + ' and more';
      const out = variantOutput('h4_covered');
      out.items[0]!.comment = long;
      out.sbarOrderComment = 'S'.repeat(201);
      out.cexComments = ['setting', 'organization', 'communication', 'content'].map((domain) => ({ domain, comment: 'fine' }));
      const c = counting({ gen: async () => raw(out) });
      const r = routes({ client: c.factory });
      const l = await learner();
      const id = await r.start(l);
      expect((await json(await r.submit(l, id))).scoringStatus).toBe('succeeded');
      expect(c.calls).toEqual({ count: 1, gen: 1 });
      const [f] = await feedbackOf(id);
      expect(f!.scoring_json.attemptsUsed).toBe(1);
      expect(f!.scoring_json.sbarOrderComment).toBe('S'.repeat(200));
      expect(f!.scoring_json.shortenedComments).toEqual([
        { field: 'items.comment', keyItemId: out.items[0]!.keyItemId, originalLength: long.length },
        { field: 'sbarOrderComment', originalLength: 201 },
      ]);
      expect(f!.scoring_json.droppedCexEntries).toBe(1);
      const [stored] = await sql<{ comment: string }[]>`select comment from feedback_items where feedback_id = ${f!.id} and key_item_id = ${out.items[0]!.keyItemId}`;
      expect(stored!.comment).toBe('L'.repeat(199));
      const [cexRow] = await sql<{ n: number }[]>`select jsonb_array_length(cex_comments_json) as n from feedback where id = ${f!.id}`;
      expect(cexRow!.n).toBe(3);
      const gen = (await auditsOf(id)).filter((x) => x.flow === 'handoff_score');
      expect(gen).toHaveLength(1);
      expect(gen[0]!.output_json).toEqual({ attempt: 1, ok: true, output: out });
      // A run with nothing to shorten records empty values, not missing ones.
      const l2 = await learner();
      const plain = routes({ client: counting({ gen: async () => raw(variantOutput('h4_covered')) }).factory });
      const id2 = await plain.start(l2);
      await plain.submit(l2, id2);
      const [f2] = await feedbackOf(id2);
      expect(f2!.scoring_json.shortenedComments).toEqual([]);
      expect(f2!.scoring_json.droppedCexEntries).toBe(0);
    });

    it('paused by either kill switch: transcript saved, zero token-count and generation calls, no reservation or audit row', async () => {
      for (const o of [{ env: { ...ENV, MODEL_KILL_SWITCH: 'true' }, kill: false }, { env: ENV, kill: true }]) {
        await setLimits({ kill: o.kill });
        const c = counting();
        const r = routes({ client: c.factory, env: o.env });
        const l = await learner();
        const id = await r.start(l);
        expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'paused' });
        expect(c.calls).toEqual({ count: 0, gen: 0 });
        expect(await attempt(id)).toMatchObject({ status: 'submitted', scoring_status: 'not_started', transcript: TEXT });
        expect(await auditsOf(id)).toHaveLength(0);
        expect(await reservationsOf(l.id)).toHaveLength(0);
        expect(await usageOf(l.id)).toHaveLength(0);
      }
      await setLimits({});
    });

    it('failed → rescore while paused (stays failed, notice paused) → unpaused → rescore succeeds, one feedback', async () => {
      await setLimits({});
      const l = await learner();
      const failing = routes({ client: counting({ mode: 'fake_fail' }).factory });
      const id = await failing.start(l);
      expect((await json(await failing.submit(l, id))).scoringStatus).toBe('failed');
      await setLimits({ kill: true });
      const c = counting();
      const r = routes({ client: c.factory });
      const paused = await json(await r.rescore(l, id));
      expect(paused).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'paused' });
      // The panel's route function, fed the real replies: /rescore at each failed step.
      expect(retryRoute(readScoringReply(paused)!)).toBe('rescore');
      expect(c.calls).toEqual({ count: 0, gen: 0 });
      await setLimits({});
      const body = await json(await r.rescore(l, id));
      expect(body.scoringStatus).toBe('succeeded');
      expect(retryRoute(readScoringReply(body)!)).toBeNull();
      const notStarted = await routes({ client: counting().factory, env: { ...ENV, MODEL_KILL_SWITCH: 'true' } });
      const id2 = await notStarted.start(l);
      expect(retryRoute(readScoringReply(await json(await notStarted.submit(l, id2)))!)).toBe('submit');
      expect(await feedbackOf(id)).toHaveLength(1);
    });

    it('a refused reservation restores the starting state: not_started from submit, failed from rescore (notice paused)', async () => {
      await setLimits({ budget: 0 });
      const c = counting();
      const r = routes({ client: c.factory });
      const l = await learner();
      const id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'paused' });
      const f = await submitted(l, TEXT, 'failed');
      expect(await json(await r.rescore(l, f))).toEqual({ attemptId: f, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'paused' });
      expect(c.calls.gen).toBe(0);
      expect(await reservationsOf(l.id)).toHaveLength(0);
      await setLimits({});
    });

    it('60 per hour: rate_limited, state restored, no generation', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const l = await learner();
      for (let i = 0; i < 60; i += 1) await sql`select reserve_action(${l.id}::uuid, 'other')`;
      const id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'rate_limited' });
      expect(c.calls.gen).toBe(0);
    });

    it('bounds unset, a token-count failure, a missing key: unavailable and restored; input above the bound: too_long_to_score and failed', async () => {
      await setLimits({});
      const l = await learner();
      const unset = counting();
      let r = routes({ client: unset.factory, env: { ...ENV, SCORING_MAX_INPUT_TOKENS: undefined } });
      let id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'unavailable' });
      expect(unset.calls).toEqual({ count: 0, gen: 0 });

      const countFail = counting({ countFail: true });
      r = routes({ client: countFail.factory });
      id = await submitted(l, TEXT, 'failed');
      expect(await json(await r.rescore(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'unavailable' });
      expect(countFail.calls).toEqual({ count: 1, gen: 0 });
      expect(await auditsOf(id)).toHaveLength(0);

      const createSdk = vi.fn();
      r = routes({ createSdk, env: { ...ENV, ANTHROPIC_API_KEY: undefined } });
      id = await submitted(l);
      expect(await json(await r.submit(l, id))).toMatchObject({ scoringStatus: 'not_started', scoringNotice: 'unavailable' });
      expect(createSdk).not.toHaveBeenCalled();

      const tooLong = counting({ count: 27_273 }); // planned 30,001 > 30,000
      r = routes({ client: tooLong.factory });
      id = await submitted(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'too_long_to_score' });
      expect(tooLong.calls).toEqual({ count: 1, gen: 0 });
      expect(await reservationsOf(l.id)).toHaveLength(0);
      expect((await auditsOf(id)).map((x) => x.input_tokens)).toEqual([27_273]);

      const atBound = counting({ count: 27_272 });
      r = routes({ client: atBound.factory });
      id = await submitted(l);
      expect((await json(await r.submit(l, id))).scoringStatus).toBe('succeeded');
    });

    it('review fix: an unexpected error after the claim, before any provider request, restores the starting state', async () => {
      await setLimits({});
      const l = await learner();
      const r = routes({ client: () => { throw new Error('client construction broke'); } });
      const id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'unavailable' });
      expect((await attempt(id)).scoring_status).toBe('not_started');
      const f = await submitted(l, TEXT, 'failed');
      expect(await json(await r.rescore(l, f))).toEqual({ attemptId: f, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'unavailable' });
    });

    it('review fix: a database error at reservation or at the first attempt marker sends nothing and restores (not failed)', async () => {
      await setLimits({});
      const l = await learner();
      for (const modelAction of [
        { reserve: async () => { throw new Error('connection reset'); } },
        { startAttempt: async () => { throw new Error('connection reset'); } },
      ]) {
        const c = counting();
        const r = routes({ client: c.factory, modelAction });
        const id = await r.start(l);
        expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'unavailable' });
        expect(c.calls).toEqual({ count: 1, gen: 0 });
        expect(await feedbackOf(id)).toHaveLength(0);
      }
    });

    it('a store failure: failed, no feedback, result withheld', async () => {
      await setLimits({});
      const r = routes({ client: counting().factory, hooks: { beforeStore: async () => { throw new Error('disk full'); } } });
      const l = await learner();
      const id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'failed' });
      expect(await feedbackOf(id)).toHaveLength(0);
    });

    it('a preflight audit failure: failed, no reservation or usage row, no generation call', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory, logPreflight: async () => { throw new Error('audit down'); } });
      const l = await learner();
      const id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'failed' });
      expect(c.calls).toEqual({ count: 1, gen: 0 });
      expect(await reservationsOf(l.id)).toHaveLength(0);
      expect(await usageOf(l.id)).toHaveLength(0);
      expect(await feedbackOf(id)).toHaveLength(0);
    });

    it('a generation audit failure: failed, no feedback, the reservation kept and unsettled', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory, modelAction: { writeAudit: async (_s: Sql, _r: AuditRow) => { throw new Error('audit down'); } } });
      const l = await learner();
      const id = await r.start(l);
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'failed' });
      expect(c.calls.gen).toBe(1);
      expect(await feedbackOf(id)).toHaveLength(0);
      expect(await usageOf(l.id)).toEqual([{ action_id: expect.any(String), attempts_started: 1, actual_microusd: null }]);
    });
  });

  describe('leases, reclaims and superseded runs', () => {
    const age = (id: string) => sql`update attempts set scoring_claimed_at = now() - make_interval(secs => ${SCORING_LEASE_MS / 1000 + 5}) where id = ${id}`;

    it('a fresh running attempt is not reclaimed; a stale one is, with a new run id', async () => {
      await setLimits({});
      const l = await learner();
      const id = await submitted(l, TEXT, 'running');
      await sql`update attempts set scoring_run_id = ${randomUUID()}, scoring_claimed_at = now() where id = ${id}`;
      const c = counting();
      const r = routes({ client: c.factory });
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'running' });
      expect(await json(await r.rescore(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'running' });
      expect(c.calls.count).toBe(0);
      const old = (await attempt(id)).scoring_run_id;
      await age(id);
      expect((await json(await r.submit(l, id))).scoringStatus).toBe('succeeded');
      expect((await attempt(id)).scoring_run_id).not.toBe(old);
    });

    it('a reclaimed stale run that cannot reach the provider restores to failed, not to not_started', async () => {
      await setLimits({ kill: true });
      const l = await learner();
      const id = await submitted(l, TEXT, 'running');
      await sql`update attempts set scoring_run_id = ${randomUUID()} where id = ${id}`;
      await age(id);
      const r = routes({ client: counting().factory });
      expect(await json(await r.submit(l, id))).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'paused' });
      await setLimits({});
    });

    it('a superseded request: no second generation call, its reply is the newer run state (running, then the stored SubmitRes), one feedback', async () => {
      await setLimits({});
      const l = await learner();
      const id = await routes().start(l);
      const newGate = deferred();
      const newClaimed = deferred();
      const newer = counting();
      const rNew = routes({ client: newer.factory, hooks: { beforeGeneration: async () => { newClaimed.release(); await newGate.p; } } });
      let newerReply: Promise<Response> | null = null;
      const older = counting({
        gen: async (n) => {
          if (n === 1) {
            // While the older run waits on its first response, its lease expires and a newer request reclaims.
            await age(id);
            newerReply = rNew.submit(l, id);
            await newClaimed.p;
          }
          return raw('{"invalid": true}');
        },
      });
      const rOld = routes({ client: older.factory });
      const oldReply = await json(await rOld.submit(l, id));
      expect(oldReply).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'running' });
      expect(older.calls.gen).toBe(1);
      const superseded = (await auditsOf(id)).filter((x) => (x.output_json as { error?: string }).error === 'run_superseded');
      expect(superseded).toHaveLength(1);
      newGate.release();
      expect((await json(await newerReply!)).scoringStatus).toBe('succeeded');
      const stored = await json(await rOld.submit(l, id));
      expect(stored.scoringStatus).toBe('succeeded');
      expect(await feedbackOf(id)).toHaveLength(1);
      expect(older.calls.gen).toBe(1);
    });

    it('a late result from an old run is discarded by the store guard; the reply is the stored newer result', async () => {
      await setLimits({});
      const l = await learner();
      const id = await routes().start(l);
      const oldAtStore = deferred();
      const oldGo = deferred();
      const rOld = routes({ client: counting().factory, hooks: { beforeStore: async () => { oldAtStore.release(); await oldGo.p; } } });
      const oldReply = rOld.submit(l, id);
      await oldAtStore.p;
      await age(id);
      const rNew = routes({ client: counting({ gen: async () => raw(variantOutput('h4_missed')) }).factory });
      const newBody = await json(await rNew.submit(l, id, TEXT));
      expect(newBody.scoringStatus).toBe('succeeded');
      oldGo.release();
      expect(await json(await oldReply)).toEqual(newBody);
      const fb = await feedbackOf(id);
      expect(fb).toHaveLength(1);
      expect(fb[0]!.scoring_run_id).toBe((await attempt(id)).scoring_run_id);
    });
  });

  describe('authorization (A0) and the C27 exception', () => {
    async function retire(scenarioId: string) {
      await sql`update scenarios set status = 'retired' where id = ${scenarioId}`;
    }
    async function ownScenario(): Promise<string> {
      const [s] = await sql<{ id: string }[]>`
        insert into scenarios (type, title, patient_id, unit_id, version, status) values ('handoff', ${`B4 ${randomUUID()}`}, ${patientId}, ${westId}, '1.0', 'approved') returning id`;
      return s!.id;
    }
    async function at(l: Learner, scenarioId: string, scoring: string, o: { kind?: string; seed?: boolean } = {}) {
      const [a] = await sql<{ id: string }[]>`
        insert into attempts (learner_id, scenario_id, kind, status, scoring_status, transcript, submitted_at, stt_source, is_synthetic_seed)
        values (${l.id}, ${scenarioId}, ${o.kind ?? 'handoff'}, 'submitted', ${scoring}, ${TEXT}, now(), 'typed', ${o.seed ?? false}) returning id`;
      return a!.id;
    }

    it('rescore refuses: another learner, a seeded attempt, an escalation attempt, a retired scenario, a changed unit, no notice, an expired guest', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const owner = await learner();
      const other = await learner();
      const id = await at(owner, bed12Id, 'failed');
      expect((await r.rescore(other, id)).status).toBe(404);
      expect((await r.rescore(owner, await at(owner, bed12Id, 'failed', { seed: true }))).status).toBe(404);
      expect((await r.rescore(owner, await at(owner, bed12Id, 'failed', { kind: 'escalation' }))).status).toBe(404);
      const sc = await ownScenario();
      const onRetired = await at(owner, sc, 'failed');
      await retire(sc);
      expect((await r.rescore(owner, onRetired)).status).toBe(404);
      const mover = await learner();
      const moved = await at(mover, bed12Id, 'failed');
      await sql`update profiles set unit_id = ${northId} where id = ${mover.id}`;
      expect((await r.rescore(mover, moved)).status).toBe(404);
      const noNotice = await learner({ accepted: false });
      expect((await r.rescore(noNotice, await at(noNotice, bed12Id, 'failed'))).status).toBe(403);
      const expired = await learner();
      const exp = await at(expired, bed12Id, 'failed');
      await sql`update guest_profiles set expires_at = now() - interval '1 second', created_at = now() - interval '2 hours' where profile_id = ${expired.id}`;
      expect((await r.rescore(expired, exp)).status).toBe(401);
      expect(c.calls).toEqual({ count: 0, gen: 0 });
    });

    it('authorizeScoring itself refuses a session without the current notice, an expired guest, an educator and a missing unit', async () => {
      const l = await learner();
      const id = await at(l, bed12Id, 'failed');
      const base = { profileId: l.id, role: 'learner' as const, unitId: westId, isGuest: true, noticeAccepted: true, expiresAt: new Date(Date.now() + 60_000) };
      const check = (session: typeof base | Record<string, unknown>) => sql.begin((tx) => authorizeScoring(tx, session as never, id));
      expect(await check(base)).toMatchObject({ id, scoringStatus: 'failed' });
      expect(await check({ ...base, noticeAccepted: false })).toBeNull();
      expect(await check({ ...base, expiresAt: new Date(Date.now() - 1) })).toBeNull();
      expect(await check({ ...base, role: 'educator' })).toBeNull();
      expect(await check({ ...base, unitId: null })).toBeNull();
      expect(await check({ ...base, unitId: northId })).toBeNull();
      expect(await check({ ...base, profileId: randomUUID() })).toBeNull();
    });

    it('reclaim and stored-result read refuse: another learner, a seeded attempt, an escalation attempt', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const owner = await learner();
      const other = await learner();
      const staleRun = async (id: string) => sql`update attempts set scoring_run_id = ${randomUUID()}, scoring_claimed_at = now() - interval '1 hour' where id = ${id}`;
      const theirs = await at(owner, bed12Id, 'running');
      await staleRun(theirs);
      const seeded = await at(owner, bed12Id, 'running', { seed: true });
      await staleRun(seeded);
      const escalation = await at(owner, bed12Id, 'running', { kind: 'escalation' });
      await staleRun(escalation);
      const before = await Promise.all([theirs, seeded, escalation].map(attempt));
      expect((await r.submit(other, theirs)).status).toBe(404);
      expect((await r.rescore(other, theirs)).status).toBe(404);
      for (const id of [seeded, escalation]) {
        expect((await r.submit(owner, id)).status).toBe(404);
        expect((await r.rescore(owner, id)).status).toBe(404);
      }
      expect(await Promise.all([theirs, seeded, escalation].map(attempt))).toEqual(before);
      // Stored result of someone else's scored attempt.
      const scoredId = await r.start(owner);
      expect((await json(await r.submit(owner, scoredId))).scoringStatus).toBe('succeeded');
      for (const res of [await r.submit(other, scoredId), await r.rescore(other, scoredId)]) {
        expect(res.status).toBe(404);
        expect(await res.text()).not.toMatch(/coverage|feedbackId/);
      }
      expect(c.calls).toEqual({ count: 1, gen: 1 });
    });

    it('before submission nothing is scored or exposed: rescore on an open attempt is a conflict with no counts', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const l = await learner();
      const open = await r.start(l);
      const res = await r.rescore(l, open);
      expect(res.status).toBe(409);
      expect(await res.text()).not.toMatch(/coverage|feedbackId|keywords|evidence/);
      expect(await feedbackOf(open)).toHaveLength(0);
      expect(c.calls).toEqual({ count: 0, gen: 0 });
    });

    it('rescore from not_started or an open attempt is a conflict; nothing is scored', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const l = await learner();
      expect((await r.rescore(l, await at(l, bed12Id, 'not_started'))).status).toBe(409);
      const open = await r.start(l);
      expect((await r.rescore(l, open)).status).toBe(409);
      expect(c.calls.count).toBe(0);
    });

    it('C27: an exact-text repeat after the scenario is retired returns three fields; never claims, reclaims or reads feedback', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const l = await learner();
      for (const scoring of ['not_started', 'failed', 'running', 'succeeded']) {
        const sc = await ownScenario();
        const id = await at(l, sc, scoring);
        if (scoring === 'running') await sql`update attempts set scoring_run_id = ${randomUUID()}, scoring_claimed_at = now() - interval '1 hour' where id = ${id}`;
        await retire(sc);
        const before = await attempt(id);
        const res = await r.submit(l, id, TEXT);
        expect(res.status).toBe(200);
        expect(await json(res)).toEqual({ attemptId: id, status: 'submitted', scoringStatus: scoring });
        expect(await attempt(id)).toEqual(before);
      }
      expect(c.calls).toEqual({ count: 0, gen: 0 });
    });

    it('a changed unit: submit confirms with three fields (C27), rescore and reclaim refuse, stored results are not read', async () => {
      await setLimits({});
      const c = counting();
      const r = routes({ client: c.factory });
      const l = await learner();
      const okId = await r.start(l);
      const scored = await json(await r.submit(l, okId));
      expect(scored.scoringStatus).toBe('succeeded');
      const stale = await at(l, bed12Id, 'running');
      await sql`update attempts set scoring_run_id = ${randomUUID()}, scoring_claimed_at = now() - interval '1 hour' where id = ${stale}`;
      await sql`update profiles set unit_id = ${northId} where id = ${l.id}`;
      const repeat = await json(await r.submit(l, okId));
      expect(repeat).toEqual({ attemptId: okId, status: 'submitted', scoringStatus: 'succeeded' });
      expect((await r.rescore(l, okId)).status).toBe(404);
      const before = await attempt(stale);
      expect(await json(await r.submit(l, stale))).toEqual({ attemptId: stale, status: 'submitted', scoringStatus: 'running' });
      expect((await r.rescore(l, stale)).status).toBe(404);
      expect(await attempt(stale)).toEqual(before);
      expect(c.calls).toEqual({ count: 1, gen: 1 });
    });
  });

  describe('exposure', () => {
    it('snapshot markers in scoring_json and hold_json never appear in any reply', async () => {
      await setLimits({});
      const r = routes({ client: counting().factory });
      const l = await learner();
      const id = await r.start(l);
      await r.submit(l, id);
      const markers = Array.from({ length: 3 }, () => `MARKER-${randomUUID()}`);
      await sql`update feedback set scoring_json = jsonb_set(jsonb_set(scoring_json, '{inputs,promptText}', to_jsonb(${markers[0]!}::text)),
                  '{inputs,keySnapshot}', jsonb_build_array(jsonb_build_object('label', ${markers[1]!}::text))) where attempt_id = ${id}`;
      await sql`update feedback_items set hold_json = jsonb_build_object('m', ${markers[2]!}::text) where feedback_id in (select id from feedback where attempt_id = ${id})`;
      const replies = [await r.submit(l, id), await r.rescore(l, id)];
      const sc = (await sql<{ id: string }[]>`select scenario_id as id from attempts where id = ${id}`)[0]!.id;
      expect(sc).toBe(bed12Id);
      for (const res of replies) {
        const text = await res.text();
        for (const m of markers) expect(text).not.toContain(m);
        expect(text).not.toMatch(/scoring_json|hold_json|keySnapshot|promptText|keywords/);
      }
    });

    it('fake mode end to end through the environment: the SDK is never constructed; results labeled fake', async () => {
      await setLimits({});
      const createSdk = vi.fn();
      const l = await learner();
      let r = routes({ createSdk, env: { ...ENV, SCORING_FAKE_PROVIDER: 'ok', NODE_ENV: 'test' } });
      let id = await r.start(l);
      const body = await json(await r.submit(l, id));
      expect(body).toMatchObject({ scoringStatus: 'succeeded', fake: true });
      const [f] = await feedbackOf(id);
      expect(f!.scoring_json.fake).toBe(true);
      // Every row: request_config.fake. Preflight: output_json.fake. Generation: output_json.output.fake
      // (runModelAction's row shape is { attempt, ok, output }; a failed attempt carries the label in request_config only).
      const rows = await auditsOf(id);
      expect(rows).toHaveLength(2);
      for (const a of rows) expect(a.request_config.fake).toBe(true);
      expect(rows.find((a) => a.flow === 'handoff_score_preflight')!.output_json).toEqual({ fake: true, estimate: true });
      expect((rows.find((a) => a.flow === 'handoff_score')!.output_json.output as { fake: boolean }).fake).toBe(true);
      r = routes({ createSdk, env: { ...ENV, SCORING_FAKE_PROVIDER: 'fail', NODE_ENV: 'test' } });
      id = await r.start(l);
      expect(await json(await r.submit(l, id))).toMatchObject({ scoringStatus: 'failed', scoringNotice: 'failed' });
      expect(createSdk).not.toHaveBeenCalled();
    });

    it('fake mode in a Vercel or production environment refuses; nothing is scored', async () => {
      await setLimits({});
      const l = await learner();
      for (const env of [{ ...ENV, SCORING_FAKE_PROVIDER: 'ok', VERCEL: '1' }, { ...ENV, SCORING_FAKE_PROVIDER: 'ok', NODE_ENV: 'production' }]) {
        const r = routes({ env });
        const id = await r.start(l);
        const res = await r.submit(l, id);
        expect(res.status).toBe(503);
        expect(await attempt(id)).toMatchObject({ status: 'submitted', scoring_status: 'not_started' });
      }
    });
  });
});
