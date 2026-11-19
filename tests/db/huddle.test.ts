// Ticket E6 (REQ-FUNC-093 to 099, 128; D11, C04, C08). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in a throwaway schema: migrate, seed, then generate, edit, approve, revise, the reads,
// the routes and guest cleanup. The provider is always a local stand-in: no network, no model call.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '@/lib/api';
import { acceptNotice, ACCOUNT_TOKEN_PREFIX, loadSession, NOTICE_VERSION, sessionTokenHash, signSession, type Role, type Session } from '@/lib/auth';
import {
  allExcerpts,
  approveHuddle,
  citationLine,
  cueItemIdOf,
  fakeHuddleClient,
  generateHuddle,
  HUDDLE_FLOW,
  HUDDLE_MAX_INPUT_TOKENS,
  HUDDLE_MODEL,
  HUDDLE_PREFLIGHT_FLOW,
  HuddleConflict,
  huddleContentHash,
  huddleGenerateHandler,
  huddleGenerateOptions,
  HuddleInvalid,
  HuddleNotFound,
  huddleSaveHandler,
  huddleSaveOptions,
  listEducatorHuddles,
  listLearnerHuddles,
  loadCueLinks,
  loadPolicies,
  readHuddleForWarning,
  reviseHuddle,
  saveHuddle,
  type CueLink,
  type EducatorHuddle,
  type GenerateResult,
  type HuddleClient,
  type HuddleDeps,
  type HuddleRecord,
  type HuddleRequest,
  type PolicyVersion,
  type SupportedCue,
} from '@/lib/huddle';
import { readWarningDetail } from '@/lib/warning/load';
import { cleanupGuests } from '@/scripts/guests-cleanup';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed, UNIT_NORTH, UNIT_WEST } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/huddle.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const AS_OF_TEXT = '2026-11-19T18:00:00-08:00';
const AS_OF = new Date(AS_OF_TEXT);
const CODES = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9', 'H10', 'H11'];
const codeOf = (cueItemId: string) => CODES.find((code) => cueItemIdOf({ scenario: 'bed12', purpose: 'handoff', code }) === cueItemId) ?? '?';

