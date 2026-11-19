// Ticket A5 (REQ-FUNC-018, 020, 021, 037). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in a throwaway schema: migrate, seed, then start and submit.
//
// The routes are exercised through the real wrapper (createApi) with the real options, handlers,
// loadSession and signed cookies, and with `params` passed the way Next passes them. The only
// thing replaced is the database handle, which points at the throwaway schema. The two route files
// themselves are one line each and are checked in tests/unit/attempts.test.ts and in the browser.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi, noticeAcceptHandler, noticeAcceptOptions, NOTICE_REQUIRED } from '@/lib/api';
import {
  AttemptAccessError,
  MAX_NEW_HANDOFF_ATTEMPTS_PER_HOUR,
  readOpenAttempt,
  startAttempt,
  startAttemptHandler,
  startAttemptOptions,
  submitAttempt,
  submitAttemptHandler,
  submitAttemptOptions,
  SUBMIT_CONFLICT,
} from '@/lib/attempts';
import { loadSession, NOTICE_VERSION, signSession, type Session } from '@/lib/auth';
import { canonicalJson, buildWarningInputs } from '@/lib/warning/load';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed, UNIT_NORTH, UNIT_WEST } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/attempts.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const SCHEMA = `a5_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const SECRET = 'a5-test-secret-0123456789abcdef0123456789abcdef';
const ORIGIN = 'https://app.example';
const GRIN = String.fromCodePoint(0x1f600);

type Row = {
  x: string;
  status: string;
  scoring_status: string;
  transcript: string | null;
  submitted_at: Date | null;
  stt_source: string | null;
};

describe.skipIf(!url)('A5 attempts: start, submit, lock', () => {
  let admin: Sql;
  let one: Sql;
  let sql: Sql;
  let westId = '';
  let northId = '';
  let bed12Id = '';
  let patientId = '';
  let before = { feedback: 0, audit: 0, usage: 0, reservations: 0, seeded: 0 };
  let warningInputsBefore = '';
  let start: (req: Request) => Promise<Response>;
  let submit: (req: Request, arg?: { params: Promise<Record<string, string>> }) => Promise<Response>;

  type Learner = { id: string; cookie: string; session: Session };
  /** A fresh learner on 4-West with the current notice accepted, as a guest unless told otherwise. */
  async function learner(o: { guest?: boolean; accepted?: boolean; unitId?: string } = {}): Promise<Learner> {
    const id = randomUUID();
    const accepted = o.accepted ?? true;
    await sql`
      insert into profiles (id, display_name, role, unit_id, notice_accepted_at, notice_version)
      values (${id}, ${`A5 test learner ${id.slice(0, 8)}`}, 'learner', ${o.unitId ?? westId},
              ${accepted ? new Date() : null}, ${accepted ? NOTICE_VERSION : null})`;
    if (o.guest ?? true) {
      await sql`insert into guest_profiles (profile_id, expires_at, addr_hash) values (${id}, now() + interval '1 hour', 'a5-test')`;
    }
    const token = signSession({ profileId: id, role: 'learner', expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
    const session = (await loadSession(sql, token, 'learner', SECRET))!;
    return { id, cookie: `sr_learner=${token}`, session };
  }

  function post(pathname: string, body: unknown, o: { cookie?: string; origin?: string | null } = {}): Request {
    const h = new Headers({ host: 'app.example' });
    if (o.cookie) h.set('cookie', o.cookie);
    if (o.origin !== null) h.set('origin', o.origin ?? ORIGIN);
    return new Request(`${ORIGIN}${pathname}`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  }
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const startAs = (l: Learner, scenarioId = bed12Id) => start(post('/api/attempts', { scenarioId }, { cookie: l.cookie }));
  const submitAs = (l: Learner, attemptId: string, transcript: string, extra: Record<string, unknown> = {}) =>
    submit(post(`/api/attempts/${attemptId}/submit`, { transcript, inputMode: 'typed', ...extra }, { cookie: l.cookie }), params(attemptId));
  const json = async <T>(res: Response) => (await res.json()) as T;
  const newAttempt = async (l: Learner, scenarioId = bed12Id) => (await json<{ attemptId: string }>(await startAs(l, scenarioId))).attemptId;

  const withoutVersion = ({ x: _x, ...rest }: Row) => rest;
  const row = async (id: string) =>
    (await sql<Row[]>`select xmin::text as x, status, scoring_status, transcript, submitted_at, stt_source from attempts where id = ${id}`)[0]!;
  const attemptsOf = async (learnerId: string) =>
    sql<{ id: string; status: string }[]>`select id, status from attempts where learner_id = ${learnerId} order by created_at, id`;
  const n = async (table: string) => Number((await sql.unsafe<{ n: string }[]>(`select count(*)::text as n from ${table}`))[0]!.n);
  const scenario = async (o: { type?: string; status?: string; unitId?: string }) =>
    (await sql<{ id: string }[]>`
      insert into scenarios (type, title, patient_id, unit_id, version, status)
      values (${o.type ?? 'handoff'}, ${`A5 ${randomUUID()}`}, ${patientId}, ${o.unitId ?? westId}, '9.9', ${o.status ?? 'approved'}::content_status)
      returning id`)[0]!.id;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    one = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(one);
    await seed(one, { asOf: AS_OF });
    // Several connections, so concurrent requests really overlap. Six, not ten: the 70-way race in
    // tests/db/guest-access.test.ts runs in parallel and needs 72 free connections of the server's 100.
    sql = postgres(url!, { max: 6, idle_timeout: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
    northId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_NORTH}`)[0]!.id;
    const s = (await sql<{ id: string; patient_id: string }[]>`select id, patient_id from scenarios where unit_id = ${westId} and status = 'approved'`)[0]!;
    bed12Id = s.id;
    patientId = s.patient_id;
    before = {
      feedback: await n('feedback'),
      audit: await n('audit_log'),
      usage: await n('model_usage'),
      reservations: await n('action_reservations'),
      seeded: await n('attempts'),
    };
    warningInputsBefore = canonicalJson((await buildWarningInputs(sql, westId, AS_OF)).inputs);
    const withApi = createApi({ sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} });
    start = withApi(startAttemptOptions, startAttemptHandler);
    submit = withApi(submitAttemptOptions, submitAttemptHandler);
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await one?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  describe('start (F018, F037)', () => {
    it('creates one open hand-off attempt and returns only its id and kind', async () => {
      const l = await learner();
      const res = await startAs(l);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = await json<Record<string, unknown>>(res);
      const [a] = await sql<Record<string, unknown>[]>`select * from attempts where learner_id = ${l.id}`;
      expect(body).toEqual({ attemptId: a!.id, kind: 'handoff' });
      expect(a).toMatchObject({
        learner_id: l.id,
        scenario_id: bed12Id,
        kind: 'handoff',
        status: 'in_progress',
        scoring_status: 'not_started',
        scenario_version: '1.0',
        transcript: null,
        submitted_at: null,
        stt_source: null,
        is_synthetic_seed: false,
        parent_attempt_id: null,
        scenario_hash: null,
        key_hash: null,
        config_hash: null,
      });
    });

    it('a second click returns the same attempt and does not touch the row', async () => {
      const l = await learner();
      const first = await newAttempt(l);
      const x = (await row(first)).x;
      for (let i = 0; i < 3; i += 1) expect(await newAttempt(l)).toBe(first);
      expect(await attemptsOf(l.id)).toHaveLength(1);
      expect((await row(first)).x).toBe(x);
    });

    it('20 concurrent starts create exactly one attempt', async () => {
      const l = await learner();
      const replies = await Promise.all(Array.from({ length: 20 }, () => startAs(l)));
      expect(replies.map((r) => r.status)).toEqual(Array(20).fill(200));
      const ids = new Set(await Promise.all(replies.map(async (r) => (await json<{ attemptId: string }>(r)).attemptId)));
      expect(ids.size).toBe(1);
      expect(await attemptsOf(l.id)).toHaveLength(1);
    });

    it('each learner gets their own attempt', async () => {
      const a = await learner();
      const b = await learner();
      const [ia, ib] = [await newAttempt(a), await newAttempt(b)];
      expect(ia).not.toBe(ib);
      expect((await attemptsOf(a.id)).map((r) => r.id)).toEqual([ia]);
      expect((await attemptsOf(b.id)).map((r) => r.id)).toEqual([ib]);
      expect(await readOpenAttempt(sql, a.session, bed12Id)).toBe(ia);
      expect(await readOpenAttempt(sql, b.session, bed12Id)).toBe(ib);
    });

    it('after a submission, start creates a new attempt and never reopens the submitted one', async () => {
      const l = await learner();
      const first = await newAttempt(l);
      expect((await submitAs(l, first, 'first hand-off')).status).toBe(200);
      expect(await readOpenAttempt(sql, l.session, bed12Id)).toBeNull();
      const second = await newAttempt(l);
      expect(second).not.toBe(first);
      expect(await attemptsOf(l.id)).toEqual([
        { id: first, status: 'submitted' },
        { id: second, status: 'in_progress' },
      ]);
      expect((await row(first)).transcript).toBe('first hand-off');
    });

    it('answers not found, and creates nothing, for a scenario the learner may not practice', async () => {
      const l = await learner();
      const refused = [
        await scenario({ status: 'draft' }),
        await scenario({ status: 'retired' }),
        await scenario({ unitId: northId }),
        await scenario({ type: 'escalation' }),
        randomUUID(),
      ];
      const bodies = [];
      for (const id of refused) {
        const res = await startAs(l, id);
        expect(res.status).toBe(404);
        bodies.push(await res.text());
      }
      expect(new Set(bodies).size).toBe(1);
      expect(await attemptsOf(l.id)).toHaveLength(0);
    });

    it('never returns a seeded attempt or an attempt of another kind as the open one', async () => {
      const l = await learner();
      const [seeded] = await sql<{ id: string }[]>`
        insert into attempts (learner_id, scenario_id, kind, is_synthetic_seed) values (${l.id}, ${bed12Id}, 'handoff', true) returning id`;
      const [call] = await sql<{ id: string }[]>`
        insert into attempts (learner_id, scenario_id, kind) values (${l.id}, ${bed12Id}, 'escalation') returning id`;
      expect(await readOpenAttempt(sql, l.session, bed12Id)).toBeNull();
      const fresh = await newAttempt(l);
      expect([seeded!.id, call!.id]).not.toContain(fresh);
      expect(await readOpenAttempt(sql, l.session, bed12Id)).toBe(fresh);
    });

    it('the open-attempt read follows the same scenario rules', async () => {
      const l = await learner();
      const draft = await scenario({ status: 'approved' });
      const id = await newAttempt(l, draft);
      expect(await readOpenAttempt(sql, l.session, draft)).toBe(id);
      await sql`update scenarios set status = 'retired' where id = ${draft}`;
      expect(await readOpenAttempt(sql, l.session, draft)).toBeNull();
      expect(await readOpenAttempt(sql, l.session, 'not-a-uuid')).toBeNull();
    });
  });

  // C23 (Sim, Nov 18, 2026). A second approved hand-off scenario on the same unit lets a refusal be
  // shown while an attempt is still open, and lets concurrent starts miss the per-scenario lock.
  describe('guest attempt limit (C23): five new hand-off attempts per rolling hour', () => {
    const RATE_LIMITED = "You've reached the practice limit for this hour. Try again later.";
    /** Starts and submits `count` attempts on Bed 12. */
    async function use(l: Learner, count: number): Promise<string[]> {
      const ids: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const id = await newAttempt(l);
        expect((await submitAs(l, id, `hand-off ${i + 1}`)).status).toBe(200);
        ids.push(id);
      }
      return ids;
    }

    it('the limit is five', () => {
      expect(MAX_NEW_HANDOFF_ATTEMPTS_PER_HOUR).toBe(5);
    });

    it('with attempt five open: reuse on its scenario, 429 on another scenario, and attempt five still submits', async () => {
      const l = await learner();
      const other = await scenario({});
      await use(l, 4);
      const fifth = await newAttempt(l);
      expect(await attemptsOf(l.id)).toHaveLength(5);

      // Reuse comes before the limit: the open attempt is returned and nothing is created.
      const again = await startAs(l);
      expect(again.status).toBe(200);
      expect((await json<{ attemptId: string }>(again)).attemptId).toBe(fifth);

      const refused = await startAs(l, other);
      expect(refused.status).toBe(429);
      expect(await json<unknown>(refused)).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED } });
      expect(await attemptsOf(l.id)).toHaveLength(5);
      expect(await startAttempt(sql, l.session, other)).toEqual({ status: 'rate_limited' });

      expect((await submitAs(l, fifth, 'the fifth hand-off')).status).toBe(200);
      expect((await row(fifth)).status).toBe('submitted');

      // All five are used and none is open: a sixth is refused on either scenario.
      expect((await startAs(l)).status).toBe(429);
      expect((await startAs(l, other)).status).toBe(429);
      expect(await attemptsOf(l.id)).toHaveLength(5);
    });

    it('concurrent starts on two scenarios with four used create exactly one attempt', async () => {
      const l = await learner();
      const other = await scenario({});
      await use(l, 4);
      const targets = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? bed12Id : other));
      const replies = await Promise.all(targets.map((s) => startAs(l, s)));
      const rows = await sql<{ id: string; scenario_id: string }[]>`
        select id, scenario_id from attempts where learner_id = ${l.id} and status = 'in_progress'`;
      expect(rows).toHaveLength(1);
      expect(await attemptsOf(l.id)).toHaveLength(5);
      // The scenario that won answers every one of its starts with the one new attempt; the other is refused.
      for (let i = 0; i < targets.length; i += 1) {
        if (targets[i] === rows[0]!.scenario_id) {
          expect(replies[i]!.status).toBe(200);
          expect((await json<{ attemptId: string }>(replies[i]!)).attemptId).toBe(rows[0]!.id);
        } else {
          expect(replies[i]!.status).toBe(429);
        }
      }
    });

    it('starts on two scenarios queue on one per-learner lock, so only one passes the count', async () => {
      const l = await learner();
      const other = await scenario({});
      await use(l, 4);
      // Hold the learner's start lock from another connection, so both requests are certainly in flight together.
      const key = `attempt-start:${l.id}`;
      await one`select pg_advisory_lock(hashtextextended(${key}, 0))`;
      let replies: Response[] = [];
      try {
        const pending = Promise.all([startAs(l), startAs(l, other)]);
        let waiting = 0;
        for (let i = 0; i < 100 && waiting < 2; i += 1) {
          await new Promise((r) => setTimeout(r, 50));
          waiting = (
            await one<{ n: number }[]>`
              select count(*)::int as n
                from pg_locks h
                join pg_locks w on w.locktype = 'advisory' and w.classid = h.classid and w.objid = h.objid and w.objsubid = h.objsubid
               where h.locktype = 'advisory' and h.pid = pg_backend_pid() and h.granted and not w.granted`
          )[0]!.n;
        }
        // Both starts wait for the same lock; neither has counted or inserted yet.
        expect(waiting).toBe(2);
        expect(await attemptsOf(l.id)).toHaveLength(4);
        await one`select pg_advisory_unlock(hashtextextended(${key}, 0))`;
        replies = await pending;
      } finally {
        await one`select pg_advisory_unlock_all()`;
      }
      expect(replies.map((r) => r.status).sort()).toEqual([200, 429]);
      expect(await attemptsOf(l.id)).toHaveLength(5);
    });

    it('concurrent starts on two scenarios with five used create nothing', async () => {
      const l = await learner();
      const other = await scenario({});
      await use(l, 5);
      const replies = await Promise.all(Array.from({ length: 12 }, (_, i) => startAs(l, i % 2 === 0 ? bed12Id : other)));
      expect(replies.map((r) => r.status)).toEqual(Array(12).fill(429));
      expect(await attemptsOf(l.id)).toHaveLength(5);
    });

    it('a maximum-length hand-off of CR LF line breaks and one character submits through the size-capped route', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const text = `x${'\r\n'.repeat(3999)}`;
      expect((await submitAs(l, id, text)).status).toBe(200);
      expect((await row(id)).transcript).toBe(text);
      // Only line breaks: inside the byte cap, refused by the blank-transcript rule, nothing stored.
      const blank = await newAttempt(l);
      expect((await submitAs(l, blank, '\r\n'.repeat(4000))).status).toBe(400);
      expect((await row(blank)).status).toBe('in_progress');
    });

    // D10: the notice moved from typed-1 to typed-2, to typed-3 when hosted scoring was enabled, then to typed-4 for the huddle (Nov 18, 2026).
    it('a profile that accepted an older notice must accept typed-4 before it reaches its existing attempt again', async () => {
      expect(NOTICE_VERSION).toBe('typed-4');
      const l = await learner();
      const id = await newAttempt(l);
      await sql`update profiles set notice_version = 'typed-2' where id = ${l.id}`;

      const stale = (await loadSession(sql, l.cookie.replace('sr_learner=', ''), 'learner', SECRET))!;
      expect(stale.noticeAccepted).toBe(false);
      for (const res of [await submitAs(l, id, 'not yet'), await startAs(l)]) {
        expect(res.status).toBe(403);
        expect((await json<{ error: { message: string } }>(res)).error.message).toBe(NOTICE_REQUIRED);
      }
      await expect(readOpenAttempt(sql, stale, bed12Id)).rejects.toBeInstanceOf(AttemptAccessError);
      expect(await row(id)).toMatchObject({ status: 'in_progress', transcript: null });

      const accept = createApi({ sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} })(
        noticeAcceptOptions,
        noticeAcceptHandler,
      );
      const accepted = await accept(post('/api/notice/accept', { as: 'learner' }, { cookie: l.cookie }));
      expect(accepted.status).toBe(200);
      expect((await json<{ version: string }>(accepted)).version).toBe('typed-4');

      const fresh = (await loadSession(sql, l.cookie.replace('sr_learner=', ''), 'learner', SECRET))!;
      expect(fresh.noticeAccepted).toBe(true);
      // The same attempt, not a new one, and it can now be submitted.
      expect(await readOpenAttempt(sql, fresh, bed12Id)).toBe(id);
      expect(await newAttempt(l)).toBe(id);
      expect((await submitAs(l, id, 'after accepting the revised notice')).status).toBe(200);
      expect((await row(id)).transcript).toBe('after accepting the revised notice');
    });

    it('a learner who is not a guest is not limited', async () => {
      const l = await learner({ guest: false });
      expect(l.session.isGuest).toBe(false);
      await use(l, 5);
      expect((await startAs(l)).status).toBe(200);
      expect(await attemptsOf(l.id)).toHaveLength(6);
    });

    it('counts only the last hour, only this profile, and no seeded or other-kind attempt', async () => {
      const l = await learner();
      const [first] = await use(l, 5);
      expect((await startAs(l)).status).toBe(429);

      // Not counted: another guest's attempts, a seeded attempt, an escalation attempt.
      const someoneElse = await learner();
      await use(someoneElse, 5);
      await sql`insert into attempts (learner_id, scenario_id, kind, is_synthetic_seed) values (${l.id}, ${bed12Id}, 'handoff', true)`;
      await sql`insert into attempts (learner_id, scenario_id, kind) values (${l.id}, ${bed12Id}, 'escalation')`;

      // One attempt leaves the window: exactly one new start is admitted.
      await sql`update attempts set created_at = now() - interval '61 minutes' where id = ${first!}`;
      const res = await startAs(l);
      expect(res.status).toBe(200);
      const sixth = (await json<{ attemptId: string }>(res)).attemptId;
      expect((await submitAs(l, sixth, 'after the window moved')).status).toBe(200);
      expect((await startAs(l)).status).toBe(429);
    });
  });

  describe('submit and lock (F021)', () => {
    // B4 (Nov 17): after the save, submit scores. In this schema the kill switch is on, so the run is
    // claimed, restored to not_started and the reply carries the 'paused' notice (tests/db/scoring.test.ts).
    it('stores the text exactly as typed, locks the attempt, and returns the paused B4 reply', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const text = `  Bed 12, 72-year-old man.\r\nBP 84/50 ${GRIN}\n\nK 3.1  `;
      const res = await submitAs(l, id, text);
      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'paused' });
      const a = await row(id);
      expect(a).toMatchObject({ status: 'submitted', scoring_status: 'not_started', transcript: text, stt_source: 'typed' });
      expect(a.submitted_at).toBeInstanceOf(Date);
    });

    // B4: a same-text repeat may claim and restore scoring (row version changes); the submission itself never changes.
    it('the same text again returns the first submission and never rewrites it', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      await submitAs(l, id, 'same text');
      const first = await row(id);
      const again = await submitAs(l, id, 'same text');
      expect(again.status).toBe(200);
      expect(await json(again)).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'paused' });
      expect(withoutVersion(await row(id))).toEqual(withoutVersion(first));
    });

    it('different text after submission is a conflict and the original stays (blocked edit)', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      await submitAs(l, id, 'original');
      const first = await row(id);
      for (const edit of ['original ', 'Original', 'something else', '']) {
        const res = await submitAs(l, id, edit);
        expect(res.status, JSON.stringify(edit)).toBe(409);
        expect((await json<{ error: { message: string } }>(res)).error.message).toBe(SUBMIT_CONFLICT);
      }
      expect(await row(id)).toEqual(first);
    });

    it('a submission whose reply was lost is confirmed by sending the same text again', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      // The server commits; the caller never sees this result.
      const lost = await submitAttempt(sql, l.session, id, 'sent once');
      expect(lost).toMatchObject({ status: 'ok', repeated: false });
      const first = await row(id);
      const retry = await submitAs(l, id, 'sent once');
      expect(retry.status).toBe(200);
      const second = await submitAttempt(sql, l.session, id, 'sent once');
      expect(second).toMatchObject({ status: 'ok', repeated: true, submittedAt: first.submitted_at });
      expect(withoutVersion(await row(id))).toEqual(withoutVersion(first));
    });

    it('10 concurrent submissions with different texts leave exactly one winner', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const texts = Array.from({ length: 10 }, (_, i) => `version ${i}`);
      const replies = await Promise.all(texts.map((t) => submitAs(l, id, t)));
      const statuses = replies.map((r) => r.status);
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(9);
      expect((await row(id)).transcript).toBe(texts[statuses.indexOf(200)]);
    });

    it('10 concurrent submissions of the same text all succeed and write once', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const replies = await Promise.all(Array.from({ length: 10 }, () => submitAttempt(sql, l.session, id, 'identical')));
      expect(replies.filter((r) => r.status === 'ok' && !r.repeated)).toHaveLength(1);
      expect(replies.filter((r) => r.status === 'ok' && r.repeated)).toHaveLength(9);
      const at = (await row(id)).submitted_at!.getTime();
      for (const r of replies) expect(r.status === 'ok' && r.submittedAt.getTime()).toBe(at);
    });

    it('accepts exactly 4,000 characters and refuses 4,001 without truncating', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const over = await submitAs(l, id, 'a'.repeat(4001));
      expect(over.status).toBe(400);
      expect((await json<{ error: { message: string } }>(over)).error.message).toBe('Your hand-off is 4,001 characters. The limit is 4,000.');
      expect(await row(id)).toMatchObject({ status: 'in_progress', transcript: null, submitted_at: null });
      // Emoji and line breaks count as one each, so this is exactly 4,000.
      const exact = `${GRIN.repeat(1000)}${'\r\n'.repeat(1000)}${'a'.repeat(2000)}`;
      expect((await submitAs(l, id, exact)).status).toBe(200);
      expect((await row(id)).transcript).toBe(exact);
    });

    it('refuses empty, whitespace-only and unstorable text and leaves the attempt open', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const x = (await row(id)).x;
      const cases: [string, string][] = [
        ['', 'Type your hand-off before submitting.'],
        [' \n\t ', 'Type your hand-off before submitting.'],
        [`a${String.fromCharCode(0)}b`, 'Your hand-off contains characters that cannot be saved.'],
      ];
      for (const [text, message] of cases) {
        const res = await submitAs(l, id, text);
        expect(res.status).toBe(400);
        expect((await json<{ error: { message: string } }>(res)).error.message).toBe(message);
      }
      expect(await row(id)).toMatchObject({ x, status: 'in_progress', transcript: null });
    });

    it('refuses voice modes and unknown fields', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      for (const body of [
        { transcript: 'x', inputMode: 'voice' },
        { transcript: 'x', inputMode: 'mixed' },
        { transcript: 'x', inputMode: 'typed', audio: 'AAAA' },
        { transcript: 'x' },
      ]) {
        const res = await submit(post(`/api/attempts/${id}/submit`, body, { cookie: l.cookie }), params(id));
        expect(res.status, JSON.stringify(body)).toBe(400);
      }
      expect(await row(id)).toMatchObject({ status: 'in_progress', transcript: null });
    });
  });

  describe('the attempt id comes from the URL', () => {
    it('a body id cannot redirect the submission to another attempt', async () => {
      const a = await learner();
      const b = await learner();
      const [mine, theirs] = [await newAttempt(a), await newAttempt(b)];
      // URL: mine. Body: theirs. Mine is submitted, theirs is untouched.
      const res = await submitAs(a, mine, 'for my attempt', { id: theirs });
      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({ attemptId: mine, status: 'submitted', scoringStatus: 'not_started', scoringNotice: 'paused' });
      expect((await row(mine)).transcript).toBe('for my attempt');
      expect(await row(theirs)).toMatchObject({ status: 'in_progress', transcript: null });
    });

    it("a body id naming my own attempt does not unlock someone else's URL", async () => {
      const a = await learner();
      const b = await learner();
      const [mine, theirs] = [await newAttempt(a), await newAttempt(b)];
      const res = await submitAs(a, theirs, 'x', { id: mine });
      expect(res.status).toBe(404);
      expect(await row(mine)).toMatchObject({ status: 'in_progress', transcript: null });
      expect(await row(theirs)).toMatchObject({ status: 'in_progress', transcript: null });
    });

    it('a matching body id changes nothing; a malformed or missing URL id is invalid', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const body = { transcript: 'x', inputMode: 'typed' };
      expect((await submit(post('/api/attempts/nope/submit', body, { cookie: l.cookie }), params('nope'))).status).toBe(400);
      expect((await submit(post('/api/attempts//submit', body, { cookie: l.cookie }))).status).toBe(400);
      expect(await row(id)).toMatchObject({ status: 'in_progress', transcript: null });
      expect((await submitAs(l, id, 'x', { id })).status).toBe(200);
    });
  });

  describe('who may submit', () => {
    it('refuses every caller but the owner with a current session and notice, and changes nothing', async () => {
      const owner = await learner();
      const id = await newAttempt(owner);
      const x = (await row(id)).x;
      const body = { transcript: 'x', inputMode: 'typed' };
      const path = `/api/attempts/${id}/submit`;

      const other = await learner();
      const educatorId = (await sql<{ id: string }[]>`select id from profiles where role = 'educator' and unit_id = ${westId} limit 1`)[0]!.id;
      const educatorCookie = `sr_educator=${signSession({ profileId: educatorId, role: 'educator', expiresAt: new Date(Date.now() + 3_600_000) }, SECRET)}`;
      const forged = `sr_learner=${signSession({ profileId: owner.id, role: 'learner', expiresAt: new Date(Date.now() + 3_600_000) }, 'another-secret-0123456789abcdef0123456789')}`;

      expect((await submit(post(path, body), params(id))).status).toBe(401);
      expect((await submit(post(path, body, { cookie: forged }), params(id))).status).toBe(401);
      expect((await submit(post(path, body, { cookie: educatorCookie }), params(id))).status).toBe(401);
      expect((await submit(post(path, body, { cookie: other.cookie }), params(id))).status).toBe(404);
      expect((await submit(post(path, body, { cookie: owner.cookie, origin: null }), params(id))).status).toBe(403);
      expect((await submit(post(path, body, { cookie: owner.cookie, origin: 'https://evil.example' }), params(id))).status).toBe(403);
      expect(await row(id)).toMatchObject({ x, status: 'in_progress', transcript: null });
    });

    it('refuses an expired guest and a learner whose notice is not current', async () => {
      const expired = await learner();
      const a = await newAttempt(expired);
      await sql`update guest_profiles set created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' where profile_id = ${expired.id}`;
      expect((await submitAs(expired, a, 'x')).status).toBe(401);
      expect((await startAs(expired)).status).toBe(401);
      expect(await row(a)).toMatchObject({ status: 'in_progress', transcript: null });

      const stale = await learner();
      const b = await newAttempt(stale);
      await sql`update profiles set notice_version = 'older' where id = ${stale.id}`;
      const res = await submitAs(stale, b, 'x');
      expect(res.status).toBe(403);
      expect((await json<{ error: { message: string } }>(res)).error.message).toBe(NOTICE_REQUIRED);
      expect((await startAs(stale)).status).toBe(403);
      expect(await row(b)).toMatchObject({ status: 'in_progress', transcript: null });

      const never = await learner({ accepted: false });
      expect((await startAs(never)).status).toBe(403);
      expect(await attemptsOf(never.id)).toHaveLength(0);
    });

    it('refuses when the scenario stopped being available after the attempt started', async () => {
      const l = await learner();
      const s = await scenario({});
      const id = await newAttempt(l, s);
      await sql`update scenarios set status = 'retired' where id = ${s}`;
      expect((await submitAs(l, id, 'x')).status).toBe(404);
      expect(await row(id)).toMatchObject({ status: 'in_progress', transcript: null });
      // A learner moved to another unit loses access too.
      const moved = await learner();
      const mine = await newAttempt(moved);
      await sql`update profiles set unit_id = ${northId} where id = ${moved.id}`;
      expect((await submitAs(moved, mine, 'x')).status).toBe(404);
      expect(await row(mine)).toMatchObject({ status: 'in_progress', transcript: null });
    });

    it('a saved submission is still confirmed after the scenario is retired or the learner moves (review finding 2)', async () => {
      for (const change of ['retire', 'move'] as const) {
        const l = await learner();
        const s = await scenario({});
        const id = await newAttempt(l, s);
        // Committed; the reply is lost.
        await submitAttempt(sql, l.session, id, 'saved before the change');
        const was = await row(id);
        if (change === 'retire') await sql`update scenarios set status = 'retired' where id = ${s}`;
        else await sql`update profiles set unit_id = ${northId} where id = ${l.id}`;
        const retry = await submitAs(l, id, 'saved before the change');
        expect(retry.status, change).toBe(200);
        expect(await json(retry)).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started' });
        // Different text is still refused, as not found, and nothing is written either way.
        expect((await submitAs(l, id, 'other text')).status, change).toBe(404);
        expect(await row(id)).toEqual(was);
      }
    });

    describe('the approved exact-text retry exception (Sim, Nov 16)', () => {
      const SAVED = 'saved hand-off, reply lost';
      /** A submitted attempt whose scenario was then retired. */
      async function retiredAfterSubmit() {
        const l = await learner();
        const s = await scenario({});
        const id = await newAttempt(l, s);
        await submitAttempt(sql, l.session, id, SAVED);
        await sql`update scenarios set status = 'retired' where id = ${s}`;
        return { l, s, id, was: await row(id) };
      }
      const sideRows = async () => [await n('feedback'), await n('feedback_items'), await n('audit_log'), await n('model_usage'), await n('action_reservations')];

      it('confirms with the three minimal fields only, writes nothing and starts no scoring', async () => {
        const { l, id, was } = await retiredAfterSubmit();
        const side = await sideRows();
        const attempts = await n('attempts');
        const res = await submitAs(l, id, SAVED);
        expect(res.status).toBe(200);
        const body = await json<Record<string, unknown>>(res);
        expect(body).toEqual({ attemptId: id, status: 'submitted', scoringStatus: 'not_started' });
        expect(JSON.stringify(body)).not.toContain(SAVED);
        // Same row version, same scoring status, no new row anywhere.
        expect(await row(id)).toEqual(was);
        expect(was.scoring_status).toBe('not_started');
        expect(await sideRows()).toEqual(side);
        expect(await n('attempts')).toBe(attempts);
      });

      it('different text is refused and never overwrites the saved submission', async () => {
        const { l, id, was } = await retiredAfterSubmit();
        for (const text of ['changed', `${SAVED} `, SAVED.toUpperCase(), '']) {
          expect((await submitAs(l, id, text)).status, JSON.stringify(text)).toBe(404);
        }
        expect(await row(id)).toEqual(was);
      });

      it('a new submission and a new attempt still need current scenario access', async () => {
        const { l, s } = await retiredAfterSubmit();
        expect((await startAs(l, s)).status).toBe(404);
        expect(await readOpenAttempt(sql, l.session, s)).toBeNull();
        const open = await learner();
        const t = await scenario({});
        const id = await newAttempt(open, t);
        await sql`update scenarios set status = 'retired' where id = ${t}`;
        expect((await submitAs(open, id, SAVED)).status).toBe(404);
        expect(await row(id)).toMatchObject({ status: 'in_progress', transcript: null });
      });

      it("another learner, an educator, an expired guest and a stale notice are still refused", async () => {
        const { l, id, was } = await retiredAfterSubmit();
        const other = await learner();
        expect((await submitAs(other, id, SAVED)).status).toBe(404);
        expect((await submit(post(`/api/attempts/${id}/submit`, { transcript: SAVED, inputMode: 'typed' }), params(id))).status).toBe(401);
        await sql`update profiles set notice_version = 'older' where id = ${l.id}`;
        expect((await submitAs(l, id, SAVED)).status).toBe(403);
        await sql`update profiles set notice_version = ${NOTICE_VERSION} where id = ${l.id}`;
        expect((await submitAs(l, id, SAVED)).status).toBe(200);
        // Revoked or expired: the session is refused before anything else.
        await sql`update guest_profiles set created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' where profile_id = ${l.id}`;
        expect((await submitAs(l, id, SAVED)).status).toBe(401);
        expect(await row(id)).toEqual(was);
      });

      it('seeded attempts and other attempt types get no confirmation, even with their exact text', async () => {
        const l = await learner();
        const s = await scenario({});
        const insert = async (cols: Record<string, unknown>) =>
          (await sql<{ id: string }[]>`
            insert into attempts ${sql({ learner_id: l.id, scenario_id: s, status: 'submitted', transcript: SAVED, submitted_at: new Date(), ...cols })}
            returning id`)[0]!.id;
        const seeded = await insert({ kind: 'handoff', is_synthetic_seed: true });
        const call = await insert({ kind: 'escalation' });
        for (const retired of [false, true]) {
          if (retired) await sql`update scenarios set status = 'retired' where id = ${s}`;
          for (const id of [seeded, call]) {
            const was = await row(id);
            expect((await submitAs(l, id, SAVED)).status, `${id} retired=${retired}`).toBe(404);
            expect(await row(id)).toEqual(was);
          }
        }
      });

      it('holds for a scored attempt too: the reply reports the stored status and changes nothing', async () => {
        // What B4 must keep true: a retry through this exception never moves scoring_status.
        const { l, id } = await retiredAfterSubmit();
        for (const status of ['failed', 'running', 'succeeded']) {
          await sql`update attempts set scoring_status = ${status} where id = ${id}`;
          const was = await row(id);
          const res = await submitAs(l, id, SAVED);
          expect(res.status).toBe(200);
          expect(await json(res)).toEqual({ attemptId: id, status: 'submitted', scoringStatus: status });
          expect(await row(id)).toEqual(was);
        }
      });
    });

    it('refuses seeded attempts, other kinds and unsupported states, even for their owner', async () => {
      const l = await learner();
      const insert = async (cols: Record<string, unknown>) =>
        (await sql<{ id: string }[]>`insert into attempts ${sql({ learner_id: l.id, scenario_id: bed12Id, kind: 'handoff', ...cols })} returning id`)[0]!.id;
      const refused = [
        await insert({ is_synthetic_seed: true }),
        await insert({ is_synthetic_seed: true, status: 'submitted', transcript: 'seed text', submitted_at: new Date() }),
        await insert({ kind: 'escalation' }),
        await insert({ scoring_status: 'running' }),
        await insert({ scoring_status: 'failed' }),
        await insert({ status: 'submitted' }),
      ];
      for (const id of refused) {
        const was = await row(id);
        const text = was.transcript ?? 'x';
        expect((await submitAs(l, id, text)).status, id).toBe(404);
        expect(await row(id)).toEqual(was);
      }
    });

    it('a seeded learner cannot resubmit a seeded attempt', async () => {
      const [seeded] = await sql<{ id: string; learner_id: string; transcript: string }[]>`
        select id, learner_id, transcript from attempts where is_synthetic_seed order by id limit 1`;
      await sql`update profiles set notice_accepted_at = now(), notice_version = ${NOTICE_VERSION} where id = ${seeded!.learner_id}`;
      const token = signSession({ profileId: seeded!.learner_id, role: 'learner', expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
      const session = (await loadSession(sql, token, 'learner', SECRET))!;
      const was = await row(seeded!.id);
      expect(await submitAttempt(sql, session, seeded!.id, seeded!.transcript)).toEqual({ status: 'not_found' });
      expect(await submitAttempt(sql, session, seeded!.id, 'changed')).toEqual({ status: 'not_found' });
      expect(await row(seeded!.id)).toEqual(was);
    });

    it('the library functions refuse a session that is not an accepted learner with a unit', async () => {
      const l = await learner();
      const id = await newAttempt(l);
      const bad: Session[] = [
        { ...l.session, role: 'educator' },
        { ...l.session, noticeAccepted: false },
        { ...l.session, unitId: null },
      ];
      for (const s of bad) {
        await expect(startAttempt(sql, s, bed12Id)).rejects.toBeInstanceOf(AttemptAccessError);
        await expect(submitAttempt(sql, s, id, 'x')).rejects.toBeInstanceOf(AttemptAccessError);
        await expect(readOpenAttempt(sql, s, bed12Id)).rejects.toBeInstanceOf(AttemptAccessError);
      }
      expect(await row(id)).toMatchObject({ status: 'in_progress', transcript: null });
    });
  });

  describe('side effects', () => {
    it('no feedback, audit, model usage or rate-limit row was written by any test above', async () => {
      expect({
        feedback: await n('feedback'),
        audit: await n('audit_log'),
        usage: await n('model_usage'),
        reservations: await n('action_reservations'),
      }).toEqual({ feedback: before.feedback, audit: before.audit, usage: before.usage, reservations: before.reservations });
      expect(await n('attempts')).toBeGreaterThan(before.seeded);
    });

    it('unscored submissions do not change the early-warning inputs', async () => {
      const submitted = await n("attempts where status = 'submitted' and scoring_status = 'not_started' and not is_synthetic_seed");
      expect(submitted).toBeGreaterThan(5);
      expect(canonicalJson((await buildWarningInputs(sql, westId, AS_OF)).inputs)).toBe(warningInputsBefore);
    });
  });
});
