// Ticket B5 (REQ-FUNC-034, 035, 067; C18, C20). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in a throwaway schema. Stored results are produced by the B4 submit handler with a
// scripted client: no network, no key, no paid call. These rows are fixtures, not model results.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from '@/lib/api';
import { createSubmitHandler, startAttemptHandler, startAttemptOptions, submitAttemptOptions } from '@/lib/attempts';
import { loadSession, NOTICE_VERSION, signSession, type Session } from '@/lib/auth';
import { listOwnAttempts, readResults, type Results } from '@/lib/results';
import { fakeClient, type FrozenRun, type RawResponse, type ScoringClient } from '@/lib/scoring';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { loadScenario, loadSeedAttempts, seed, seedId, UNIT_NORTH, UNIT_WEST } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/results.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const MODEL = 'claude-sonnet-5-5';

describe.skipIf(!url)('B5 results reader (lib/results.ts)', () => {
  const SCHEMA = `b5_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const SECRET = 'b5-test-secret-0123456789abcdef0123456789abcdef';
  const ORIGIN = 'https://app.example';
  const ENV = { SCORING_MODEL: MODEL, SCORING_MAX_INPUT_TOKENS: '30000', SCORING_MAX_OUTPUT_TOKENS: '16000', SCORING_INPUT_MARGIN: '0.10', MODEL_KILL_SWITCH: 'false' };
  const scenarioFile = loadScenario();
  const variants = loadSeedAttempts(scenarioFile, AS_OF).variants;
  const itemId = (code: string) => seedId(`key-item:${scenarioFile.slug}:${scenarioFile.key.purpose}:${code}`);
  const labelOf = (code: string) => scenarioFile.key.items.find((k) => k.code === code)!.label;
  const DESCRIPTIVE = 'Bed 12: Falling Pressure and Low Potassium';
  // KNOWN_ISSUES C28, first string: a verified quote that B3 holds for the "not" before it.
  const C28 = {
    transcript: 'His pressure is not stable and he is resting comfortably in bed with family at the bedside this evening.',
    quote: 'is stable and he is resting comfortably in bed with family at the bedside this evening',
  };

  let admin: Sql;
  let one: Sql;
  let sql: Sql;
  let westId = '';
  let northId = '';
  let bed12Id = '';

  type Learner = { id: string; cookie: string; session: Session };
  async function learner(): Promise<Learner> {
    const id = randomUUID();
    await sql`
      insert into profiles (id, display_name, role, unit_id, notice_accepted_at, notice_version)
      values (${id}, ${`B5 learner ${id.slice(0, 8)}`}, 'learner', ${westId}, now(), ${NOTICE_VERSION})`;
    await sql`insert into guest_profiles (profile_id, expires_at, addr_hash) values (${id}, now() + interval '1 hour', 'b5-test')`;
    const expiresAt = new Date(Date.now() + 3_600_000);
    const token = signSession({ profileId: id, role: 'learner', expiresAt }, SECRET);
    return { id, cookie: `sr_learner=${token}`, session: { profileId: id, role: 'learner', unitId: westId, isGuest: true, noticeAccepted: true, expiresAt } };
  }
  const post = (pathname: string, body: unknown, cookie: string) =>
    new Request(`${ORIGIN}${pathname}`, { method: 'POST', headers: new Headers({ host: 'app.example', origin: ORIGIN, cookie }), body: JSON.stringify(body) });

  type ModelItem = { keyItemId: string; verdict: string; evidence: string; comment: string; certainty: string };
  /** A scripted output from a seeded variant: blocked items are reported `missed`, as a model would. */
  function variantOutput(name: string) {
    const v = variants[name]!;
    const items: ModelItem[] = scenarioFile.key.items.map((k) => {
      const it = (v.items as Record<string, { verdict: string; quote?: string }>)[k.code]!;
      const verdict = it.verdict === 'blocked_by_unrecognized_cue' ? 'missed' : it.verdict;
      return { keyItemId: itemId(k.code), verdict, evidence: verdict === 'missed' ? '' : (it.quote ?? ''), comment: `model comment ${k.code}`, certainty: 'high' };
    });
    return {
      items,
      sbarOrderComment: 'SBAR-ORDER-MARKER',
      cexComments: [
        { domain: 'communication', comment: 'clear' },
        { domain: 'content', comment: 'complete' },
        { domain: 'organization', comment: 'ordered' },
      ],
    };
  }
  /** Scores one hand-off through the real B4 submit path with a scripted response. */
  async function scored(l: Learner, transcript: string, output: unknown): Promise<string> {
    const client = (frozen: FrozenRun, text: string): ScoringClient => {
      const inner = fakeClient('fake_ok', frozen, text);
      const raw: RawResponse = { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(output) }], usage: { input_tokens: 1000, output_tokens: 500 } };
      return { fake: true, countTokens: (body) => inner.countTokens(body), generate: async () => raw };
    };
    const withApi = createApi({ sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} });
    const start = withApi(startAttemptOptions, startAttemptHandler);
    const submit = withApi(submitAttemptOptions, createSubmitHandler({ env: ENV, log: () => {}, client }));
    const { attemptId } = (await (await start(post('/api/attempts', { scenarioId: bed12Id }, l.cookie))).json()) as { attemptId: string };
    const res = await submit(post(`/api/attempts/${attemptId}/submit`, { transcript, inputMode: 'typed' }, l.cookie), { params: Promise.resolve({ id: attemptId }) });
    const body = (await res.json()) as { scoringStatus?: string };
    expect(body.scoringStatus).toBe('succeeded');
    return attemptId;
  }
  const ok = async (l: Learner, id: string): Promise<Results> => {
    const r = await readResults(sql, l.session, id);
    if (r.status !== 'ok') throw new Error('expected results');
    return r.results;
  };
  const refused = async (session: Session, id: string) => expect(await readResults(sql, session, id)).toEqual({ status: 'not_found' });

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    one = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(one);
    await seed(one, { asOf: AS_OF });
    sql = postgres(url!, { max: 4, onnotice: () => {}, connection: { search_path: SCHEMA } });
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
    northId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_NORTH}`)[0]!.id;
    bed12Id = (await sql<{ id: string }[]>`select id from scenarios where unit_id = ${westId} and status = 'approved'`)[0]!.id;
    await sql`insert into model_prices values (${MODEL}, 2000000, 10000000)`;
    await sql`update access_limits set kill_switch = false, daily_budget_microusd = 1000000000, total_budget_microusd = 1000000000`;
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await one?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  describe('a stored result with a missed parent cue (fixture rows)', () => {
    let l: Learner;
    let id = '';
    let r: Results;
    beforeAll(async () => {
      l = await learner();
      id = await scored(l, variants.h4_missed!.transcript, variantOutput('h4_missed'));
      r = await ok(l, id);
    });

    it('counts are the stored counts and add up with the held count', async () => {
      const [f] = await sql<{ coverage_json: Record<string, number>; held: number }[]>`
        select f.coverage_json, (select count(*)::int from feedback_items i where i.feedback_id = f.id and i.needs_review) as held
          from feedback f where f.attempt_id = ${id}`;
      const c = r.view.counts;
      expect(c).toEqual({ ...f!.coverage_json, underReview: f!.held });
      expect(c.covered + c.partial + c.missed + c.blocked + c.underReview).toBe(c.total);
      expect(c.total).toBe(11);
      expect(r.view.items).toHaveLength(c.total - c.underReview);
      expect(c.missed).toBeGreaterThanOrEqual(1);
      expect(c.blocked).toBe(2);
    });

    it('missed critical items come first and get the first card', () => {
      const first = r.view.items[0]!;
      expect(first).toMatchObject({ id: itemId('H4'), verdict: 'missed', critical: true, quote: null, comment: 'model comment H4' });
      expect(r.view.cards[0]).toMatchObject({ kind: 'critical_missed', itemId: itemId('H4'), dependents: 2 });
      expect(r.view.cards.length).toBeLessThanOrEqual(2);
    });

    it('blocked items name the missed parent and carry no comment and no quote', () => {
      const blocked = r.view.items.filter((i) => i.blocked);
      expect(blocked.map((i) => i.id).sort()).toEqual([itemId('H5'), itemId('H11')].sort());
      for (const b of blocked) expect(b).toMatchObject({ verdict: 'blocked_by_unrecognized_cue', blockedByLabel: labelOf('H4'), comment: null, quote: null });
    });

    it('every quote is the learner’s own text, and covered items keep their comment', () => {
      const withQuote = r.view.items.filter((i) => i.quote !== null);
      expect(withQuote.length).toBeGreaterThan(0);
      for (const i of withQuote) {
        expect(['covered', 'partial']).toContain(i.verdict);
        expect(r.transcript).toContain(i.quote!);
      }
      for (const i of r.view.items.filter((x) => x.verdict === 'covered')) expect(i.comment).toMatch(/^model comment H\d+$/);
    });

    it('a stored offset that no longer names the verified words drops the quote and keeps the outcome', async () => {
      const target = r.view.items.find((i) => i.quote !== null)!;
      const [before] = await sql<{ id: string; s: number; e: number }[]>`
        select i.id, i.evidence_char_start as s, i.evidence_char_end as e from feedback_items i join feedback f on f.id = i.feedback_id
         where f.attempt_id = ${id} and i.key_item_id = ${target.id}`;
      try {
        await sql`update feedback_items set evidence_char_start = 0, evidence_char_end = 5 where id = ${before!.id}`;
        const again = (await ok(l, id)).view.items.find((i) => i.id === target.id)!;
        expect(again).toMatchObject({ verdict: target.verdict, comment: target.comment, quote: null });
      } finally {
        await sql`update feedback_items set evidence_char_start = ${before!.s}, evidence_char_end = ${before!.e} where id = ${before!.id}`;
      }
      expect((await ok(l, id)).view.items.find((i) => i.id === target.id)!.quote).toBe(target.quote);
    });

    it('at most three hand-off comments, the chart, the locked text and the descriptive title (C20)', () => {
      expect(r.view.cexComments).toEqual([
        { domain: 'communication', comment: 'clear' },
        { domain: 'content', comment: 'complete' },
        { domain: 'organization', comment: 'ordered' },
      ]);
      expect(r.lines).toHaveLength(20);
      expect(r.transcript).toBe(variants.h4_missed!.transcript);
      expect(r.title).toBe(DESCRIPTIVE);
      expect(r.view.items.find((i) => i.id === itemId('H4'))!.lineNo).toBe(14);
    });

    it('server-only fields never reach the result', () => {
      const text = JSON.stringify(r);
      expect(text).not.toMatch(/SBAR-ORDER-MARKER|hold|tier|confidence|keywords|scoring|modelVerdict|certainty|promptText|keySnapshot/i);
      expect(Object.keys(r).sort()).toEqual(['attemptId', 'lines', 'patientName', 'scenarioId', 'title', 'transcript', 'unitName', 'view']);
    });

    it('is owner-only: every other caller and every other state is not found', async () => {
      const other = await learner();
      await refused(other.session, id);
      await refused({ ...l.session, role: 'educator' }, id);
      await refused({ ...l.session, noticeAccepted: false }, id);
      await refused({ ...l.session, unitId: northId }, id);
      await refused({ ...l.session, unitId: null }, id);
      await refused({ ...l.session, expiresAt: new Date(Date.now() - 1000) }, id);
      await refused(l.session, 'not-a-uuid');
      await refused(l.session, randomUUID());
    });

    it('refuses an attempt that is not a submitted, scored hand-off, even when a feedback row exists for it', async () => {
      // Each attempt gets a feedback row, so only the state named in the query can refuse it.
      const mk = async (status: string, scoring: string, kind = 'handoff', feedback = true) => {
        const [a] = await sql<{ id: string }[]>`
          insert into attempts (learner_id, scenario_id, kind, status, scoring_status, transcript, submitted_at)
          values (${l.id}, ${bed12Id}, ${kind}, ${status}, ${scoring}, 'text', ${status === 'submitted' ? new Date() : null}) returning id`;
        if (feedback) {
          await sql`insert into feedback (attempt_id, model, prompt_version, key_version, coverage_json)
                    values (${a!.id}, 'm', 'p', '1.0', '{"covered":0,"partial":0,"missed":0,"blocked":0,"total":0,"criticalGaps":0}')`;
        }
        return a!.id;
      };
      // The control: the same insert in the accepted state is readable, so the refusals below are due to the state.
      expect((await readResults(sql, l.session, await mk('submitted', 'succeeded'))).status).toBe('ok');
      await refused(l.session, await mk('in_progress', 'succeeded'));
      for (const scoring of ['not_started', 'pending', 'running', 'failed']) await refused(l.session, await mk('submitted', scoring));
      await refused(l.session, await mk('submitted', 'succeeded', 'escalation'));
      await refused(l.session, await mk('submitted', 'succeeded', 'handoff', false));
    });

    it('refuses when the scenario is not a hand-off scenario', async () => {
      try {
        await sql`update scenarios set type = 'escalation' where id = ${bed12Id}`;
        await refused(l.session, id);
        expect(await listOwnAttempts(sql, l.session)).toEqual([]);
      } finally {
        await sql`update scenarios set type = 'handoff' where id = ${bed12Id}`;
      }
      expect((await readResults(sql, l.session, id)).status).toBe('ok');
    });

    it('refuses a seeded attempt, even for the learner it belongs to', async () => {
      const [s] = await sql<{ id: string; learner_id: string; unit_id: string }[]>`
        select a.id, a.learner_id, p.unit_id from attempts a join profiles p on p.id = a.learner_id
         where a.is_synthetic_seed and a.kind = 'handoff' and a.status = 'submitted' and a.scoring_status = 'succeeded'
           and a.scenario_id = ${bed12Id} and p.unit_id = ${westId}
           and exists (select 1 from feedback f where f.attempt_id = a.id) limit 1`;
      // Everything but the seed flag would be accepted: same unit, same scenario, submitted, scored, with feedback.
      expect(s).toBeDefined();
      await refused({ profileId: s!.learner_id, role: 'learner', unitId: s!.unit_id, isGuest: false, noticeAccepted: true, expiresAt: null }, s!.id);
    });

    it('refuses once the scenario is no longer approved', async () => {
      try {
        await sql`update scenarios set status = 'draft' where id = ${bed12Id}`;
        await refused(l.session, id);
        expect(await listOwnAttempts(sql, l.session)).toEqual([]);
      } finally {
        await sql`update scenarios set status = 'approved' where id = ${bed12Id}`;
      }
      expect((await readResults(sql, l.session, id)).status).toBe('ok');
    });

    it('reading writes nothing', async () => {
      const snap = async () =>
        (
          await sql<{ t: string }[]>`
            select (select count(*) from audit_log)::text || ':' || (select count(*) from feedback)::text || ':' ||
                   (select string_agg(xmin::text, ',' order by id) from attempts where learner_id = ${l.id}) as t`
        )[0]!.t;
      const before = await snap();
      await ok(l, id);
      await listOwnAttempts(sql, l.session);
      expect(await snap()).toBe(before);
    });

    it('RecentAttempts lists only the caller’s own submitted hand-offs, by the neutral title (C18)', async () => {
      const mine = await listOwnAttempts(sql, l.session);
      const ids = (await sql<{ id: string }[]>`select id from attempts where learner_id = ${l.id} and status = 'submitted' and kind = 'handoff'`).map((x) => x.id);
      expect(mine.map((m) => m.attemptId).sort()).toEqual(ids.sort());
      expect(mine.find((m) => m.attemptId === id)).toMatchObject({ scored: true });
      // A `succeeded` attempt with no stored result offers no link; neither does one that is not `succeeded`.
      const linkable = (
        await sql<{ id: string }[]>`
          select a.id from attempts a where a.learner_id = ${l.id} and a.kind = 'handoff' and a.status = 'submitted' and a.scoring_status = 'succeeded'
             and exists (select 1 from feedback f where f.attempt_id = a.id)`
      ).map((x) => x.id);
      expect(mine.filter((m) => m.scored).map((m) => m.attemptId).sort()).toEqual(linkable.sort());
      expect(linkable).toContain(id);
      for (const m of mine) expect(m.scenarioTitle).not.toMatch(/Falling Pressure|Potassium/i);
      expect(Object.keys(mine[0]!).sort()).toEqual(['attemptId', 'scenarioTitle', 'scored', 'submittedAt']);
      expect(await listOwnAttempts(sql, { ...l.session, role: 'educator' })).toEqual([]);
      expect(await listOwnAttempts(sql, (await learner()).session)).toEqual([]);
    });
  });

  describe('a held item (C28 fixture rows): count only', () => {
    let l: Learner;
    let id = '';
    let r: Results;
    beforeAll(async () => {
      l = await learner();
      // H1 (no parent) is reported covered with the C28 quote; every other item is reported missed.
      const out = variantOutput('h4_covered');
      out.items = out.items.map((i) =>
        i.keyItemId === itemId('H1') ? { ...i, verdict: 'covered', evidence: C28.quote, comment: 'HELD-COMMENT-MARKER' } : { ...i, verdict: 'missed', evidence: '' },
      );
      id = await scored(l, C28.transcript, out);
      await sql`update feedback set scoring_json = scoring_json || '{"marker":"SCORING-JSON-MARKER"}'::jsonb where attempt_id = ${id}`;
      await sql`
        update feedback_items i set hold_json = i.hold_json || '{"marker":"HOLD-JSON-MARKER"}'::jsonb
          from feedback f where f.id = i.feedback_id and f.attempt_id = ${id}`;
      r = await ok(l, id);
    });

    it('the stored row is held, with its verdict and evidence kept', async () => {
      const [row] = await sql<{ verdict: string; evidence: string; needs_review: boolean; triage_tier: string }[]>`
        select i.verdict, i.evidence, i.needs_review, i.triage_tier from feedback_items i join feedback f on f.id = i.feedback_id
         where f.attempt_id = ${id} and i.key_item_id = ${itemId('H1')}`;
      expect(row).toEqual({ verdict: 'covered', evidence: C28.quote, needs_review: true, triage_tier: 'priority_review' });
    });

    it('the learner gets the count and nothing else of the held item', () => {
      expect(r.view.counts.underReview).toBeGreaterThanOrEqual(1);
      expect(r.view.items.map((i) => i.id)).not.toContain(itemId('H1'));
      expect(r.view.items).toHaveLength(r.view.counts.total - r.view.counts.underReview);
      expect(r.view.cards.every((c) => c.kind === 'acuity' || c.itemId !== itemId('H1'))).toBe(true);
      const text = JSON.stringify(r);
      expect(text).not.toContain(labelOf('H1'));
      expect(text).not.toContain(C28.quote);
      expect(text).not.toMatch(/HELD-COMMENT-MARKER|HOLD-JSON-MARKER|SCORING-JSON-MARKER/);
      expect(text).not.toContain(itemId('H1'));
    });

    it('a chart line whose only item is held links to no item', async () => {
      const [h1] = await sql<{ line_no: number }[]>`
        select l.line_no from scoring_key_items k join chart_lines l on l.id = k.chart_line_id where k.id = ${itemId('H1')}`;
      const sharing = await sql`select 1 from scoring_key_items where chart_line_id = (select chart_line_id from scoring_key_items where id = ${itemId('H1')}) and id <> ${itemId('H1')}`;
      expect(sharing).toHaveLength(0);
      expect(r.view.items.map((i) => i.lineNo)).not.toContain(h1!.line_no);
    });

    it('keywords never reach the result', async () => {
      const [k] = await sql<{ id: string; keywords: string[] }[]>`select id, keywords from scoring_key_items where id = ${itemId('H4')}`;
      try {
        await sql`update scoring_key_items set keywords = array_append(keywords, 'KEYWORD-MARKER') where id = ${k!.id}`;
        expect(JSON.stringify(await ok(l, id))).not.toContain('KEYWORD-MARKER');
      } finally {
        await sql`update scoring_key_items set keywords = ${k!.keywords} where id = ${k!.id}`;
      }
    });
  });
});