describe.skipIf(!url)('E6 educator huddle (lib/huddle.ts)', () => {
  const SCHEMA = `e6_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const SECRET = 'e6-test-secret-0123456789abcdef0123456789abcdef';
  const ORIGIN = 'https://app.example';
  const ENV = { DEMO_AS_OF: AS_OF_TEXT };

  let admin: Sql;
  let one: Sql;
  let sql: Sql;
  let westId = '';
  let northId = '';
  let alertId = '';
  let firedCodes: string[] = [];
  const committed = loadCueLinks();

  type Who = { id: string; cookie: string; session: Session };
  /** A profile with a signed cookie. Guests get a guest_profiles row; a non-guest has none. */
  async function person(role: Role, unitId: string, guest = true): Promise<Who> {
    const id = randomUUID();
    await sql`
      insert into profiles (id, display_name, role, unit_id, notice_accepted_at, notice_version)
      values (${id}, ${`E6 ${role} ${id.slice(0, 8)}`}, ${role}::user_role, ${unitId}, ${new Date()}, ${NOTICE_VERSION})`;
    if (!guest) return { id, cookie: '', session: { profileId: id, role, unitId, isGuest: false, noticeAccepted: true, expiresAt: null } };
    await sql`insert into guest_profiles (profile_id, expires_at, addr_hash) values (${id}, now() + interval '1 hour', 'e6-test')`;
    const token = signSession({ profileId: id, role, expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
    const session = (await loadSession(sql, token, role, SECRET))!;
    return { id, cookie: `sr_${role}=${token}`, session };
  }

  type Spy = { client: HuddleDeps['client']; counts: number; generates: number; bodies: HuddleRequest[]; cues: SupportedCue[][] };
  /** A provider stand-in that records every request. `generate` defaults to the deterministic fake. */
  function spy(over: { tokens?: number; generate?: (body: HuddleRequest, cues: readonly SupportedCue[]) => ReturnType<HuddleClient['generate']> } = {}): Spy {
    const s: Spy = {
      counts: 0,
      generates: 0,
      bodies: [],
      cues: [],
      client: (_mode, cues) => ({
        fake: true,
        countTokens: async () => {
          s.counts++;
          return over.tokens ?? 900;
        },
        generate: async (body) => {
          s.generates++;
          s.bodies.push(body);
          s.cues.push([...cues]);
          return over.generate ? over.generate(body, cues) : fakeHuddleClient('fake_ok', cues).generate(body);
        },
      }),
    };
    return s;
  }
  const deps = (s: Spy, over: Partial<HuddleDeps> = {}): Partial<HuddleDeps> => ({ env: ENV, client: s.client, log: () => {}, ...over });
  const quiet: Partial<HuddleDeps> = { env: ENV, log: () => {} };

  const draft = (r: GenerateResult): EducatorHuddle => {
    if (r.status !== 'draft') throw new Error(`expected a draft, got ${r.status}`);
    return r.huddle;
  };
  const record = async (id: string) => (await sql<{ summary_json: HuddleRecord }[]>`select summary_json from preceptor_weekly_digests where id = ${id}`)[0]!.summary_json;
  const count = async (table: string, where = 'true') => Number((await sql.unsafe<{ n: string }[]>(`select count(*) as n from ${table} where ${where}`))[0]!.n);
  const expire = (id: string) => sql`update guest_profiles set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours' where profile_id = ${id}`;
  /** A script that names every cited policy, so the content checks pass after an edit or a revise. */
  const scriptFor = (h: EducatorHuddle, extra = 'Say each pending lab and who owns it.') =>
    `This is synthetic training data. ${h.citations.filter((c, i, all) => all.findIndex((o) => o.policyId === c.policyId && o.version === c.version) === i).map((c) => `${citationLine(c)}.`).join(' ')} ${extra}`;

  const api = () => createApi({ sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} });
  const post = (path: string, body: unknown, cookie: string, method = 'POST') =>
    new Request(`${ORIGIN}${path}`, { method, headers: new Headers({ host: 'app.example', origin: ORIGIN, cookie }), body: JSON.stringify(body) });

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    one = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(one);
    await seed(one, { asOf: AS_OF });
    sql = postgres(url!, { max: 6, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await sql`insert into model_prices values (${HUDDLE_MODEL}, 2000000, 10000000)`;
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
    northId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_NORTH}`)[0]!.id;
    alertId = (await sql<{ id: string }[]>`select id from unit_warnings where unit_id = ${westId} and level = 'alert' and as_of = ${AS_OF}`)[0]!.id;
    const edu = await person('educator', westId);
    const read = await readWarningDetail(sql, edu.session, alertId, ENV);
    if (read.status !== 'ok' || !read.detail.evidence) throw new Error('the seeded Alert is not readable');
    firedCodes = read.detail.evidence.family.signalA.cues.filter((c) => c.shown && c.fires).map((c) => codeOf(c.cueItemId));
  }, 60_000);

  beforeEach(async () => {
    await sql`delete from preceptor_weekly_digests`;
    await sql`update access_limits set kill_switch = false, daily_budget_microusd = 1000000000, total_budget_microusd = 1000000000`;
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await one?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  describe('generate (F093 to F096, F099)', () => {
    it('the seeded Alert fires H4 and H5 together; only H4 and its approved excerpts enter the request', async () => {
      expect(firedCodes).toContain('H4');
      expect(firedCodes).toContain('H5');
      const edu = await person('educator', westId);
      const s = spy();
      const h = draft(await generateHuddle(sql, edu.session, alertId, deps(s)));
      expect(s.generates).toBe(1);
      const sentCodes = s.cues[0]!.map((c) => c.code);
      expect(sentCodes).toContain('H4');
      expect(sentCodes).not.toContain('H5');
      const content = s.bodies[0]!.messages[0]!.content;
      expect(content).toContain('Reports potassium 3.1 and the pending repeat BMP');
      expect(content).not.toContain('dysrhythmia');
      expect(content).not.toContain('POL-ESC-007');
      expect(content).not.toContain('within 15 minutes');
      // Every excerpt sent is one of the five approved links, and every stored citation was sent.
      const approved = new Set(committed.map((l) => `${l.code}|${l.policyId}|${l.version}|${l.section}`));
      for (const e of allExcerpts(s.cues[0]!)) expect(approved.has(`${e.cueCode}|${e.policyId}|${e.version}|${e.section}`)).toBe(true);
      expect(h.citations.length).toBeGreaterThan(0);
      for (const c of h.citations) expect(content).toContain(c.excerpt.split('\n')[0]!);
    });

    it('when no fired cue is supported (H5 alone has no link) it refuses before any provider request, token counting included', async () => {
      const edu = await person('educator', westId);
      const s = spy();
      const auditBefore = await count('audit_log');
      const usageBefore = await count('model_usage');
      // Only H5 may be considered: it has no approved link, although the unit has approved policies.
      const onlyH5 = committed.filter((l) => l.code === 'H5');
      expect(onlyH5).toEqual([]);
      expect(await generateHuddle(sql, edu.session, alertId, deps(s, { links: () => onlyH5 }))).toEqual({ status: 'refused', reason: 'no_approved_policy' });
      expect([s.counts, s.generates]).toEqual([0, 0]);
      expect(await count('preceptor_weekly_digests')).toBe(0);
      expect(await count('audit_log')).toBe(auditBefore);
      expect(await count('model_usage')).toBe(usageBefore);
    });

    it('saves a draft with the evidence hash, excerpts, audience and one audited call', async () => {
      const edu = await person('educator', westId);
      const s = spy();
      const r = await generateHuddle(sql, edu.session, alertId, deps(s));
      const h = draft(r);
      expect(r).toMatchObject({ status: 'draft', huddleId: h.huddleId, created: true, script: h.script });
      expect(h).toMatchObject({ state: 'ready', status: 'draft', audience: 'private', revision: 1, mine: true, needsReReview: false, problems: [], edited: false, approvedAt: null });
      const rec = await record(h.huddleId);
      const hash = (await sql<{ h: string }[]>`select summary_json->>'evidenceHash' as h from unit_warnings where id = ${alertId}`)[0]!.h;
      expect(rec.evidenceHash).toBe(hash);
      expect(rec.citations[0]).toMatchObject({ excerptHash: expect.stringMatching(/^[0-9a-f]{64}$/), excerpt: expect.any(String), section: expect.any(String) });
      const row = (await sql<{ created_by: string; status: string; kind: string; unit_id: string; warning_id: string }[]>`select created_by, status, kind, unit_id, warning_id from preceptor_weekly_digests where id = ${h.huddleId}`)[0]!;
      expect(row).toEqual({ created_by: edu.id, status: 'draft', kind: 'huddle', unit_id: westId, warning_id: alertId });
      const audit = await sql<{ flow: string; input_ref: string; actor_id: string; ok: boolean; verification_method: string | null }[]>`
        select flow, input_ref, actor_id, (output_json->>'ok')::boolean as ok, verification_method from audit_log where actor_id = ${edu.id} order by flow`;
      expect(audit.map((a) => a.flow)).toEqual([HUDDLE_FLOW, HUDDLE_PREFLIGHT_FLOW]);
      expect(audit[0]).toMatchObject({ input_ref: h.huddleId, ok: true, verification_method: 'code_citation_check' });
      expect(await count('model_usage', `actor_id = '${edu.id}' and flow = '${HUDDLE_FLOW}'`)).toBe(1);
    });

    it('returns the existing huddle on a second request, with no second call', async () => {
      const edu = await person('educator', westId);
      const s = spy();
      const first = draft(await generateHuddle(sql, edu.session, alertId, deps(s)));
      const again = await generateHuddle(sql, edu.session, alertId, deps(s));
      expect(again).toMatchObject({ status: 'draft', huddleId: first.huddleId, created: false });
      expect([s.counts, s.generates]).toEqual([1, 1]);
      expect(await count('preceptor_weekly_digests')).toBe(1);
    });

    it('two simultaneous requests under a fresh lease make one generation call and one row', async () => {
      const edu = await person('educator', westId);
      const s = spy({
        generate: async (body, cues) => {
          await new Promise((r) => setTimeout(r, 150));
          return fakeHuddleClient('fake_ok', cues).generate(body);
        },
      });
      const results = await Promise.all([generateHuddle(sql, edu.session, alertId, deps(s)), generateHuddle(sql, edu.session, alertId, deps(s))]);
      expect(s.generates).toBe(1);
      expect(results.map((r) => r.status).sort()).toEqual(['draft', 'generating']);
      expect(await count('preceptor_weekly_digests')).toBe(1);
      expect(await count('model_usage', `actor_id = '${edu.id}'`)).toBe(1);
    });

    it('a failed call clears the claim, is audited, and the educator can try again', async () => {
      const edu = await person('educator', westId);
      const bad = spy({ generate: async (body, cues) => fakeHuddleClient('fake_fail', cues).generate(body) });
      await expect(generateHuddle(sql, edu.session, alertId, deps(bad))).rejects.toMatchObject({ reason: 'provider_failed' });
      expect(await count('preceptor_weekly_digests')).toBe(0);
      expect(await count('audit_log', `actor_id = '${edu.id}' and flow = '${HUDDLE_FLOW}' and (output_json->>'ok')::boolean = false`)).toBe(1);
      expect(draft(await generateHuddle(sql, edu.session, alertId, deps(spy()))).status).toBe('draft');
    });

    it('a citation that was not sent is refused and nothing is kept', async () => {
      const edu = await person('educator', westId);
      const s = spy({
        generate: async () => ({
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: JSON.stringify({ script: 'x', citations: [{ policyId: 'POL-ESC-007', version: '2.1', section: '2' }], questions: [] }) }],
          usage: { input_tokens: 10, output_tokens: 10 },
        }),
      });
      expect(await generateHuddle(sql, edu.session, alertId, deps(s))).toEqual({ status: 'refused', reason: 'citation_inactive' });
      expect(await count('preceptor_weekly_digests')).toBe(0);
    });

    it('a stale claim is taken over; the abandoned run stores nothing, though its call was made', async () => {
      const edu = await person('educator', westId);
      let letGo: () => void = () => {};
      const gate = new Promise<void>((r) => (letGo = r));
      const slow = spy({
        generate: async (body, cues) => {
          await gate;
          const r = await fakeHuddleClient('fake_ok', cues).generate(body);
          const out = JSON.parse(r.content[0]!.text!) as { script: string };
          out.script = out.script.replace('Fake huddle', 'ABANDONED RUN. Fake huddle');
          return { ...r, content: [{ type: 'text', text: JSON.stringify(out) }] };
        },
      });
      const abandoned = generateHuddle(sql, edu.session, alertId, deps(slow));
      while (slow.generates === 0) await new Promise((r) => setTimeout(r, 20));
      // Under a fresh lease a second request waits; with the lease expired it takes the claim over.
      expect(await generateHuddle(sql, edu.session, alertId, deps(spy()))).toEqual({ status: 'generating' });
      const fresh = spy();
      const taken = draft(await generateHuddle(sql, edu.session, alertId, deps(fresh, { leaseMs: 0 })));
      letGo();
      expect(await abandoned).toEqual({ status: 'generating' });
      const now = await readHuddleForWarning(sql, edu.session, alertId, quiet);
      expect(now!.huddleId).toBe(taken.huddleId);
      expect(now!.script).not.toContain('ABANDONED RUN');
      expect(await count('preceptor_weekly_digests')).toBe(1);
      // Honest accounting: both provider calls were made and both are recorded.
      expect([slow.generates, fresh.generates]).toEqual([1, 1]);
      expect(await count('model_usage', `actor_id = '${edu.id}'`)).toBe(2);
    });

    it('both kill switches stop generation before token counting', async () => {
      const edu = await person('educator', westId);
      const s = spy();
      await expect(generateHuddle(sql, edu.session, alertId, deps(s, { env: { ...ENV, MODEL_KILL_SWITCH: 'true' } }))).rejects.toMatchObject({ code: 'model_paused' });
      await sql`update access_limits set kill_switch = true`;
      await expect(generateHuddle(sql, edu.session, alertId, deps(s))).rejects.toMatchObject({ code: 'model_paused' });
      expect([s.counts, s.generates]).toEqual([0, 0]);
      expect(await count('preceptor_weekly_digests')).toBe(0);
      expect(await count('audit_log', `actor_id = '${edu.id}'`)).toBe(0);
    });

    it('a complete request over the input limit makes no generation call and reserves nothing', async () => {
      const edu = await person('educator', westId);
      const s = spy({ tokens: HUDDLE_MAX_INPUT_TOKENS + 1 });
      await expect(generateHuddle(sql, edu.session, alertId, deps(s))).rejects.toMatchObject({ code: 'input_too_large' });
      expect([s.counts, s.generates]).toEqual([1, 0]);
      expect(await count('preceptor_weekly_digests')).toBe(0);
      expect(await count('model_usage', `actor_id = '${edu.id}'`)).toBe(0);
      expect(await count('audit_log', `actor_id = '${edu.id}' and flow = '${HUDDLE_PREFLIGHT_FLOW}'`)).toBe(1);
    });

    it('evidence that changes during the call gives a conflict and no draft (C08)', async () => {
      const edu = await person('educator', westId);
      const original = (await sql<{ s: unknown }[]>`select summary_json as s from unit_warnings where id = ${alertId}`)[0]!.s;
      const s = spy({
        generate: async (body, cues) => {
          await sql`update unit_warnings set summary_json = summary_json || '{"evidenceHash":"changed"}'::jsonb where id = ${alertId}`;
          return fakeHuddleClient('fake_ok', cues).generate(body);
        },
      });
      try {
        await expect(generateHuddle(sql, edu.session, alertId, deps(s))).rejects.toBeInstanceOf(HuddleConflict);
        expect(await count('preceptor_weekly_digests')).toBe(0);
      } finally {
        await sql`update unit_warnings set summary_json = ${sql.json(original as never)} where id = ${alertId}`;
      }
    });

    it('refuses a warning that is not an Alert, another unit, an unknown id, and a learner', async () => {
      const edu = await person('educator', westId);
      const north = await person('educator', northId);
      const learner = await person('learner', westId);
      const s = spy();
      const watch = (await sql<{ id: string }[]>`select id from unit_warnings where unit_id = ${westId} and level <> 'alert' and as_of = ${AS_OF} limit 1`)[0]!.id;
      await expect(generateHuddle(sql, edu.session, watch, deps(s))).rejects.toBeInstanceOf(HuddleConflict);
      await expect(generateHuddle(sql, north.session, alertId, deps(s))).rejects.toBeInstanceOf(HuddleNotFound);
      await expect(generateHuddle(sql, edu.session, randomUUID(), deps(s))).rejects.toBeInstanceOf(HuddleNotFound);
      await expect(generateHuddle(sql, learner.session, alertId, deps(s))).rejects.toThrow();
      expect([s.counts, s.generates]).toEqual([0, 0]);
    });
  });

  describe('edit and approve (F097, F098, F128 lean)', () => {
    it('saves an edit, increments the revision, and refuses an old revision, too many words and bad questions', async () => {
      const edu = await person('educator', westId);
      const h = draft(await generateHuddle(sql, edu.session, alertId, deps(spy())));
      const saved = await saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 1, script: scriptFor(h, 'Edited.'), questions: h.questions }, quiet);
      expect(saved).toMatchObject({ revision: 2, edited: true, status: 'draft', problems: [] });
      expect(saved.script).toContain('Edited.');
      // A stale tab still holds revision 1.
      await expect(saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 1, script: 'Stale tab.', questions: h.questions }, quiet)).rejects.toBeInstanceOf(HuddleConflict);
      await expect(saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, script: 'word '.repeat(111), questions: h.questions }, quiet)).rejects.toBeInstanceOf(HuddleInvalid);
      await expect(saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, script: ' ', questions: h.questions }, quiet)).rejects.toBeInstanceOf(HuddleInvalid);
      const dup = [{ ...h.questions[0]!, options: ['a', 'a', 'b', 'c'] }, h.questions[1]!];
      await expect(saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, script: saved.script, questions: dup }, quiet)).rejects.toBeInstanceOf(HuddleInvalid);
      expect((await record(h.huddleId)).script).toContain('Edited.');
    });

    it('approval needs the confirmation and the current revision, and records the confirmation against the content hash', async () => {
      const edu = await person('educator', westId);
      const h = draft(await generateHuddle(sql, edu.session, alertId, deps(spy())));
      await expect(approveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 1, confirmed: false }, quiet)).rejects.toBeInstanceOf(HuddleInvalid);
      await saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 1, script: scriptFor(h, 'Newer edit.'), questions: h.questions }, quiet);
      // A stale tab cannot approve the newer edit under what it saw.
      await expect(approveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 1, confirmed: true }, quiet)).rejects.toBeInstanceOf(HuddleConflict);
      expect((await sql<{ status: string }[]>`select status from preceptor_weekly_digests where id = ${h.huddleId}`)[0]!.status).toBe('draft');

      const approved = await approveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, confirmed: true }, quiet);
      expect(approved).toMatchObject({ status: 'approved_published', audience: 'private', revision: 2 });
      const rec = await record(h.huddleId);
      const row = (await sql<{ content_hash: string; approved_by: string; approved_at: Date }[]>`select content_hash, approved_by, approved_at from preceptor_weekly_digests where id = ${h.huddleId}`)[0]!;
      expect(row.content_hash).toBe(huddleContentHash(rec));
      expect(row.approved_by).toBe(edu.id);
      expect(rec.confirmation).toMatchObject({ confirmedBy: edu.id, contentHash: row.content_hash });
      expect(rec.confirmation!.text).toContain('confirm they support this script and both questions');
      // Approved: no further edit or second approval.
      await expect(saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, script: rec.script, questions: rec.questions }, quiet)).rejects.toBeInstanceOf(HuddleConflict);
      await expect(approveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, confirmed: true }, quiet)).rejects.toBeInstanceOf(HuddleConflict);
    });

    it('approval is blocked when the text fails the checks or the warning evidence has changed', async () => {
      const edu = await person('educator', westId);
      const h = draft(await generateHuddle(sql, edu.session, alertId, deps(spy())));
      const unnamed = await saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 1, script: 'This is synthetic training data. Say each pending lab.', questions: h.questions }, quiet);
      expect(unnamed.problems).toEqual(['citation_not_named']);
      await expect(approveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, confirmed: true }, quiet)).rejects.toBeInstanceOf(HuddleConflict);
      await saveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 2, script: scriptFor(h), questions: h.questions }, quiet);

      const original = (await sql<{ s: unknown }[]>`select summary_json as s from unit_warnings where id = ${alertId}`)[0]!.s;
      try {
        await sql`update unit_warnings set summary_json = summary_json || '{"evidenceHash":"changed"}'::jsonb where id = ${alertId}`;
        await expect(approveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 3, confirmed: true }, quiet)).rejects.toBeInstanceOf(HuddleConflict);
      } finally {
        await sql`update unit_warnings set summary_json = ${sql.json(original as never)} where id = ${alertId}`;
      }
      expect((await approveHuddle(sql, edu.session, { huddleId: h.huddleId, revision: 3, confirmed: true }, quiet)).status).toBe('approved_published');
    });
  });

  describe('audience (D11, C04)', () => {
    it('two guest educators on the same unit cannot read, edit, approve or revise each other’s huddle', async () => {
      const a = await person('educator', westId);
      const b = await person('educator', westId);
      const learner = await person('learner', westId);
      const sa = spy();
      const ha = draft(await generateHuddle(sql, a.session, alertId, deps(sa)));
      await approveHuddle(sql, a.session, { huddleId: ha.huddleId, revision: 1, confirmed: true }, quiet);

      expect(await readHuddleForWarning(sql, b.session, alertId, quiet)).toBeNull();
      expect(await listEducatorHuddles(sql, b.session, quiet)).toEqual([]);
      expect(await listLearnerHuddles(sql, learner.session, quiet)).toEqual([]);
      await expect(saveHuddle(sql, b.session, { huddleId: ha.huddleId, revision: 1, script: 'Mine now.', questions: ha.questions }, quiet)).rejects.toBeInstanceOf(HuddleNotFound);
      await expect(approveHuddle(sql, b.session, { huddleId: ha.huddleId, revision: 1, confirmed: true }, quiet)).rejects.toBeInstanceOf(HuddleNotFound);
      await expect(reviseHuddle(sql, b.session, { huddleId: ha.huddleId, revision: 1 }, quiet)).rejects.toBeInstanceOf(HuddleNotFound);

      // B gets a separate huddle of their own; A still sees only A's.
      const hb = draft(await generateHuddle(sql, b.session, alertId, deps(spy())));
      expect(hb.huddleId).not.toBe(ha.huddleId);
      expect((await listEducatorHuddles(sql, a.session, quiet)).map((h) => h.huddleId)).toEqual([ha.huddleId]);
      expect((await listEducatorHuddles(sql, b.session, quiet)).map((h) => h.huddleId)).toEqual([hb.huddleId]);
      expect((await record(ha.huddleId)).script).not.toContain('Mine now.');
    });

    it('routes: a guest may generate and edit their own; another guest’s huddle is not found; a learner is refused', async () => {
      const a = await person('educator', westId);
      const b = await person('educator', westId);
      const learner = await person('learner', westId);
      const h = draft(await generateHuddle(sql, a.session, alertId, deps(spy())));
      const patch = (cookie: string, revision: number) =>
        api()(huddleSaveOptions, huddleSaveHandler)(post(`/api/educator/huddles/${h.huddleId}`, { revision, script: scriptFor(h, 'By route.'), questions: h.questions }, cookie, 'PATCH'), {
          params: Promise.resolve({ id: h.huddleId }),
        });
      expect((await patch(b.cookie, 1)).status).toBe(404);
      expect((await patch(learner.cookie, 1)).status).toBe(401);
      const ok = await patch(a.cookie, 1);
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as EducatorHuddle).revision).toBe(2);
      expect((await patch(a.cookie, 1)).status).toBe(409);
      // Generate through the route returns the existing huddle (no provider is reached for it).
      const saved = process.env.DEMO_AS_OF;
      process.env.DEMO_AS_OF = AS_OF_TEXT;
      try {
        const again = await api()(huddleGenerateOptions, huddleGenerateHandler)(post('/api/educator/huddle-generate', { warningId: h.warningId }, a.cookie));
        expect(again.status).toBe(200);
        expect(await again.json()).toMatchObject({ status: 'draft', huddleId: h.huddleId, created: false });
        expect((await api()(huddleGenerateOptions, huddleGenerateHandler)(post('/api/educator/huddle-generate', { warningId: h.warningId, extra: 1 }, a.cookie))).status).toBe(400);
      } finally {
        if (saved === undefined) delete process.env.DEMO_AS_OF;
        else process.env.DEMO_AS_OF = saved;
      }
    });

    it('a learner sees only an approved unit huddle, with no draft, cue label, excerpt record or answer index', async () => {
      const staff = await person('educator', westId, false);
      const guestEdu = await person('educator', westId);
      const learner = await person('learner', westId);
      const northLearner = await person('learner', northId);
      const h = draft(await generateHuddle(sql, staff.session, alertId, deps(spy())));
      expect(h.audience).toBe('unit');
      expect(await listLearnerHuddles(sql, learner.session, quiet)).toEqual([]);
      expect(await readHuddleForWarning(sql, guestEdu.session, alertId, quiet)).toBeNull();

      await approveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 1, confirmed: true }, quiet);
      const seen = await listLearnerHuddles(sql, learner.session, quiet);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ huddleId: h.huddleId, script: h.script });
      expect(Object.keys(seen[0]!).sort()).toEqual(['approvedAt', 'citations', 'huddleId', 'questions', 'script']);
      expect(Object.keys(seen[0]!.questions[0]!).sort()).toEqual(['options', 'stem', 'step']);
      expect(Object.keys(seen[0]!.citations[0]!).sort()).toEqual(['effectiveDate', 'policyId', 'title', 'version']);
      const text = JSON.stringify(seen);
      for (const hidden of ['answerIndex', 'excerpt', 'cueCode', 'cueItemId', 'Reports potassium', 'evidenceHash', 'confirmation', staff.id]) expect(text).not.toContain(hidden);

      expect(await listLearnerHuddles(sql, northLearner.session, quiet)).toEqual([]);
      // Another educator of the unit may read the approved unit huddle, but it is not theirs to change.
      const other = await readHuddleForWarning(sql, guestEdu.session, alertId, quiet);
      expect(other).toMatchObject({ huddleId: h.huddleId, mine: false, status: 'approved_published' });
      await expect(reviseHuddle(sql, guestEdu.session, { huddleId: h.huddleId, revision: 1 }, quiet)).rejects.toBeInstanceOf(HuddleNotFound);
      await expect(listLearnerHuddles(sql, staff.session, quiet)).rejects.toThrow();
    });

    // L1.2 follow-up (Demo accounts): a self-registered educator must never publish to the unit.
    it('a demo-account educator’s approved huddle stays private: no learner and no other educator sees it', async () => {
      const username = `demoedu_${randomUUID().slice(0, 6)}`;
      const [acct] = await sql<{ profile_id: string }[]>`select profile_id from provision_demo_account('educator'::user_role, ${username}, 'scrypt$test$not$a$real$hash')`;
      const token = `${ACCOUNT_TOKEN_PREFIX}${randomUUID()}`;
      await sql`insert into user_sessions (token_hash, profile_id, expires_at) values (${sessionTokenHash(token)}, ${acct!.profile_id}, now() + interval '1 hour')`;
      await acceptNotice(sql, acct!.profile_id);
      const demo = (await loadSession(sql, token, 'educator', SECRET))!;
      expect(demo).toMatchObject({ kind: 'demo_account', isGuest: true, noticeAccepted: true, unitId: westId });
      const learner = await person('learner', westId);
      const otherEdu = await person('educator', westId);
      const staff = await person('educator', westId, false);

      const h = draft(await generateHuddle(sql, demo, alertId, deps(spy())));
      expect(h.audience).toBe('private');
      const approved = await approveHuddle(sql, demo, { huddleId: h.huddleId, revision: 1, confirmed: true }, quiet);
      expect(approved).toMatchObject({ status: 'approved_published', audience: 'private' });
      expect(await listLearnerHuddles(sql, learner.session, quiet)).toEqual([]);
      expect(await readHuddleForWarning(sql, otherEdu.session, alertId, quiet)).toBeNull();
      expect(await readHuddleForWarning(sql, staff.session, alertId, quiet)).toBeNull();
      await expect(reviseHuddle(sql, otherEdu.session, { huddleId: h.huddleId, revision: 2 }, quiet)).rejects.toBeInstanceOf(HuddleNotFound);
    });
  });

  describe('policy change after approval (F128 lean)', () => {
    /** Test files: LAB-009 §3 is the one supporting excerpt for the first supported fired cue. */
    const base = loadPolicies();
    const withLab = (edit: (p: PolicyVersion) => PolicyVersion | PolicyVersion[] | null): PolicyVersion[] =>
      base.flatMap((p) => (p.policyId === 'POL-LAB-009' ? (edit(p) ?? []) : [p]));
    const linkTo = (version: string): CueLink[] => [{ scenario: 'bed12', purpose: 'handoff', code: 'H4', policyId: 'POL-LAB-009', version, section: '3', reviewed: true }];
    const v15 = (p: PolicyVersion): PolicyVersion => ({
      ...p,
      version: '1.5',
      effectiveDate: '2026-06-01',
      supersedes: '1.4',
      sections: new Map([...p.sections, ['3', { title: 'Pending Results', text: 'Include pending labs and the name of the nurse who will follow them up.' }]]),
    });

    it('approve → policy replaced → needs re-review and withheld → Revise attaches the new excerpt → reapprove → shown again', async () => {
      const staff = await person('educator', westId, false);
      const learner = await person('learner', westId);
      let policies = base;
      let links = linkTo('1.4');
      const live: Partial<HuddleDeps> = { env: ENV, log: () => {}, policies: () => policies, links: () => links };
      const h = draft(await generateHuddle(sql, staff.session, alertId, { ...live, client: spy().client }));
      expect(h.citations.map((c) => `${c.policyId} ${c.version}`)).toEqual(['POL-LAB-009 1.4']);
      await approveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 1, confirmed: true }, live);
      expect(await listLearnerHuddles(sql, learner.session, live)).toHaveLength(1);

      // The cited version is replaced: v1.5 supersedes v1.4 and the mapping now points at v1.5.
      policies = withLab((p) => [p, v15(p)]);
      links = linkTo('1.5');
      const stale = await readHuddleForWarning(sql, staff.session, alertId, live);
      expect(stale).toMatchObject({ needsReReview: true, status: 'approved_published' });
      expect(await listLearnerHuddles(sql, learner.session, live)).toEqual([]);

      await expect(reviseHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 99 }, live)).rejects.toBeInstanceOf(HuddleConflict);
      const revised = await reviseHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 1 }, live);
      expect(revised).toMatchObject({ status: 'draft', revision: 2, needsReReview: false, approvedAt: null, script: h.script });
      expect(revised.citations.map((c) => `${c.policyId} ${c.version} ${c.excerpt}`)).toEqual(['POL-LAB-009 1.5 Include pending labs and the name of the nurse who will follow them up.']);
      // The old script still names version 1.4, so it cannot be approved as it is.
      expect(revised.problems).toEqual(['citation_not_named']);
      const row = (await sql<{ approved_by: string | null; approved_at: Date | null; content_hash: string | null }[]>`select approved_by, approved_at, content_hash from preceptor_weekly_digests where id = ${h.huddleId}`)[0]!;
      expect(row).toEqual({ approved_by: null, approved_at: null, content_hash: null });
      expect((await record(h.huddleId)).confirmation).toBeNull();
      expect(await listLearnerHuddles(sql, learner.session, live)).toEqual([]);
      await expect(approveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 2, confirmed: true }, live)).rejects.toBeInstanceOf(HuddleConflict);

      const edited = await saveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 2, script: scriptFor(revised, 'Name who follows up each pending lab.'), questions: revised.questions }, live);
      expect(edited.problems).toEqual([]);
      expect(await listLearnerHuddles(sql, learner.session, live)).toEqual([]);
      const again = await approveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 3, confirmed: true }, live);
      expect(again.status).toBe('approved_published');
      const shown = await listLearnerHuddles(sql, learner.session, live);
      expect(shown).toHaveLength(1);
      expect(shown[0]!.citations).toEqual([{ policyId: 'POL-LAB-009', title: 'Critical Lab Reporting and Electrolyte Replacement', version: '1.5', effectiveDate: '2026-06-01' }]);
      expect((await record(h.huddleId)).confirmation!.contentHash).toBe(huddleContentHash(await record(h.huddleId)));
    });

    it('a changed excerpt text alone also flags the huddle', async () => {
      const staff = await person('educator', westId, false);
      let policies = base;
      const live: Partial<HuddleDeps> = { env: ENV, log: () => {}, policies: () => policies, links: () => linkTo('1.4') };
      const h = draft(await generateHuddle(sql, staff.session, alertId, { ...live, client: spy().client }));
      policies = withLab((p) => ({ ...p, sections: new Map([...p.sections, ['3', { title: 'Pending Results', text: 'Reworded.' }]]) }));
      expect((await readHuddleForWarning(sql, staff.session, alertId, live))!.needsReReview).toBe(true);
      // A draft cannot be approved against the old excerpt either.
      await expect(approveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 1, confirmed: true }, live)).rejects.toBeInstanceOf(HuddleConflict);
    });

    it('a policy removed with no eligible replacement: Revise gives a draft with no citations and approval is refused', async () => {
      const staff = await person('educator', westId, false);
      const learner = await person('learner', westId);
      let policies = base;
      const live: Partial<HuddleDeps> = { env: ENV, log: () => {}, policies: () => policies, links: () => linkTo('1.4') };
      const h = draft(await generateHuddle(sql, staff.session, alertId, { ...live, client: spy().client }));
      await approveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 1, confirmed: true }, live);
      policies = withLab(() => null);
      expect(await listLearnerHuddles(sql, learner.session, live)).toEqual([]);
      const revised = await reviseHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 1 }, live);
      expect(revised).toMatchObject({ status: 'draft', citations: [], revision: 2 });
      expect(revised.problems).toContain('no_citation');
      await expect(approveHuddle(sql, staff.session, { huddleId: h.huddleId, revision: 2, confirmed: true }, live)).rejects.toBeInstanceOf(HuddleConflict);
      expect(await listLearnerHuddles(sql, learner.session, live)).toEqual([]);
    });
  });

  describe('guest cleanup (migration 0004)', () => {
    it('deletes expired guests with an abandoned, a draft and an approved private huddle; keeps protected guests and other educators’ huddles', async () => {
      const abandonedGuest = await person('educator', westId);
      const draftGuest = await person('educator', westId);
      const approvedGuest = await person('educator', westId);
      const heldGuest = await person('educator', westId);
      const liveGuest = await person('educator', westId);
      const staff = await person('educator', westId, false);

      // An abandoned run: the claim row is committed and the provider never answers.
      let letGo: () => void = () => {};
      const never = new Promise<void>((r) => (letGo = r));
      const hung = spy({ generate: async (body, cues) => (await never, fakeHuddleClient('fake_ok', cues).generate(body)) });
      const abandoned = generateHuddle(sql, abandonedGuest.session, alertId, deps(hung));
      while (hung.generates === 0) await new Promise((r) => setTimeout(r, 20));
      const claimRow = (await sql<{ id: string; summary_json: HuddleRecord; created_by: string }[]>`select id, summary_json, created_by from preceptor_weekly_digests where created_by = ${abandonedGuest.id}`)[0]!;
      expect(claimRow.summary_json).toMatchObject({ state: 'generating', audience: 'private' });

      const d1 = draft(await generateHuddle(sql, draftGuest.session, alertId, deps(spy())));
      const d2 = draft(await generateHuddle(sql, approvedGuest.session, alertId, deps(spy())));
      await approveHuddle(sql, approvedGuest.session, { huddleId: d2.huddleId, revision: 1, confirmed: true }, quiet);
      // A protected shared reference: a digest that is not a private huddle. This guest also has a private huddle.
      const d3 = draft(await generateHuddle(sql, heldGuest.session, alertId, deps(spy())));
      const shared = (await sql<{ id: string }[]>`insert into preceptor_weekly_digests (unit_id, kind, summary_json, created_by) values (${westId}, 'weekly_digest', '{}', ${heldGuest.id}) returning id`)[0]!.id;
      const d4 = draft(await generateHuddle(sql, liveGuest.session, alertId, deps(spy())));
      const d5 = draft(await generateHuddle(sql, staff.session, alertId, deps(spy())));
      await approveHuddle(sql, staff.session, { huddleId: d5.huddleId, revision: 1, confirmed: true }, quiet);

      expect(await cleanupGuests(sql)).toBe(0);
      for (const g of [abandonedGuest, draftGuest, approvedGuest, heldGuest]) await expire(g.id);
      expect(await cleanupGuests(sql)).toBe(3);

      const left = (await sql<{ id: string }[]>`select id from preceptor_weekly_digests order by id`).map((r) => r.id).sort();
      expect(left).toEqual([d3.huddleId, shared, d4.huddleId, d5.huddleId].sort());
      expect(left).not.toContain(claimRow.id);
      expect(left).not.toContain(d1.huddleId);
      expect(left).not.toContain(d2.huddleId);
      const ids = [abandonedGuest.id, draftGuest.id, approvedGuest.id].map((i) => `'${i}'`).join(',');
      expect(await count('profiles', `id in (${ids})`)).toBe(0);
      expect(await count('guest_profiles', `profile_id in (${ids})`)).toBe(0);
      expect(await count('profiles', `id in ('${heldGuest.id}', '${liveGuest.id}', '${staff.id}')`)).toBe(3);
      // The audit and usage rows of the deleted guests are kept.
      expect(await count('audit_log', `actor_id = '${draftGuest.id}' and flow = '${HUDDLE_FLOW}'`)).toBe(1);

      // The abandoned run answers after its guest is gone: it stores nothing.
      letGo();
      expect(await abandoned).toEqual({ status: 'generating' });
      expect((await sql<{ id: string }[]>`select id from preceptor_weekly_digests`).map((r) => r.id).sort()).toEqual(left);
      expect(await cleanupGuests(sql)).toBe(0);
    });
  });
});
