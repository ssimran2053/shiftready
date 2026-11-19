// Ticket L1.2 (F001 lean deviation, F008, F113, F115, N026). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in a throwaway schema: migrations twice, seed twice, then guests, limits, budget, audit, cleanup.
// Concurrency tests use separate connections whose calls are all blocked on one advisory lock before release.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApi, noticeAcceptHandler, noticeAcceptOptions, type ApiDeps } from '@/lib/api';
import { ModelActionError, ProviderError, runModelAction, type AuditRow, type ModelActionSpec, type RunMetadata } from '@/lib/audit';
import { addrHash, attemptOwner, continueAsGuest, COOKIE_NAMES, getOwnedAttempt, loadSession, NOTICE_VERSION, signSession, type Role } from '@/lib/auth';
import { LimitError, reserveModelAction, settleModelAction } from '@/lib/rate-limit';
import { cleanupGuests } from '@/scripts/guests-cleanup';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed, seedProfiles, UNIT_WEST } from '@/scripts/seed';
import { z } from 'zod';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/guest-access.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const SCHEMA = `l12_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const TAG = `l12-${randomUUID().slice(0, 8)}`;
const SECRET = 'db-test-secret-0123456789abcdef-0123456789';
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const ORIGIN = 'https://app.example';
const MODEL = 'test-model';
const BUDGET_LOCK = 'shiftready:model_budget';
const GUEST_LOCK = 'shiftready:guest_create';
const WAIT_MS = 15_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rejected = (r: PromiseSettledResult<unknown>[], code: string) =>
  r.filter((x) => x.status === 'rejected' && String((x.reason as Error).message).includes(code)).length;
const fulfilled = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === 'fulfilled').length;

describe.skipIf(!url)('L1.2 guest access (migration 0002, lib/auth, lib/api, lib/rate-limit, lib/audit)', () => {
  let admin: Sql;
  let sql: Sql;
  let secondMigrate: string[] = [];
  let scenarioId = '';
  let keyItemId = '';
  let westId = '';

  const n = async (query: string) => Number((await sql.unsafe<{ n: string }[]>(query))[0]!.n);
  const limits = (o: { kill?: boolean; daily?: number; total?: number; perHour?: number; perAddr?: number; hours?: number | null }) => sql`
    update access_limits set
      kill_switch = ${o.kill ?? false},
      daily_budget_microusd = ${o.daily ?? 0}, total_budget_microusd = ${o.total ?? 0},
      guest_creates_per_hour = ${o.perHour ?? 0}, guest_creates_per_addr_per_hour = ${o.perAddr ?? 0},
      guest_session_hours = ${o.hours === undefined ? null : o.hours}`;
  const openGuests = () => limits({ kill: true, perHour: 1000, perAddr: 1000, hours: 24 });
  const mkGuest = async (role: Role = 'learner', addr = 'addr-default') =>
    (await sql<{ profile_id: string; expires_at: Date }[]>`select profile_id, expires_at from create_guest(${role}::user_role, ${addr})`)[0]!;
  const expire = (id: string) =>
    sql`update guest_profiles set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours' where profile_id = ${id}`;
  const mkAttempt = async (learnerId: string) =>
    (await sql<{ id: string }[]>`insert into attempts (learner_id, scenario_id, kind, transcript) values (${learnerId}, ${scenarioId}, 'handoff', 'typed text') returning id`)[0]!.id;
  /** One reservation is exactly 1,000 micro-USD at these settings (500 + 500 tokens at 1,000,000 per million). */
  const price = () => sql`insert into model_prices values (${MODEL}, 1000000, 1000000) on conflict (model) do nothing`;
  const reserve = (c: Sql, user: string) =>
    c<{ id: string }[]>`select reserve_model_action(${user}::uuid, 'test', ${MODEL}, 500::bigint, 500::bigint, 1) as id`;
  const usageSum = () => n('select coalesce(sum(coalesce(actual_microusd, reserved_microusd)), 0) as n from model_usage');

  /**
   * Runs `count` calls on `count` separate connections so that all of them are blocked on the same
   * advisory lock at once, then releases it. Bounded wait; connections are always closed.
   * Fails with an explicit message when the database has too few free connections.
   */
  async function race<T>(lockKey: string, count: number, call: (c: Sql, i: number) => Promise<T>): Promise<PromiseSettledResult<T>[]> {
    const cap = (await admin<{ free: number }[]>`
      select current_setting('max_connections')::int - current_setting('superuser_reserved_connections')::int
             - (select count(*) from pg_stat_activity)::int as free`)[0]!.free;
    if (cap < count + 2) {
      throw new Error(`Insufficient database connection capacity for a ${count}-way concurrency test: ${cap} free, ${count + 2} needed.`);
    }
    const ctl = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    const pool = postgres(url!, {
      max: count,
      onnotice: () => {},
      connection: { search_path: SCHEMA, application_name: TAG, statement_timeout: 30_000 },
    });
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let markHeld: () => void = () => {};
    const held = new Promise<void>((r) => (markHeld = r));
    const holder = ctl.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${lockKey}))`;
      markHeld();
      await gate;
    });
    holder.catch(() => {});
    try {
      await Promise.race([held, sleep(WAIT_MS).then(() => Promise.reject(new Error('Timed out taking the controller lock.')))]);
      const all = Promise.allSettled(Array.from({ length: count }, (_, i) => call(pool, i)));
      const deadline = Date.now() + WAIT_MS;
      let waiting = 0;
      while (Date.now() < deadline) {
        waiting = (await admin<{ w: number }[]>`
          select count(*)::int as w from pg_locks l join pg_stat_activity a on a.pid = l.pid
           where l.locktype = 'advisory' and not l.granted and a.application_name = ${TAG}`)[0]!.w;
        if (waiting === count) break;
        await sleep(25);
      }
      release();
      await holder;
      const out = await all;
      if (waiting !== count) {
        throw new Error(`Only ${waiting} of ${count} calls were blocked together within ${WAIT_MS} ms; the test did not overlap (connection capacity or pool limit).`);
      }
      return out;
    } finally {
      release();
      await holder.catch(() => {});
      await pool.end({ timeout: 5 });
      await ctl.end({ timeout: 5 });
    }
  }

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(sql);
    secondMigrate = await migrate(sql);
    await seed(sql, { asOf: AS_OF });
    await seed(sql, { asOf: AS_OF });
    scenarioId = (await sql<{ id: string }[]>`select id from scenarios limit 1`)[0]!.id;
    keyItemId = (await sql<{ id: string }[]>`select id from scoring_key_items limit 1`)[0]!.id;
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  // Each test starts closed, with no guests, no usage and no prices. audit_log is append-only and is left alone.
  beforeEach(async () => {
    await sql`delete from preceptor_weekly_digests where created_by in (select profile_id from guest_profiles)`;
    await sql`update guest_profiles set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours'`;
    await sql`select cleanup_expired_guests(100000)`;
    await sql`delete from model_usage`;
    await sql`delete from action_reservations`;
    await sql`delete from model_prices`;
    await limits({ kill: true });
  });

  const seededIdsPresent = async () => {
    const ids = seedProfiles().map((p) => p.id);
    expect(ids).toHaveLength(26);
    expect(await n(`select count(*) as n from profiles where id in (${ids.map((i) => `'${i}'`).join(',')})`)).toBe(26);
  };

  describe('migration and closed defaults', () => {
    it('applies 0002 once and keeps the 26 seeded profiles', async () => {
      expect(secondMigrate).toEqual([]);
      expect((await sql<{ name: string }[]>`select name from schema_migrations order by name`).map((r) => r.name)).toEqual([
        '0001_lean_schema.sql',
        '0002_guest_access.sql',
        // B4 (Nov 17): the list grows with each migration.
        '0003_scoring_runs.sql',
        '0004_guest_huddle_cleanup.sql',
        '0005_demo_accounts.sql',
        '0006_app_role.sql',
      ]);
      await seededIdsPresent();
      expect(await n('select count(*) as n from guest_profiles')).toBe(0);
    });

    it('ships closed: kill switch on, zero budgets, zero creation limits, no session lifetime, no prices', async () => {
      const fresh = postgres(url!, { max: 1, onnotice: () => {} });
      const schema = `${SCHEMA}_fresh`;
      try {
        await fresh.unsafe(`create schema ${schema}`);
        await fresh.unsafe(`set search_path to ${schema}`);
        await migrate(fresh);
        const [row] = await fresh`select * from access_limits`;
        expect(row).toMatchObject({
          kill_switch: true,
          daily_budget_microusd: '0',
          total_budget_microusd: '0',
          guest_creates_per_hour: 0,
          guest_creates_per_addr_per_hour: 0,
          guest_session_hours: null,
        });
        expect((await fresh`select count(*)::int as n from model_prices`)[0]!.n).toBe(0);
      } finally {
        await fresh.unsafe(`drop schema if exists ${schema} cascade`);
        await fresh.end({ timeout: 5 });
      }
    });

    it('closed defaults refuse guest creation and model reservations', async () => {
      await expect(mkGuest()).rejects.toThrow(/guest_closed/);
      await expect(reserve(sql, randomUUID())).rejects.toThrow(/model_paused/);
      expect(await n('select count(*) as n from guest_profiles')).toBe(0);
      expect(await n('select count(*) as n from model_usage')).toBe(0);
    });

    it('each closed setting blocks on its own', async () => {
      await limits({ kill: true, perHour: 10, perAddr: 10, hours: null });
      await expect(mkGuest()).rejects.toThrow(/guest_closed/);
      await limits({ kill: true, perHour: 0, perAddr: 10, hours: 24 });
      await expect(mkGuest()).rejects.toThrow(/guest_closed/);
      await limits({ kill: true, perHour: 10, perAddr: 0, hours: 24 });
      await expect(mkGuest()).rejects.toThrow(/guest_closed/);
      // Kill switch off but no price row.
      await limits({ kill: false, daily: 10_000, total: 10_000 });
      await expect(reserve(sql, randomUUID())).rejects.toThrow(/model_paused/);
      // Price row but zero budgets.
      await price();
      await limits({ kill: false });
      await expect(reserve(sql, randomUUID())).rejects.toThrow(/budget_exhausted/);
    });

    it('rejects negative budgets and limits at the table', async () => {
      await expect(sql`update access_limits set daily_budget_microusd = -1`).rejects.toThrow();
      await expect(sql`update access_limits set total_budget_microusd = -1`).rejects.toThrow();
      await expect(sql`update access_limits set guest_creates_per_hour = -1`).rejects.toThrow();
      await expect(sql`update access_limits set guest_session_hours = 0`).rejects.toThrow();
      await expect(sql`insert into access_limits (id) values (false)`).rejects.toThrow();
      await expect(sql`insert into model_prices values ('m', 0, 1)`).rejects.toThrow();
    });
  });

  describe('reservation arithmetic (micro-USD, prices per million tokens)', () => {
    const calc = async (inPrice: string, outPrice: string, inTok: string, outTok: string, attempts: number) =>
      (await sql<{ v: string }[]>`select microusd_for_tokens(${inPrice}::bigint, ${outPrice}::bigint, ${inTok}::bigint, ${outTok}::bigint, ${attempts}::int)::text as v`)[0]!.v;

    it('divides by one million', async () => {
      // 2 × (1,000 × 3,000,000 + 500 × 15,000,000) / 1,000,000 = 21,000
      expect(await calc('3000000', '15000000', '1000', '500', 2)).toBe('21000');
      expect(await calc('1000000', '1000000', '1', '1', 1)).toBe('2');
    });

    it('rounds up, never down', async () => {
      expect(await calc('1', '1', '1', '0', 1)).toBe('1');
      expect(await calc('1', '1', '1', '1', 1)).toBe('1');
      expect(await calc('3', '3', '333333', '0', 1)).toBe('1');
      expect(await calc('3', '3', '333334', '0', 1)).toBe('2');
      expect(await calc('1', '1', '0', '0', 1)).toBe('0');
    });

    it('handles large values exactly and refuses overflow', async () => {
      expect(await calc('1000000000000', '1', '1000000000000', '0', 1)).toBe('1000000000000000000');
      await expect(calc('1000000000000', '1', '10000000000000', '0', 1)).rejects.toThrow(/invalid_amount/);
    });

    it('refuses negative, zero-price, null and zero-attempt input', async () => {
      await expect(calc('1', '1', '-1', '1', 1)).rejects.toThrow(/invalid_amount/);
      await expect(calc('0', '1', '1', '1', 1)).rejects.toThrow(/invalid_amount/);
      await expect(calc('1', '1', '1', '1', 0)).rejects.toThrow(/invalid_amount/);
      await expect(sql`select microusd_for_tokens(null, 1, 1, 1, 1)`).rejects.toThrow(/invalid_amount/);
    });

    it('a reservation covers every reserved attempt', async () => {
      await price();
      await limits({ kill: false, daily: 1_000_000, total: 1_000_000 });
      const id = (await sql<{ id: string }[]>`select reserve_model_action(${randomUUID()}::uuid, 'test', ${MODEL}, 2000::bigint, 1000::bigint, 2) as id`)[0]!.id;
      const [row] = await sql`select reserved_microusd, attempts_reserved from model_usage where action_id = ${id}`;
      expect(row).toMatchObject({ reserved_microusd: '6000', attempts_reserved: 2 });
    });
  });

  describe('guest creation', () => {
    it('creates a private synthetic profile on 4-West and nothing else', async () => {
      await openGuests();
      const g = await mkGuest('learner');
      const e = await mkGuest('educator');
      const rows = await sql<{ id: string; role: string; unit_id: string; is_synthetic: boolean; display_name: string }[]>`
        select id, role, unit_id, is_synthetic, display_name from profiles where id in (${g.profile_id}, ${e.profile_id}) order by role`;
      expect(rows.map((r) => r.role)).toEqual(['learner', 'educator']);
      expect(rows.every((r) => r.unit_id === westId && r.is_synthetic)).toBe(true);
      expect(rows[0]!.display_name).toMatch(/^Guest Learner [0-9A-F]{6}$/);
      expect(g.profile_id).not.toBe(e.profile_id);
      await seededIdsPresent();
    });

    it('rejects any role other than learner or educator, and an empty address hash', async () => {
      await openGuests();
      await expect(mkGuest('admin' as Role)).rejects.toThrow(/invalid_guest/);
      await expect(mkGuest('clinical_reviewer' as Role)).rejects.toThrow(/invalid_guest/);
      await expect(mkGuest('learner', '')).rejects.toThrow(/invalid_guest/);
      expect(await n('select count(*) as n from guest_profiles')).toBe(0);
    });

    it('takes no unit from the caller', async () => {
      const args = await sql<{ a: string }[]>`select pg_get_function_identity_arguments(p.oid) as a from pg_proc p
        join pg_namespace ns on ns.oid = p.pronamespace where p.proname = 'create_guest' and ns.nspname = ${SCHEMA}`;
      expect(args).toHaveLength(1);
      expect(args[0]!.a).toBe('p_role user_role, p_addr_hash text');
    });

    it('enforces the per-address limit and the global limit together', async () => {
      await limits({ kill: true, perHour: 3, perAddr: 2, hours: 24 });
      await mkGuest('learner', 'a');
      await mkGuest('educator', 'a');
      await expect(mkGuest('learner', 'a')).rejects.toThrow(/guest_limit/);
      await mkGuest('learner', 'b');
      await expect(mkGuest('learner', 'c')).rejects.toThrow(/guest_limit/);
      expect(await n('select count(*) as n from guest_profiles')).toBe(3);
    });

    it('requests without a trusted address share one bucket', async () => {
      await limits({ kill: true, perHour: 100, perAddr: 1, hours: 24 });
      const deps = { sql, secret: SECRET, existingToken: null, origin: ORIGIN, host: 'app.example', address: null };
      await continueAsGuest('learner', deps);
      await expect(continueAsGuest('learner', deps)).rejects.toMatchObject({ code: 'guest_limit' });
      await expect(continueAsGuest('educator', deps)).rejects.toMatchObject({ code: 'guest_limit' });
      const stored = await sql<{ addr_hash: string }[]>`select addr_hash from guest_profiles`;
      expect(stored.map((r) => r.addr_hash)).toEqual([addrHash(null, SECRET)]);
    });

    it('holds the per-address limit under real concurrency', async () => {
      await limits({ kill: true, perHour: 1000, perAddr: 3, hours: 24 });
      const r = await race(GUEST_LOCK, 12, (c) => c`select * from create_guest('learner'::user_role, 'same-addr')`);
      expect(fulfilled(r)).toBe(3);
      expect(rejected(r, 'guest_limit')).toBe(9);
      expect(await n('select count(*) as n from guest_profiles')).toBe(3);
    });

    it('holds the global limit under real concurrency across addresses', async () => {
      await limits({ kill: true, perHour: 4, perAddr: 1000, hours: 24 });
      const r = await race(GUEST_LOCK, 12, (c, i) => c`select * from create_guest('learner'::user_role, ${`addr-${i}`})`);
      expect(fulfilled(r)).toBe(4);
      expect(rejected(r, 'guest_limit')).toBe(8);
      expect(await n('select count(*) as n from guest_profiles')).toBe(4);
    });
  });

  describe('sessions', () => {
    const deps = (existingToken: string | null) => ({ sql, secret: SECRET, existingToken, origin: ORIGIN, host: 'app.example', address: '203.0.113.9' });

    it('reuses a valid session and creates a new guest only when there is none', async () => {
      await openGuests();
      const first = await continueAsGuest('learner', deps(null));
      expect(first.reused).toBe(false);
      const again = await continueAsGuest('learner', deps(first.token));
      expect(again).toMatchObject({ reused: true, profileId: first.profileId, token: first.token });
      expect(await n('select count(*) as n from guest_profiles')).toBe(1);
      // A learner cookie is not an educator session.
      const edu = await continueAsGuest('educator', deps(first.token));
      expect(edu.reused).toBe(false);
      expect(edu.profileId).not.toBe(first.profileId);
      // A tampered token is not reused.
      const forged = await continueAsGuest('learner', deps(`${first.token}x`));
      expect(forged.reused).toBe(false);
      expect(await n('select count(*) as n from guest_profiles')).toBe(3);
    });

    it('loads role, unit and guest flag from the database, not from the cookie', async () => {
      await openGuests();
      const g = await continueAsGuest('learner', deps(null));
      const s = await loadSession(sql, g.token, 'learner', SECRET);
      expect(s).toMatchObject({ profileId: g.profileId, role: 'learner', unitId: westId, isGuest: true, noticeAccepted: false });
      expect(await loadSession(sql, g.token, 'educator', SECRET)).toBeNull();
      // A correctly signed cookie that claims another role for the same profile is refused.
      const lying = signSession({ profileId: g.profileId, role: 'educator', expiresAt: g.expiresAt }, SECRET);
      expect(await loadSession(sql, lying, 'educator', SECRET)).toBeNull();
    });

    it('refuses an expired guest and a deleted guest even with a signed, unexpired cookie', async () => {
      await openGuests();
      const g = await continueAsGuest('learner', deps(null));
      await expire(g.profileId);
      expect(await loadSession(sql, g.token, 'learner', SECRET)).toBeNull();
      await sql`select cleanup_expired_guests(10)`;
      expect(await loadSession(sql, g.token, 'learner', SECRET)).toBeNull();
      const ghost = signSession({ profileId: randomUUID(), role: 'learner', expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
      expect(await loadSession(sql, ghost, 'learner', SECRET)).toBeNull();
    });

    it('the cookie expiry is the guest expiry', async () => {
      await limits({ kill: true, perHour: 10, perAddr: 10, hours: 5 });
      const g = await continueAsGuest('learner', deps(null));
      const [row] = await sql<{ created_at: Date; expires_at: Date }[]>`select created_at, expires_at from guest_profiles where profile_id = ${g.profileId}`;
      expect(row!.expires_at.getTime() - row!.created_at.getTime()).toBe(5 * 3_600_000);
      expect(g.expiresAt.getTime()).toBe(row!.expires_at.getTime());
    });
  });

  describe('routes against the database', () => {
    const api = () => {
      const d: ApiDeps = { sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} };
      return createApi(d);
    };
    const post = (cookie: string, body: unknown) =>
      new Request(`${ORIGIN}/api/x`, {
        method: 'POST',
        headers: { host: 'app.example', origin: ORIGIN, cookie, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const login = async (role: Role) =>
      continueAsGuest(role, { sql, secret: SECRET, existingToken: null, origin: ORIGIN, host: 'app.example', address: `198.51.100.${Math.floor(Math.random() * 250)}` });
    const notice = (id: string) =>
      sql<{ notice_accepted_at: Date | null; notice_version: string | null }[]>`select notice_accepted_at, notice_version from profiles where id = ${id}`.then((r) => r[0]!);

    it('notice acceptance with both role cookies updates only the selected profile, with version and server time', async () => {
      await openGuests();
      const L = await login('learner');
      const E = await login('educator');
      const cookie = `${COOKIE_NAMES.learner}=${L.token}; ${COOKIE_NAMES.educator}=${E.token}`;
      const route = api()(noticeAcceptOptions, noticeAcceptHandler);

      const res = await route(post(cookie, { as: 'educator' }));
      expect(res.status).toBe(200);
      expect(((await res.json()) as { version: string }).version).toBe(NOTICE_VERSION);
      const e1 = await notice(E.profileId);
      expect(e1.notice_version).toBe(NOTICE_VERSION);
      expect(Math.abs(e1.notice_accepted_at!.getTime() - Date.now())).toBeLessThan(60_000);
      expect(await notice(L.profileId)).toEqual({ notice_accepted_at: null, notice_version: null });
      expect((await loadSession(sql, E.token, 'educator', SECRET))!.noticeAccepted).toBe(true);
      expect((await loadSession(sql, L.token, 'learner', SECRET))!.noticeAccepted).toBe(false);

      // Repeat is safe: same timestamp.
      await sleep(20);
      expect((await route(post(cookie, { as: 'educator' }))).status).toBe(200);
      expect((await notice(E.profileId)).notice_accepted_at!.getTime()).toBe(e1.notice_accepted_at!.getTime());

      // A profile id in the body is rejected; nothing changes.
      expect((await route(post(cookie, { as: 'learner', profileId: L.profileId }))).status).toBe(400);
      expect((await notice(L.profileId)).notice_accepted_at).toBeNull();

      // Selecting a role whose cookie is missing is unauthorized even with the other cookie present.
      expect((await route(post(`${COOKIE_NAMES.educator}=${E.token}`, { as: 'learner' }))).status).toBe(401);
    });

    it('an older notice version does not count as accepted', async () => {
      await openGuests();
      const L = await login('learner');
      await sql`update profiles set notice_accepted_at = now(), notice_version = 'older' where id = ${L.profileId}`;
      expect((await loadSession(sql, L.token, 'learner', SECRET))!.noticeAccepted).toBe(false);
    });

    it("a guest cannot read or change another guest's attempt by sending its id", async () => {
      await openGuests();
      const A = await login('learner');
      const B = await login('learner');
      for (const g of [A, B]) await sql`update profiles set notice_accepted_at = now(), notice_version = ${NOTICE_VERSION} where id = ${g.profileId}`;
      const attemptA = await mkAttempt(A.profileId);
      const sA = (await loadSession(sql, A.token, 'learner', SECRET))!;
      const sB = (await loadSession(sql, B.token, 'learner', SECRET))!;

      expect((await getOwnedAttempt(sql, sA, attemptA))!.id).toBe(attemptA);
      expect(await getOwnedAttempt(sql, sB, attemptA)).toBeNull();
      expect(await getOwnedAttempt(sql, sB, 'not-a-uuid')).toBeNull();

      const input = z.strictObject({ id: z.string() });
      const handler = vi.fn(async ({ input: i, sql: db }: { input: { id: string }; sql: Sql }) => {
        await db`update attempts set transcript = 'changed' where id = ${i.id}`;
        return { ok: true };
      });
      const owner = (i: { id: string }, db: Sql) => attemptOwner(db, i.id);
      const mutate = api()({ role: 'learner', input, guestMutation: 'target', owner }, handler as never);
      const read = api()({ role: 'learner', input, owner }, handler as never);
      const cookieB = `${COOKIE_NAMES.learner}=${B.token}`;
      const cookieA = `${COOKIE_NAMES.learner}=${A.token}`;

      expect((await mutate(post(cookieB, { id: attemptA }))).status).toBe(404);
      const get = (cookie: string) => read(new Request(`${ORIGIN}/api/x?id=${attemptA}`, { headers: { host: 'app.example', cookie } }));
      expect((await get(cookieB)).status).toBe(404);
      expect(handler).not.toHaveBeenCalled();
      expect((await sql<{ transcript: string }[]>`select transcript from attempts where id = ${attemptA}`)[0]!.transcript).toBe('typed text');

      expect((await mutate(post(cookieA, { id: attemptA }))).status).toBe(200);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('a guest educator can read but not change shared unit data', async () => {
      await openGuests();
      const E = await login('educator');
      await sql`update profiles set notice_accepted_at = now(), notice_version = ${NOTICE_VERSION} where id = ${E.profileId}`;
      const cookie = `${COOKIE_NAMES.educator}=${E.token}`;
      const handler = vi.fn(async () => ({ ok: true }));
      const input = z.strictObject({ unitId: z.string() });
      const view = api()({ role: 'educator', input, unitGuard: true }, handler);
      const approve = api()({ role: 'educator' }, handler);
      expect((await view(new Request(`${ORIGIN}/api/x?unitId=${westId}`, { headers: { host: 'app.example', cookie } }))).status).toBe(200);
      const north = (await sql<{ id: string }[]>`select id from units where name <> ${UNIT_WEST} limit 1`)[0]!.id;
      expect((await view(new Request(`${ORIGIN}/api/x?unitId=${north}`, { headers: { host: 'app.example', cookie } }))).status).toBe(403);
      expect((await approve(post(cookie, {}))).status).toBe(403);
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe('per-guest limit and shared budget', () => {
    it('admits exactly 60 of 70 simultaneous actions for one guest', async () => {
      await price();
      await limits({ kill: false, daily: 10_000_000, total: 10_000_000 });
      const user = randomUUID();
      const r = await race(BUDGET_LOCK, 70, (c) => reserve(c, user));
      expect(fulfilled(r)).toBe(60);
      expect(rejected(r, 'rate_limited')).toBe(10);
      expect(await n(`select count(*) as n from action_reservations where user_id = '${user}'`)).toBe(60);
      expect(await n('select count(*) as n from model_usage')).toBe(60);
      await expect(reserve(sql, user)).rejects.toThrow(/rate_limited/);
    }, 60_000);

    it('never exceeds the rolling 24-hour budget under simultaneous reservations from different guests', async () => {
      await price();
      await limits({ kill: false, daily: 5_000, total: 10_000_000 });
      const r = await race(BUDGET_LOCK, 20, (c) => reserve(c, randomUUID()));
      expect(fulfilled(r)).toBe(5);
      expect(rejected(r, 'budget_exhausted')).toBe(15);
      expect(await usageSum()).toBe(5_000);
    });

    it('a new guest cannot get past an exhausted budget', async () => {
      await price();
      await openGuests();
      await sql`update access_limits set kill_switch = false, daily_budget_microusd = 2000, total_budget_microusd = 10000000`;
      const a = await mkGuest('learner', 'x1');
      await reserve(sql, a.profile_id);
      await reserve(sql, a.profile_id);
      const fresh = await mkGuest('learner', 'x2');
      await expect(reserve(sql, fresh.profile_id)).rejects.toThrow(/budget_exhausted/);
      await expect(reserveModelAction(sql, { userId: fresh.profile_id, kind: 'test', bounds: { model: MODEL, maxInputTokens: 500, maxOutputTokens: 500, attempts: 1 } }, {})).rejects.toMatchObject({
        code: 'budget_exhausted',
      });
      // A refused reservation consumes nothing, including no per-user slot.
      expect(await n(`select count(*) as n from action_reservations where user_id = '${fresh.profile_id}'`)).toBe(0);
    });

    it('enforces the total budget, and usage older than 24 hours still counts toward it', async () => {
      await price();
      await limits({ kill: false, daily: 2_000, total: 3_000 });
      const u = randomUUID();
      await reserve(sql, u);
      await reserve(sql, u);
      await sql`update model_usage set created_at = now() - interval '2 days'`;
      await reserve(sql, u);
      await expect(reserve(sql, u)).rejects.toThrow(/budget_exhausted/);
      expect(await usageSum()).toBe(3_000);
    });

    it('deleting a guest does not refund budget', async () => {
      await price();
      await openGuests();
      await sql`update access_limits set kill_switch = false, daily_budget_microusd = 1000, total_budget_microusd = 1000`;
      const g = await mkGuest('learner', 'gone');
      await reserve(sql, g.profile_id);
      await expire(g.profile_id);
      expect((await sql<{ c: number }[]>`select cleanup_expired_guests(10) as c`)[0]!.c).toBe(1);
      const other = await mkGuest('learner', 'next');
      await expect(reserve(sql, other.profile_id)).rejects.toThrow(/budget_exhausted/);
      expect(await usageSum()).toBe(1_000);
    });

    it('both kill switches stop reservations', async () => {
      await price();
      await limits({ kill: true, daily: 10_000, total: 10_000 });
      await expect(reserve(sql, randomUUID())).rejects.toThrow(/model_paused/);
      await limits({ kill: false, daily: 10_000, total: 10_000 });
      const bounds = { model: MODEL, maxInputTokens: 500, maxOutputTokens: 500, attempts: 1 };
      await expect(reserveModelAction(sql, { userId: randomUUID(), kind: 'test', bounds }, { MODEL_KILL_SWITCH: 'true' })).rejects.toMatchObject({ code: 'model_paused' });
      expect(await n('select count(*) as n from model_usage')).toBe(0);
      await expect(reserveModelAction(sql, { userId: randomUUID(), kind: 'test', bounds }, {})).resolves.toMatch(/^[0-9a-f-]{36}$/);
    });

    it('refuses zero, negative, fractional and missing bounds before touching the database', async () => {
      await price();
      await limits({ kill: false, daily: 10_000, total: 10_000 });
      const bad = [
        { maxInputTokens: 0, maxOutputTokens: 500, attempts: 1 },
        { maxInputTokens: 500, maxOutputTokens: -1, attempts: 1 },
        { maxInputTokens: 500.5, maxOutputTokens: 500, attempts: 1 },
        { maxInputTokens: 500, maxOutputTokens: 500, attempts: 0 },
        { maxInputTokens: Number.NaN, maxOutputTokens: 500, attempts: 1 },
      ];
      for (const b of bad) {
        await expect(reserveModelAction(sql, { userId: randomUUID(), kind: 'test', bounds: { model: MODEL, ...b } }, {})).rejects.toMatchObject({ code: 'invalid_amount' });
      }
      await expect(sql`select reserve_model_action(${randomUUID()}::uuid, 'test', ${MODEL}, 0::bigint, 1::bigint, 1)`).rejects.toThrow(/invalid_amount/);
      expect(await n('select count(*) as n from model_usage')).toBe(0);
    });
  });

  describe('settlement', () => {
    const one = async () => {
      await price();
      await limits({ kill: false, daily: 5_000, total: 10_000_000 });
      return (await reserve(sql, randomUUID()))[0]!.id;
    };
    const row = (id: string) =>
      sql<{ actual_microusd: string | null; settled_at: Date | null; reserved_microusd: string }[]>`select actual_microusd, settled_at, reserved_microusd from model_usage where action_id = ${id}`.then((r) => r[0]!);

    it('is idempotent for the same value and refuses a conflicting value, keeping the first', async () => {
      const id = await one();
      expect(await settleModelAction(sql, id, 400n)).toBe('settled');
      const first = await row(id);
      expect(await settleModelAction(sql, id, 400n)).toBe('unchanged');
      await expect(settleModelAction(sql, id, 401n)).rejects.toMatchObject({ code: 'settlement_conflict' });
      await expect(settleModelAction(sql, id, 0n)).rejects.toMatchObject({ code: 'settlement_conflict' });
      const after = await row(id);
      expect(after.actual_microusd).toBe('400');
      expect(after.settled_at!.getTime()).toBe(first.settled_at!.getTime());
    });

    it('refuses negative, null and unknown-action settlements', async () => {
      const id = await one();
      await expect(settleModelAction(sql, id, -1n)).rejects.toBeInstanceOf(LimitError);
      await expect(sql`select settle_model_action(${id}::uuid, -1::bigint)`).rejects.toThrow(/invalid_amount/);
      await expect(sql`select settle_model_action(${id}::uuid, null)`).rejects.toThrow(/invalid_amount/);
      await expect(settleModelAction(sql, randomUUID(), 1n)).rejects.toMatchObject({ code: 'unknown_action' });
      expect((await row(id)).actual_microusd).toBeNull();
    });

    it('records a cost above the reservation as it is and reports it', async () => {
      const id = await one();
      expect(await settleModelAction(sql, id, 1_500n)).toBe('settled_over_reservation');
      expect((await row(id)).actual_microusd).toBe('1500');
      expect(await usageSum()).toBe(1_500);
    });

    it('settling below the reservation frees budget; an unsettled action keeps its full reservation', async () => {
      await price();
      await limits({ kill: false, daily: 2_000, total: 10_000_000 });
      const a = (await reserve(sql, randomUUID()))[0]!.id;
      await reserve(sql, randomUUID());
      await expect(reserve(sql, randomUUID())).rejects.toThrow(/budget_exhausted/);
      await settleModelAction(sql, a, 0n);
      await reserve(sql, randomUUID());
      await expect(reserve(sql, randomUUID())).rejects.toThrow(/budget_exhausted/);
      expect(await usageSum()).toBe(2_000);
    });

    it('two simultaneous conflicting settlements: exactly one wins', async () => {
      const id = await one();
      const r = await race(BUDGET_LOCK, 2, (c, i) => c`select settle_model_action(${id}::uuid, ${i === 0 ? 100 : 200}::bigint)`);
      expect(fulfilled(r)).toBe(1);
      expect(rejected(r, 'settlement_conflict')).toBe(1);
      expect(['100', '200']).toContain((await row(id)).actual_microusd);
    });

    it('simultaneous identical settlements are all accepted and change nothing after the first', async () => {
      const id = await one();
      const r = await race(BUDGET_LOCK, 4, (c) => c`select settle_model_action(${id}::uuid, 250::bigint) as s`);
      expect(fulfilled(r)).toBe(4);
      expect((await row(id)).actual_microusd).toBe('250');
    });

    it('a settlement racing reservations never lets the total pass the budget', async () => {
      const id = await one(); // 1,000 reserved of 5,000
      const r = await race(BUDGET_LOCK, 13, (c, i) => (i === 0 ? c`select settle_model_action(${id}::uuid, 0::bigint)` : reserve(c, randomUUID())));
      expect(r[0]!.status).toBe('fulfilled');
      const admitted = fulfilled(r.slice(1));
      expect(admitted).toBeGreaterThanOrEqual(4);
      expect(admitted).toBeLessThanOrEqual(5);
      expect(await usageSum()).toBeLessThanOrEqual(5_000);
      expect(await usageSum()).toBe(admitted * 1_000);
    });
  });

  describe('model actions and audit rows', () => {
    const meta: RunMetadata = { schema: 1, model: MODEL, sdkVersion: 'test', effort: 'medium', thinking: 'adaptive', maxTokens: 500, promptVersion: 'p.v1', promptHash: 'hash' };
    const spec = (over: Partial<ModelActionSpec> = {}): ModelActionSpec => ({
      actorId: randomUUID(),
      flow: 'handoff_score',
      bounds: { model: MODEL, maxInputTokens: 500, maxOutputTokens: 500, attempts: 2 },
      inputTokens: 300,
      runMetadata: meta,
      keyVersion: 'key-1.0',
      inputRef: 'attempt:test',
      verificationMethod: 'quote_check',
      ...over,
    });
    const open = async () => {
      await price();
      await limits({ kill: false, daily: 1_000_000, total: 1_000_000 });
    };
    const audits = (id: string) =>
      sql<{ actor_id: string; flow: string; model: string; prompt_version: string; key_version: string | null; input_ref: string | null; verification_method: string | null; request_config: RunMetadata; output_json: { attempt: number; ok: boolean; output?: unknown; error?: string }; input_tokens: number | null; output_tokens: number | null; latency_ms: number }[]>`
        select actor_id, flow, model, prompt_version, key_version, input_ref, verification_method, request_config, output_json, input_tokens, output_tokens, latency_ms
          from audit_log where request_id = ${id} order by (output_json->>'attempt')::int`;
    const usage = (id: string) =>
      sql<{ attempts_started: number; actual_microusd: string | null; reserved_microusd: string }[]>`select attempts_started, actual_microusd, reserved_microusd from model_usage where action_id = ${id}`.then((r) => r[0]!);
    const auditCount = () => n('select count(*) as n from audit_log');
    const quiet = { log: () => {}, env: {} };

    it('a refused reservation never invokes the provider and writes no audit row', async () => {
      const provider = vi.fn(async () => ({ output: 'x', usage: { inputTokens: 1, outputTokens: 1 } }));
      const before = await auditCount();

      // Closed defaults: database kill switch.
      await expect(runModelAction(sql, spec(), provider, quiet)).rejects.toMatchObject({ code: 'model_paused' });
      // Environment kill switch.
      await open();
      await expect(runModelAction(sql, spec(), provider, { ...quiet, env: { MODEL_KILL_SWITCH: 'true' } })).rejects.toMatchObject({ code: 'model_paused' });
      // No price row.
      await sql`delete from model_prices`;
      await expect(runModelAction(sql, spec(), provider, quiet)).rejects.toMatchObject({ code: 'model_paused' });
      // Budget exhausted.
      await price();
      await limits({ kill: false, daily: 1_999, total: 1_000_000 });
      await expect(runModelAction(sql, spec(), provider, quiet)).rejects.toMatchObject({ code: 'budget_exhausted' });
      // Per-user limit.
      await limits({ kill: false, daily: 1_000_000, total: 1_000_000 });
      const user = randomUUID();
      await sql`insert into action_reservations (user_id, kind) select ${user}::uuid, 'test' from generate_series(1, 60)`;
      await expect(runModelAction(sql, spec({ actorId: user }), provider, quiet)).rejects.toMatchObject({ code: 'rate_limited' });
      // Input over the bound, output bound mismatch, model mismatch: refused before reserving.
      await expect(runModelAction(sql, spec({ inputTokens: 501 }), provider, quiet)).rejects.toMatchObject({ code: 'input_too_large' });
      await expect(runModelAction(sql, spec({ inputTokens: 0 }), provider, quiet)).rejects.toMatchObject({ code: 'invalid_amount' });
      await expect(runModelAction(sql, spec({ runMetadata: { ...meta, maxTokens: 501 } }), provider, quiet)).rejects.toMatchObject({ code: 'invalid_amount' });
      await expect(runModelAction(sql, spec({ runMetadata: { ...meta, model: 'other' } }), provider, quiet)).rejects.toMatchObject({ code: 'invalid_amount' });

      expect(provider).not.toHaveBeenCalled();
      expect(await auditCount()).toBe(before);
      expect(await n('select count(*) as n from model_usage')).toBe(0);
    });

    it('does not call the provider when the attempt marker cannot be written', async () => {
      await open();
      const provider = vi.fn(async () => ({ output: 'x' }));
      const before = await auditCount();
      const failing = { ...quiet, startAttempt: async () => { throw new Error('db down'); } };
      await expect(runModelAction(sql, spec(), provider, failing)).rejects.toMatchObject({ reason: 'attempt_marker_failed' });
      expect(provider).not.toHaveBeenCalled();
      expect(await auditCount()).toBe(before);
      // The reservation stays.
      expect(await usageSum()).toBe(2_000);
    });

    it('success: one audit row with the F113 and F115 fields, settled at actual cost', async () => {
      await open();
      const s = spec();
      const provider = vi.fn(async () => ({ output: { items: [1] }, usage: { inputTokens: 300, outputTokens: 120 } }));
      const r = await runModelAction(sql, s, provider, quiet);
      expect(r).toMatchObject({ output: { items: [1] }, attempts: 1, settled: true });
      expect(provider).toHaveBeenCalledTimes(1);
      const rows = await audits(r.actionId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actor_id: s.actorId,
        flow: 'handoff_score',
        model: MODEL,
        prompt_version: 'p.v1',
        key_version: 'key-1.0',
        input_ref: 'attempt:test',
        verification_method: 'quote_check',
        request_config: meta,
        output_json: { attempt: 1, ok: true, output: { items: [1] } },
        input_tokens: 300,
        output_tokens: 120,
      });
      expect(rows[0]!.latency_ms).toBeGreaterThanOrEqual(0);
      // (300 + 120) tokens at 1,000,000 micro-USD per million = 420.
      expect(await usage(r.actionId)).toEqual({ attempts_started: 1, actual_microusd: '420', reserved_microusd: '2000' });
    });

    it('a failed attempt without usage, then success: two audit rows, cost unknown, reservation kept', async () => {
      await open();
      const provider = vi.fn(async (attempt: number) => {
        if (attempt === 1) throw new Error('socket hang up');
        return { output: 'ok', usage: { inputTokens: 300, outputTokens: 100 } };
      });
      const r = await runModelAction(sql, spec(), provider, quiet);
      expect(r).toMatchObject({ output: 'ok', attempts: 2, settled: false });
      const rows = await audits(r.actionId);
      expect(rows.map((x) => x.output_json)).toEqual([
        { attempt: 1, ok: false, error: 'socket hang up' },
        { attempt: 2, ok: true, output: 'ok' },
      ]);
      expect(rows[0]).toMatchObject({ input_tokens: null, output_tokens: null });
      expect(await usage(r.actionId)).toEqual({ attempts_started: 2, actual_microusd: null, reserved_microusd: '2000' });
    });

    it('a failed attempt that reports usage, then success: settled at the sum of both attempts', async () => {
      await open();
      const provider = vi.fn(async (attempt: number) => {
        if (attempt === 1) throw new ProviderError('bad output', { inputTokens: 300, outputTokens: 50 });
        return { output: 'ok', usage: { inputTokens: 300, outputTokens: 100 } };
      });
      const r = await runModelAction(sql, spec(), provider, quiet);
      expect(r.settled).toBe(true);
      expect(await audits(r.actionId)).toHaveLength(2);
      expect((await usage(r.actionId)).actual_microusd).toBe('750');
    });

    it('a rejected output counts as a failed attempt and is retried once', async () => {
      await open();
      const provider = vi.fn(async (attempt: number) => ({ output: attempt === 1 ? 'bad' : 'good', usage: { inputTokens: 10, outputTokens: 10 } }));
      const r = await runModelAction(sql, spec({ accept: (o) => o === 'good' }), provider, quiet);
      expect(r).toMatchObject({ output: 'good', attempts: 2, settled: true });
      expect((await audits(r.actionId)).map((x) => x.output_json.ok)).toEqual([false, true]);
    });

    it('all attempts fail: bounded at the reserved attempts, every attempt audited, error thrown', async () => {
      await open();
      const provider = vi.fn(async () => {
        throw new Error('overloaded');
      });
      const err = await runModelAction(sql, spec(), provider, quiet).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ModelActionError);
      expect(err).toMatchObject({ reason: 'provider_failed' });
      expect(provider).toHaveBeenCalledTimes(2);
      const id = (err as ModelActionError).actionId;
      expect((await audits(id)).map((x) => x.output_json)).toEqual([
        { attempt: 1, ok: false, error: 'overloaded' },
        { attempt: 2, ok: false, error: 'overloaded' },
      ]);
      expect(await usage(id)).toEqual({ attempts_started: 2, actual_microusd: null, reserved_microusd: '2000' });
      // The database refuses a third attempt on its own.
      await expect(sql`select start_model_attempt(${id}::uuid)`).rejects.toThrow(/attempts_exhausted/);
    });

    it('audit failure after a provider call: result withheld, no retry, no settlement, gap is detectable', async () => {
      await open();
      const provider = vi.fn(async () => ({ output: 'secret result', usage: { inputTokens: 300, outputTokens: 100 } }));
      const failing = { ...quiet, writeAudit: async (_s: Sql, _r: AuditRow) => { throw new Error('audit insert failed'); } };
      const err = await runModelAction(sql, spec(), provider, failing).catch((e: unknown) => e);
      expect(err).toMatchObject({ reason: 'audit_failed' });
      expect(JSON.stringify(err)).not.toContain('secret result');
      expect(provider).toHaveBeenCalledTimes(1);
      const id = (err as ModelActionError).actionId;
      const u = await usage(id);
      expect(u).toEqual({ attempts_started: 1, actual_microusd: null, reserved_microusd: '2000' });
      expect(u.attempts_started).toBeGreaterThan((await audits(id)).length);
    });

    it('audit_log stays append-only', async () => {
      await open();
      const r = await runModelAction(sql, spec(), async () => ({ output: 1, usage: { inputTokens: 1, outputTokens: 1 } }), quiet);
      await expect(sql`update audit_log set flow = 'x' where request_id = ${r.actionId}`).rejects.toThrow(/append-only/);
      await expect(sql`delete from audit_log where request_id = ${r.actionId}`).rejects.toThrow(/append-only/);
    });
  });

  describe('expiry and cleanup', () => {
    it('deletes an expired guest and its private rows in foreign-key order, and nothing else', async () => {
      await price();
      await openGuests();
      await sql`update access_limits set kill_switch = false, daily_budget_microusd = 100000, total_budget_microusd = 100000`;
      const gone = await mkGuest('learner', 'c1');
      const goneEdu = await mkGuest('educator', 'c2');
      const live = await mkGuest('learner', 'c3');
      const held = await mkGuest('educator', 'c4');

      // Private rows of the guest that will expire, including a child attempt and a review by the guest educator.
      const a1 = await mkAttempt(gone.profile_id);
      const a2 = (await sql<{ id: string }[]>`insert into attempts (learner_id, scenario_id, kind, parent_attempt_id) values (${gone.profile_id}, ${scenarioId}, 'handoff', ${a1}) returning id`)[0]!.id;
      const fb = (await sql<{ id: string }[]>`insert into feedback (attempt_id, model, prompt_version, key_version, coverage_json) values (${a1}, 'm', 'p', 'k', '{}') returning id`)[0]!.id;
      const fi = (await sql<{ id: string }[]>`insert into feedback_items (feedback_id, key_item_id, verdict, confidence, triage_tier) values (${fb}, ${keyItemId}, 'covered', 0.9, 'standard_sample') returning id`)[0]!.id;
      await sql`insert into educator_reviews (feedback_item_id, educator_id, note) values (${fi}, ${goneEdu.profile_id}, 'n')`;
      const liveAttempt = await mkAttempt(live.profile_id);
      // A guest that shared data points to must be skipped, not forced.
      await sql`insert into preceptor_weekly_digests (unit_id, summary_json, created_by) values (${westId}, '{}', ${held.profile_id})`;
      // Usage and audit rows that must outlive the guest.
      const meta: RunMetadata = { schema: 1, model: MODEL, sdkVersion: 't', effort: 'm', thinking: 'a', maxTokens: 500, promptVersion: 'p', promptHash: 'h' };
      const act = await runModelAction(
        sql,
        { actorId: gone.profile_id, flow: 'handoff_score', bounds: { model: MODEL, maxInputTokens: 500, maxOutputTokens: 500, attempts: 1 }, inputTokens: 10, runMetadata: meta, inputRef: `attempt:${a1}` },
        async () => ({ output: { quote: 'typed text' }, usage: { inputTokens: 10, outputTokens: 10 } }),
        { log: () => {}, env: {} },
      );

      const seededAttempts = await n('select count(*) as n from attempts where is_synthetic_seed');
      const seededItems = await n('select count(*) as n from feedback_items fi join feedback f on f.id = fi.feedback_id join attempts a on a.id = f.attempt_id where a.is_synthetic_seed');
      const auditBefore = await n('select count(*) as n from audit_log');
      expect(seededAttempts).toBe(12);

      // Nothing is eligible before expiry.
      expect(await cleanupGuests(sql)).toBe(0);
      // A reseed with guests present keeps the guests and the 26 seeded profiles.
      await seed(sql, { asOf: AS_OF });
      await seededIdsPresent();
      expect(await n('select count(*) as n from guest_profiles')).toBe(4);
      expect(await n('select count(*) as n from attempts where is_synthetic_seed')).toBe(12);

      for (const g of [gone, goneEdu, held]) await expire(g.profile_id);
      expect(await cleanupGuests(sql)).toBe(2);

      const left = (await sql<{ profile_id: string }[]>`select profile_id from guest_profiles`).map((r) => r.profile_id).sort();
      expect(left).toEqual([live.profile_id, held.profile_id].sort());
      expect(await n(`select count(*) as n from profiles where id in ('${gone.profile_id}', '${goneEdu.profile_id}')`)).toBe(0);
      expect(await n(`select count(*) as n from attempts where id in ('${a1}', '${a2}')`)).toBe(0);
      expect(await n(`select count(*) as n from feedback where id = '${fb}'`)).toBe(0);
      expect(await n(`select count(*) as n from feedback_items where id = '${fi}'`)).toBe(0);
      expect(await n(`select count(*) as n from educator_reviews where educator_id = '${goneEdu.profile_id}'`)).toBe(0);
      expect(await n(`select count(*) as n from action_reservations where user_id = '${gone.profile_id}'`)).toBe(0);

      // Kept: the live guest and its attempt, the skipped guest, all seeded data, audit and usage records.
      expect(await n(`select count(*) as n from attempts where id = '${liveAttempt}'`)).toBe(1);
      expect(await n(`select count(*) as n from profiles where id = '${held.profile_id}'`)).toBe(1);
      await seededIdsPresent();
      expect(await n('select count(*) as n from attempts where is_synthetic_seed')).toBe(seededAttempts);
      expect(await n('select count(*) as n from feedback_items fi join feedback f on f.id = fi.feedback_id join attempts a on a.id = f.attempt_id where a.is_synthetic_seed')).toBe(seededItems);
      expect(await n('select count(*) as n from audit_log')).toBe(auditBefore);
      const kept = await sql<{ actor_id: string; output_json: unknown }[]>`select actor_id, output_json from audit_log where request_id = ${act.actionId}`;
      expect(kept).toHaveLength(1);
      // Documented: the retained audit row carries the deleted profile's id and the model output.
      expect(kept[0]).toMatchObject({ actor_id: gone.profile_id, output_json: { attempt: 1, ok: true, output: { quote: 'typed text' } } });
      expect(await n(`select count(*) as n from model_usage where action_id = '${act.actionId}' and actor_id = '${gone.profile_id}'`)).toBe(1);

      // Running it again is a no-op.
      expect(await cleanupGuests(sql)).toBe(0);
    });

    it('never deletes a seeded profile, even one with an expired-looking guest row for someone else', async () => {
      await openGuests();
      const g = await mkGuest('learner', 'z');
      await expire(g.profile_id);
      await sql`select cleanup_expired_guests(1000)`;
      await seededIdsPresent();
      expect(await n('select count(*) as n from profiles')).toBe(26);
    });

    it('a new guest sign-in removes expired guests as a side effect, in bounded batches', async () => {
      await openGuests();
      const old = await mkGuest('learner', 'old');
      await expire(old.profile_id);
      const fresh = await mkGuest('learner', 'new');
      expect((await sql<{ profile_id: string }[]>`select profile_id from guest_profiles`).map((r) => r.profile_id)).toEqual([fresh.profile_id]);
      expect(await sql<{ c: number }[]>`select cleanup_expired_guests(0) as c`.then((r) => r[0]!.c)).toBe(0);
    });
  });
});
