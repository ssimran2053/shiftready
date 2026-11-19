// Ticket B6 (REQ-FUNC-068, 069; D11, C04). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in a throwaway schema: migrate, seed, then the queue reader, the recorder and both routes.
// Rows a test adds are removed before it ends. No network, no model call.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '@/lib/api';
import { loadSession, NOTICE_VERSION, signSession, type Role, type Session } from '@/lib/auth';
import { readResults } from '@/lib/results';
import {
  readReviewQueue,
  recordReview,
  ReviewAccessError,
  ReviewInvalid,
  ReviewNotFound,
  reviewPostHandler,
  reviewPostOptions,
  reviewQueueHandler,
  reviewQueueOptions,
  TIER_ORDER,
  type RecordedReview,
  type ReviewQueue,
} from '@/lib/reviews';
import { readUnitWarnings } from '@/lib/warning/load';
import { cleanupGuests } from '@/scripts/guests-cleanup';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed, UNIT_NORTH, UNIT_WEST } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/reviews.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const GUEST_QUOTE = 'GUEST-ONLY-QUOTE-7f3a';
const NORTH_QUOTE = 'NORTH-ONLY-QUOTE-91bc';

describe.skipIf(!url)('B6 educator review queue (lib/reviews.ts)', () => {
  const SCHEMA = `b6_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const SECRET = 'b6-test-secret-0123456789abcdef0123456789abcdef';
  const ORIGIN = 'https://app.example';

  let admin: Sql;
  let one: Sql;
  let sql: Sql;
  let savedEnv: string | undefined;
  let westId = '';
  let northId = '';
  let scenarioId = '';
  let keyItemId = '';
  let guestItem = '';
  let northItem = '';
  let guestAttempt = '';
  let guestLearnerSession: Session;
  const extraAttempts: string[] = [];

  type Who = { id: string; cookie: string; session: Session };
  /** A guest profile with a signed cookie. `notice: false` leaves the notice unaccepted. */
  async function person(role: Role, unitId: string, notice = true): Promise<Who> {
    const id = randomUUID();
    await sql`
      insert into profiles (id, display_name, role, unit_id, notice_accepted_at, notice_version)
      values (${id}, ${`B6 ${role} ${id.slice(0, 8)}`}, ${role}::user_role, ${unitId}, ${notice ? new Date() : null}, ${notice ? NOTICE_VERSION : null})`;
    await sql`insert into guest_profiles (profile_id, expires_at, addr_hash) values (${id}, now() + interval '1 hour', 'b6-test')`;
    const token = signSession({ profileId: id, role, expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
    const session = (await loadSession(sql, token, role, SECRET))!;
    return { id, cookie: `sr_${role}=${token}`, session };
  }
  /** One scored attempt with one item carrying `quote`. */
  async function attemptWithItem(learnerId: string, seeded: boolean, quote: string): Promise<string> {
    const a = (
      await sql<{ id: string }[]>`
        insert into attempts (learner_id, scenario_id, kind, status, scoring_status, transcript, is_synthetic_seed, submitted_at)
        values (${learnerId}, ${scenarioId}, 'handoff', 'submitted', 'succeeded', ${quote}, ${seeded}, now()) returning id`
    )[0]!.id;
    extraAttempts.push(a);
    const f = (await sql<{ id: string }[]>`insert into feedback (attempt_id, model, prompt_version, key_version, coverage_json) values (${a}, 'm', 'p', 'k', '{}') returning id`)[0]!.id;
    return (
      await sql<{ id: string }[]>`
        insert into feedback_items (feedback_id, key_item_id, verdict, evidence, evidence_char_start, confidence, triage_tier)
        values (${f}, ${keyItemId}, 'covered', ${quote}, 0, 0.9, 'priority_review') returning id`
    )[0]!.id;
  }

  const api = () => createApi({ sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} });
  const getQueue = (query: string, cookie?: string) =>
    api()(reviewQueueOptions, reviewQueueHandler)(
      new Request(`${ORIGIN}/api/educator/reviews${query}`, { headers: { host: 'app.example', ...(cookie ? { cookie } : {}) } }),
    );
  const postReview = (body: unknown, cookie?: string, origin: string | null = ORIGIN) =>
    api()(reviewPostOptions, reviewPostHandler)(
      new Request(`${ORIGIN}/api/educator/reviews`, {
        method: 'POST',
        headers: new Headers({ host: 'app.example', ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}) }),
        body: JSON.stringify(body),
      }),
    );
  const reviewCount = async () => (await sql<{ n: number }[]>`select count(*)::int as n from educator_reviews`)[0]!.n;
  /** Every stored value a review must leave alone, as one comparable object. */
  const stored = async () => ({
    items: await sql`select fi.*, fi.xmin::text as x from feedback_items fi order by fi.id`,
    feedback: await sql`select f.*, f.xmin::text as x from feedback f order by f.id`,
    attempts: await sql`select a.*, a.xmin::text as x from attempts a order by a.id`,
    warnings: await sql`select w.*, w.xmin::text as x from unit_warnings w order by w.id`,
  });
  const seededItem = async (verdict: string, offset = 0) =>
    (
      await sql<{ id: string }[]>`
        select fi.id from feedback_items fi join feedback f on f.id = fi.feedback_id join attempts a on a.id = f.attempt_id
          join profiles p on p.id = a.learner_id
         -- 4-West only: the extra seeded 3 North item has a random id and could otherwise sort first (seen once, Nov 18).
         where a.is_synthetic_seed and p.unit_id = ${westId} and fi.verdict = ${verdict}::verdict order by fi.id offset ${offset} limit 1`
    )[0]!.id;

  beforeAll(async () => {
    savedEnv = process.env.DEMO_AS_OF;
    process.env.DEMO_AS_OF = '2026-11-19T18:00:00-08:00';
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    one = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(one);
    await seed(one, { asOf: AS_OF });
    sql = postgres(url!, { max: 4, onnotice: () => {}, connection: { search_path: SCHEMA } });
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
    northId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_NORTH}`)[0]!.id;
    scenarioId = (await sql<{ id: string }[]>`select scenario_id as id from attempts where is_synthetic_seed limit 1`)[0]!.id;
    keyItemId = (await sql<{ id: string }[]>`select id from scoring_key_items order by id limit 1`)[0]!.id;
    const guestLearner = await person('learner', westId);
    guestItem = await attemptWithItem(guestLearner.id, false, GUEST_QUOTE);
    guestAttempt = extraAttempts.at(-1)!;
    guestLearnerSession = guestLearner.session;
    const northLearner = (await sql<{ id: string }[]>`select id from profiles where display_name = 'Synthetic Learner 3N-01'`)[0]!.id;
    northItem = await attemptWithItem(northLearner, true, NORTH_QUOTE);
  }, 60_000);

  beforeEach(async () => {
    await sql`delete from educator_reviews`;
  });

  afterAll(async () => {
    if (savedEnv === undefined) delete process.env.DEMO_AS_OF;
    else process.env.DEMO_AS_OF = savedEnv;
    await sql?.end({ timeout: 5 });
    await one?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  describe('queue contents and order (F068)', () => {
    it("lists only seeded items of the educator's own unit, with no learner identity", async () => {
      const edu = await person('educator', westId);
      const q = await readReviewQueue(sql, edu.session);
      expect(q.unitId).toBe(westId);
      expect(q.items).toHaveLength(12 * 11);
      expect(q.reviewed).toBe(0);
      const ids = q.items.map((i) => i.itemId);
      expect(ids).not.toContain(guestItem);
      expect(ids).not.toContain(northItem);
      const text = JSON.stringify(q);
      expect(text).not.toContain(GUEST_QUOTE);
      expect(text).not.toContain(NORTH_QUOTE);
      expect(text).not.toMatch(/Synthetic Learner|learner_id|learnerId/);
      expect(new Set(q.items.map((i) => i.attemptNo))).toEqual(new Set(Array.from({ length: 12 }, (_, i) => i + 1)));
    });

    it('puts priority items first, then the standard sample, then auto-approved; critical first inside a tier', async () => {
      const edu = await person('educator', westId);
      const before = await readReviewQueue(sql, edu.session);
      const pick = (critical: boolean, skip: number) => before.items.filter((i) => i.critical === critical)[skip]!.itemId;
      const auto = pick(true, 0);
      const priorityPlain = pick(false, 0);
      const priorityCritical = pick(true, 1);
      try {
        await sql`update feedback_items set triage_tier = 'auto_approved' where id = ${auto}`;
        await sql`update feedback_items set triage_tier = 'priority_review' where id in ${sql([priorityPlain, priorityCritical])}`;
        const q = await readReviewQueue(sql, edu.session);
        expect(q.items.slice(0, 2).map((i) => i.itemId)).toEqual([priorityCritical, priorityPlain]);
        expect(q.items.at(-1)!.itemId).toBe(auto);
        const ranks = q.items.map((i) => TIER_ORDER.indexOf(i.tier));
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        expect(ranks.filter((r) => r === 0)).toHaveLength(2);
        for (const tier of TIER_ORDER) {
          const flags = q.items.filter((i) => i.tier === tier).map((i) => (i.critical ? 0 : 1));
          expect(flags).toEqual([...flags].sort((a, b) => a - b));
        }
      } finally {
        await sql`update feedback_items set triage_tier = 'standard_sample' where id in ${sql([auto, priorityPlain, priorityCritical])}`;
      }
    });

    it("gives another unit's educator that unit's seeded items only", async () => {
      const north = await person('educator', northId);
      const q = await readReviewQueue(sql, north.session);
      expect(q.items.map((i) => i.itemId)).toEqual([northItem]);
    });
  });

  describe('access on reads', () => {
    it('refuses a learner session, an unaccepted notice and a session without a unit', async () => {
      const learner = await person('learner', westId);
      const noNotice = await person('educator', westId, false);
      const edu = await person('educator', westId);
      await expect(readReviewQueue(sql, learner.session)).rejects.toBeInstanceOf(ReviewAccessError);
      await expect(readReviewQueue(sql, noNotice.session)).rejects.toBeInstanceOf(ReviewAccessError);
      await expect(readReviewQueue(sql, { ...edu.session, unitId: null })).rejects.toBeInstanceOf(ReviewAccessError);
    });

    it('GET: 401 without an educator cookie, 403 before the notice, 403 for another unit, 400 for a bad unit id', async () => {
      const learner = await person('learner', westId);
      const noNotice = await person('educator', westId, false);
      const edu = await person('educator', westId);
      expect((await getQueue(`?unitId=${westId}`)).status).toBe(401);
      expect((await getQueue(`?unitId=${westId}`, learner.cookie)).status).toBe(401);
      expect((await getQueue(`?unitId=${westId}`, noNotice.cookie)).status).toBe(403);
      const other = await getQueue(`?unitId=${northId}`, edu.cookie);
      expect(other.status).toBe(403);
      expect(await other.text()).not.toContain(NORTH_QUOTE);
      expect((await getQueue('?unitId=nope', edu.cookie)).status).toBe(400);
      expect((await getQueue('', edu.cookie)).status).toBe(400);
      const ok = await getQueue(`?unitId=${westId}`, edu.cookie);
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as ReviewQueue).items).toHaveLength(132);
    });
  });

  describe('access on writes', () => {
    it("refuses a direct POST for a real guest's item and for another unit's item: no row, no evidence", async () => {
      const edu = await person('educator', westId);
      for (const [id, quote] of [
        [guestItem, GUEST_QUOTE],
        [northItem, NORTH_QUOTE],
        [randomUUID(), GUEST_QUOTE],
      ] as const) {
        for (const body of [
          { feedbackItemId: id, decision: 'confirm' },
          { feedbackItemId: id, decision: 'override', overrideVerdict: 'missed', note: 'n' },
        ]) {
          const res = await postReview(body, edu.cookie);
          expect(res.status).toBe(404);
          const text = await res.text();
          expect(JSON.parse(text)).toEqual({ error: { code: 'not_found', message: 'Not found.' } });
          expect(text).not.toContain(quote);
        }
        await expect(recordReview(sql, edu.session, { feedbackItemId: id, decision: 'confirm' })).rejects.toBeInstanceOf(ReviewNotFound);
      }
      expect(await reviewCount()).toBe(0);
    });

    it('refuses no cookie, a learner cookie, an unaccepted notice and a foreign origin, with no row', async () => {
      const item = await seededItem('covered');
      const learner = await person('learner', westId);
      const noNotice = await person('educator', westId, false);
      const edu = await person('educator', westId);
      const body = { feedbackItemId: item, decision: 'confirm' };
      expect((await postReview(body)).status).toBe(401);
      expect((await postReview(body, learner.cookie)).status).toBe(401);
      expect((await postReview(body, noNotice.cookie)).status).toBe(403);
      expect((await postReview(body, edu.cookie, 'https://evil.example')).status).toBe(403);
      expect((await postReview(body, edu.cookie, null)).status).toBe(403);
      await expect(recordReview(sql, learner.session, { feedbackItemId: item, decision: 'confirm' })).rejects.toBeInstanceOf(ReviewAccessError);
      await expect(recordReview(sql, noNotice.session, { feedbackItemId: item, decision: 'confirm' })).rejects.toBeInstanceOf(ReviewAccessError);
      expect(await reviewCount()).toBe(0);
    });

    it('refuses invalid decisions with no row', async () => {
      const covered = await seededItem('covered');
      const edu = await person('educator', westId);
      for (const body of [
        { feedbackItemId: covered, decision: 'override', overrideVerdict: 'missed' },
        { feedbackItemId: covered, decision: 'override', overrideVerdict: 'missed', note: '   ' },
        { feedbackItemId: covered, decision: 'override', overrideVerdict: 'covered', note: 'same as original' },
        { feedbackItemId: covered, decision: 'override', overrideVerdict: 'blocked_by_unrecognized_cue', note: 'n' },
        { feedbackItemId: covered, decision: 'confirm', overrideVerdict: 'missed' },
        { feedbackItemId: covered, decision: 'confirm', educatorId: randomUUID() },
        { feedbackItemId: covered, decision: 'approve' },
        { feedbackItemId: 'not-a-uuid', decision: 'confirm' },
        { feedbackItemId: covered, decision: 'confirm', note: 'x'.repeat(1001) },
        {},
      ]) {
        expect((await postReview(body, edu.cookie)).status, JSON.stringify(body).slice(0, 120)).toBe(400);
      }
      await expect(
        recordReview(sql, edu.session, { feedbackItemId: covered, decision: 'override', overrideVerdict: 'missed', note: ' ' }),
      ).rejects.toBeInstanceOf(ReviewInvalid);
      expect(await reviewCount()).toBe(0);
    });
  });

  describe('confirm and override (F069)', () => {
    it('records a confirm and an override with its note, and the reply carries no evidence', async () => {
      const covered = await seededItem('covered');
      const missed = await seededItem('missed');
      const edu = await person('educator', westId);
      const c = await postReview({ feedbackItemId: covered, decision: 'confirm' }, edu.cookie);
      expect(c.status).toBe(200);
      const cBody = (await c.json()) as RecordedReview;
      expect(cBody).toMatchObject({ decision: 'confirm', overrideVerdict: null, note: null, created: true });
      expect(Object.keys(cBody).sort()).toEqual(['created', 'createdAt', 'decision', 'note', 'overrideVerdict', 'reviewId']);
      const o = (await (await postReview({ feedbackItemId: missed, decision: 'override', overrideVerdict: 'partial', note: '  Said it in other words.  ' }, edu.cookie)).json()) as RecordedReview;
      expect(o).toMatchObject({ decision: 'override', overrideVerdict: 'partial', note: 'Said it in other words.', created: true });

      const rows = await sql<{ feedback_item_id: string; educator_id: string; override_verdict: string | null; note: string | null }[]>`
        select feedback_item_id, educator_id, override_verdict, note from educator_reviews order by created_at`;
      expect(rows.map((r) => ({ ...r }))).toEqual([
        { feedback_item_id: covered, educator_id: edu.id, override_verdict: null, note: null },
        { feedback_item_id: missed, educator_id: edu.id, override_verdict: 'partial', note: 'Said it in other words.' },
      ]);
      const q = await readReviewQueue(sql, edu.session);
      expect(q.reviewed).toBe(2);
      expect(q.items.find((i) => i.itemId === missed)).toMatchObject({ verdict: 'missed', myReview: { decision: 'override', overrideVerdict: 'partial' } });
    });

    it('a retry or double-click of the same decision keeps one row; a changed decision adds one and becomes current', async () => {
      const item = await seededItem('missed');
      const edu = await person('educator', westId);
      const body = { feedbackItemId: item, decision: 'override', overrideVerdict: 'covered', note: 'Heard it at the bedside.' } as const;
      const first = (await (await postReview(body, edu.cookie)).json()) as RecordedReview;
      const retry = (await (await postReview(body, edu.cookie)).json()) as RecordedReview;
      expect(first.created).toBe(true);
      expect(retry).toEqual({ ...first, created: false });
      expect(await reviewCount()).toBe(1);

      // Eight identical requests in flight on separate connections.
      const burst = await Promise.all(Array.from({ length: 8 }, () => recordReview(sql, edu.session, { ...body, note: 'Second thought.' })));
      expect(burst.filter((r) => r.created)).toHaveLength(1);
      expect(new Set(burst.map((r) => r.reviewId)).size).toBe(1);
      expect(await reviewCount()).toBe(2);

      const changed = await recordReview(sql, edu.session, { feedbackItemId: item, decision: 'confirm' });
      expect(changed.created).toBe(true);
      expect(await reviewCount()).toBe(3);
      const mine = (await readReviewQueue(sql, edu.session)).items.find((i) => i.itemId === item)!.myReview!;
      expect(mine).toMatchObject({ reviewId: changed.reviewId, decision: 'confirm', overrideVerdict: null });
    });
  });

  describe('isolation between educators (D11, C04)', () => {
    it("each educator sees only their own decision on the same seeded item, and both can decide differently", async () => {
      const item = await seededItem('partial');
      const a = await person('educator', westId);
      const b = await person('educator', westId);
      const find = async (who: Who) => (await readReviewQueue(sql, who.session)).items.find((i) => i.itemId === item)!;
      const original = await find(b);

      expect((await postReview({ feedbackItemId: item, decision: 'confirm', note: 'A agrees.' }, a.cookie)).status).toBe(200);
      expect(await find(b)).toEqual(original);
      expect(original.myReview).toBeNull();
      expect(JSON.stringify(await readReviewQueue(sql, b.session))).not.toContain('A agrees.');
      expect((await readReviewQueue(sql, b.session)).reviewed).toBe(0);

      expect((await postReview({ feedbackItemId: item, decision: 'override', overrideVerdict: 'missed', note: 'B disagrees.' }, b.cookie)).status).toBe(200);
      expect((await find(a)).myReview).toMatchObject({ decision: 'confirm', note: 'A agrees.' });
      expect((await find(b)).myReview).toMatchObject({ decision: 'override', overrideVerdict: 'missed', note: 'B disagrees.' });
      expect((await find(a)).verdict).toBe('partial');
      expect((await find(b)).verdict).toBe('partial');
      expect(await reviewCount()).toBe(2);
      const viaRoute = (await (await getQueue(`?unitId=${westId}`, b.cookie)).text());
      expect(viaRoute).not.toContain('A agrees.');
    });
  });

  describe('what a review leaves alone', () => {
    it('keeps the original feedback, the learner-visible result and the warning data', async () => {
      const edu = await person('educator', westId);
      const seeded = await sql<{ id: string; learner_id: string }[]>`select id, learner_id from attempts where is_synthetic_seed and learner_id in (select id from profiles where unit_id = ${westId}) order by id`;
      const learnerSession = (learnerId: string): Session => ({ profileId: learnerId, role: 'learner', unitId: westId, isGuest: false, noticeAccepted: true, expiresAt: null });
      // A seeded attempt has no learner results page (lib/results.ts reads is_synthetic_seed = false only),
      // so no reviewable item is ever shown to a learner. The guest's own result is compared as well.
      const results = async () => ({
        seeded: await Promise.all(seeded.map((s) => readResults(sql, learnerSession(s.learner_id), s.id))),
        guest: await Promise.allSettled([readResults(sql, guestLearnerSession, guestAttempt)]),
      });
      const before = { stored: await stored(), results: await results(), warnings: await readUnitWarnings(sql, edu.session) };
      expect(seeded).toHaveLength(12);
      expect(before.results.seeded.every((r) => r.status === 'not_found')).toBe(true);
      expect(before.warnings.status).toBe('ok');

      const q = await readReviewQueue(sql, edu.session);
      for (const i of q.items.slice(0, 40)) {
        if (i.verdict === 'covered') await recordReview(sql, edu.session, { feedbackItemId: i.itemId, decision: 'override', overrideVerdict: 'missed', note: 'Not heard.' });
        else await recordReview(sql, edu.session, { feedbackItemId: i.itemId, decision: 'confirm' });
      }
      const critical = q.items.filter((i) => i.critical && i.verdict === 'missed');
      for (const i of critical) await recordReview(sql, edu.session, { feedbackItemId: i.itemId, decision: 'override', overrideVerdict: 'covered', note: 'Covered.' });
      expect(await reviewCount()).toBeGreaterThan(40);

      expect(await stored()).toEqual(before.stored);
      expect(await results()).toEqual(before.results);
      expect(await readUnitWarnings(sql, edu.session)).toEqual(before.warnings);
    });
  });

  describe('guest cleanup', () => {
    it("removes an expired guest educator's reviews of seeded items and keeps the items", async () => {
      const item = await seededItem('covered');
      const gone = await person('educator', westId);
      const stays = await person('educator', westId);
      await recordReview(sql, gone.session, { feedbackItemId: item, decision: 'confirm' });
      await recordReview(sql, stays.session, { feedbackItemId: item, decision: 'confirm' });
      const itemsBefore = (await sql<{ n: number }[]>`select count(*)::int as n from feedback_items`)[0]!.n;
      await sql`update guest_profiles set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours' where profile_id = ${gone.id}`;
      expect(await cleanupGuests(sql)).toBe(1);
      expect((await sql`select 1 from educator_reviews where educator_id = ${gone.id}`).length).toBe(0);
      expect((await sql`select 1 from profiles where id = ${gone.id}`).length).toBe(0);
      expect((await sql`select 1 from educator_reviews where educator_id = ${stays.id}`).length).toBe(1);
      expect((await sql<{ n: number }[]>`select count(*)::int as n from feedback_items`)[0]!.n).toBe(itemsBefore);
    });
  });
});
