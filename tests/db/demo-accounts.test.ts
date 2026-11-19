// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Runs in a throwaway schema: migrations, seed, then accounts, sessions, throttling, races and cleanup.
// Passwords here are test strings. Hashing uses a small cost so the file stays fast; the default cost is checked once.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCOUNT_SESSION_SECONDS, LOGIN_LIMIT_PER_ADDRESS, LOGIN_LIMIT_PER_USERNAME, SIGN_IN_FAILED, USERNAME_TAKEN, ACCOUNT_ONLY } from '@/lib/account-rules';
import { accountDeps, passwordHandler, passwordOptions, signinHandler, signinOptions, signoutHandler, signoutOptions, signupHandler, signupOptions, usernameHandler, usernameOptions } from '@/lib/account-routes';
import { AccountError, changePassword, changeUsername, createAccount, DEFAULT_COST, hashPassword, newAccountToken, revokeSessions, signIn, verifyPassword, type HashCost } from '@/lib/accounts';
import { createApi, type ApiDeps } from '@/lib/api';
import { acceptNotice, ACCOUNT_NOTICE_VERSION, continueAsGuest, loadSession, NOTICE_VERSION, sessionKind, sessionTokenHash, signSession, type Role } from '@/lib/auth';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { generatePassword, JUDGE_ACCOUNTS, provisionJudgeAccounts } from '@/scripts/demo-accounts';
import { seed } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/demo-accounts.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const SCHEMA = `acct_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const SECRET = 'db-test-secret-0123456789abcdef-0123456789';
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const ORIGIN = 'https://app.example';
const COST: HashCost = { N: 1024, r: 8, p: 1 };
const PW = 'a long test passphrase 01';
const PW2 = 'another long passphrase 02';
const DAY = 86_400_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: unknown) => (e instanceof AccountError ? e.code : `other:${String(e)}`));
let seq = 0;
const name = (prefix = 'user') => `${prefix}${(seq += 1)}_${randomUUID().slice(0, 6)}`;

describe.skipIf(!url)('Demo accounts (migration 0005, lib/accounts, lib/account-routes, lib/auth)', () => {
  let admin: Sql;
  let sql: Sql;
  let pool: Sql;
  let scenarioId = '';

  const deps = () => ({ sql, cost: COST });
  const open = (on: boolean) => sql`
    update access_limits set account_signup_open = ${on}, guest_creates_per_hour = 100000,
           guest_creates_per_addr_per_hour = 100000, guest_session_hours = 168`;
  const mk = async (role: Role = 'learner', username = name(), password = PW) =>
    ({ username, password, ...(await createAccount({ role, username, password, addrHash: `addr-${randomUUID()}` }, deps())) });
  const expiry = async (profileId: string) =>
    (await sql<{ expires_at: Date }[]>`select expires_at from guest_profiles where profile_id = ${profileId}`)[0]!.expires_at;
  const n = async (query: string) => Number((await sql.unsafe<{ n: string }[]>(query))[0]!.n);
  const guest = async (role: Role = 'learner') =>
    continueAsGuest(role, { sql, secret: SECRET, existingToken: null, origin: ORIGIN, host: 'app.example', address: null });

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    pool = postgres(url!, { max: 20, onnotice: () => {}, connection: { search_path: SCHEMA, statement_timeout: 30_000 } });
    await migrate(sql);
    await seed(sql, { asOf: AS_OF });
    scenarioId = (await sql<{ id: string }[]>`select id from scenarios limit 1`)[0]!.id;
    accountDeps.cost = COST;
    accountDeps.secret = () => SECRET;
    accountDeps.env = () => ({});
  }, 60_000);

  afterAll(async () => {
    await pool?.end({ timeout: 5 });
    await sql?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  beforeEach(async () => {
    await open(true);
    await sql`delete from login_attempts`;
  });

  describe('password hashing', () => {
    it('verifies its own hash, refuses a wrong password and a malformed value, and never stores the password', async () => {
      const h = await hashPassword(PW, COST);
      expect(h).toMatch(/^scrypt\$1024\$8\$1\$/);
      expect(h).not.toContain(PW);
      expect(await verifyPassword(PW, h)).toBe(true);
      expect(await verifyPassword(`${PW}x`, h)).toBe(false);
      expect(await verifyPassword(PW, 'not-a-hash')).toBe(false);
      expect(await hashPassword(PW, COST)).not.toBe(h);
    });
    it('the default cost produces a hash that verifies', async () => {
      const h = await hashPassword(PW);
      expect(h.startsWith(`scrypt$${DEFAULT_COST.N}$${DEFAULT_COST.r}$${DEFAULT_COST.p}$`)).toBe(true);
      expect(await verifyPassword(PW, h)).toBe(true);
    });
  });

  describe('registration', () => {
    it('ships closed: a fresh migration refuses public signup, and existing accounts still sign in', async () => {
      const a = await mk();
      await open(false);
      expect(await code(createAccount({ role: 'learner', username: name(), password: PW, addrHash: 'a' }, deps()))).toBe('signup_closed');
      await expect(sql`select * from create_demo_account('learner'::user_role, 'a', ${name()}, 'h')`).rejects.toThrow(/signup_closed/);
      expect((await signIn({ username: a.username, password: PW, addrHash: 'a' }, deps())).profileId).toBe(a.profileId);
      const cols = await sql<{ c: string; d: string }[]>`
        select column_name as c, column_default as d from information_schema.columns
         where table_schema = ${SCHEMA} and table_name = 'access_limits' and column_name in ('account_signup_open', 'account_days') order by 1`;
      expect(cols).toEqual([{ c: 'account_days', d: '60' }, { c: 'account_signup_open', d: 'false' }]);
    });

    it('creates a private profile on 4-West with a 60-day life, the username as its name, and a working session', async () => {
      const a = await mk('educator');
      const s = (await loadSession(sql, a.token, 'educator', SECRET))!;
      expect(s).toMatchObject({ profileId: a.profileId, role: 'educator', isGuest: true, kind: 'demo_account', username: a.username, noticeAccepted: false });
      expect(sessionKind(s)).toBe('demo_account');
      const days = ((await expiry(a.profileId)).getTime() - Date.now()) / DAY;
      expect(days).toBeGreaterThan(59.9);
      expect(days).toBeLessThan(60.1);
      const [p] = await sql<{ display_name: string; unit: string; is_synthetic: boolean }[]>`
        select p.display_name, u.name as unit, p.is_synthetic from profiles p join units u on u.id = p.unit_id where p.id = ${a.profileId}`;
      expect(p).toEqual({ display_name: a.username, unit: '4-West Med-Surg', is_synthetic: true });
      const [row] = await sql<{ password_hash: string }[]>`select password_hash from demo_accounts where profile_id = ${a.profileId}`;
      expect(row!.password_hash).not.toContain(PW);
      expect(a.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(ACCOUNT_SESSION_SECONDS * 1000);
    });

    it('refuses a taken username whatever its case, at signup and at rename', async () => {
      const a = await mk('learner', name('Taken'));
      expect(await code(mk('learner', a.username.toUpperCase()))).toBe('username_taken');
      expect(await code(mk('educator', a.username.toLowerCase()))).toBe('username_taken');
      const b = await mk();
      expect(await code(changeUsername({ profileId: b.profileId, currentPassword: PW, username: a.username.toLowerCase(), addrHash: 'x' }, deps()))).toBe('username_taken');
      await expect(sql`select * from create_demo_account('learner'::user_role, 'a', ${a.username.toLowerCase()}, 'h')`).rejects.toThrow(/username_taken/);
      await expect(sql`insert into demo_accounts (profile_id, username, username_key, password_hash) values (${b.profileId}, 'Mixed', 'Mixed', 'h')`).rejects.toThrow();
    });

    it('applies the username and password rules before anything is stored', async () => {
      const before = await n('select count(*) as n from demo_accounts');
      for (const [u, p] of [
        ['ab', PW],
        ['has space', PW],
        ['x'.repeat(21), PW],
        [name(), 'Sh0rt!x'],
        [name(), 'onlylowercaseletters'],
        [name(), '1234567890123'],
        [name(), 'Password123'],
        [name(), 'aaaa1111aaaa'],
        ['judgename', 'my judgename is long enough'],
        [name(), 'x'.repeat(129)],
      ] as const) {
        expect(await code(mk('learner', u, p)), `${u} / ${p.slice(0, 20)}`).toBe('validation');
      }
      expect(await n('select count(*) as n from demo_accounts')).toBe(before);
      // Any two types, in any order, at the minimum length: digit then lowercase; special then uppercase.
      for (const p of ['7seven77', '!!GOODPW', 'spaces and paste are fine', 'Xy9$mixed']) expect((await mk('learner', name(), p)).profileId, p).toBeTruthy();
    });

    it('counts against the guest creation limits', async () => {
      await sql`update access_limits set guest_creates_per_addr_per_hour = 1`;
      const addrHash = `addr-${randomUUID()}`;
      await createAccount({ role: 'learner', username: name(), password: PW, addrHash }, deps());
      expect(await code(createAccount({ role: 'learner', username: name(), password: PW, addrHash }, deps()))).toBe('signup_limit');
    });
  });

  describe('operator provisioning', () => {
    it('works while public signup is closed, and a rerun leaves the existing password intact', async () => {
      await open(false);
      const names = ['learner1', 'learner2', 'learner3', 'educator1', 'educator2', 'educator3'].map((x) => `${x}_${randomUUID().slice(0, 4)}`);
      const hashes: string[] = [];
      for (const u of names) {
        const h = await hashPassword(`${PW} ${u}`, COST);
        hashes.push(h);
        const role = u.startsWith('learner') ? 'learner' : 'educator';
        const [r] = await sql<{ profile_id: string }[]>`select profile_id from provision_demo_account(${role}::user_role, ${u}, ${h})`;
        expect(r!.profile_id).toBeTruthy();
      }
      expect((await signIn({ username: names[3]!, password: `${PW} ${names[3]}`, addrHash: 'op' }, deps())).role).toBe('educator');
      const other = await hashPassword('a different password 99', COST);
      await expect(sql`select * from provision_demo_account('learner'::user_role, ${names[0]!.toUpperCase()}, ${other})`).rejects.toThrow(/username_taken/);
      const [kept] = await sql<{ password_hash: string }[]>`select password_hash from demo_accounts where username_key = ${names[0]!.toLowerCase()}`;
      expect(kept!.password_hash).toBe(hashes[0]);
    });

    it('the operator script creates six accounts with signup closed, reports a rerun as existing, and flags a collision', async () => {
      await open(true);
      const tag = randomUUID().slice(0, 4);
      const accounts = JUDGE_ACCOUNTS.map((a) => ({ ...a, username: `${a.username}_${tag}` }));
      // A visitor registers one reserved name before the operator runs the script.
      const squatter = await mk('learner', accounts[3]!.username);
      await open(false);
      const first = await provisionJudgeAccounts(sql, COST, accounts);
      expect(first.map((r) => r.status)).toEqual(['created', 'created', 'created', 'collision', 'created', 'created']);
      expect(JSON.stringify(first[3])).not.toContain('password');
      const made = first.filter((r) => r.status === 'created');
      expect(new Set(made.map((r) => (r.status === 'created' ? r.password : ''))).size).toBe(5);
      for (const r of made) {
        if (r.status !== 'created') continue;
        expect((await signIn({ username: r.username, password: r.password, addrHash: `op-${r.username}` }, deps())).role).toBe(r.role);
      }
      const hashes = async () => (await sql<{ h: string }[]>`select password_hash as h from demo_accounts where username_key like ${`%\\_${tag}`} order by username_key`).map((r) => r.h);
      const before = await hashes();
      const second = await provisionJudgeAccounts(sql, COST, accounts);
      expect(second.map((r) => r.status)).toEqual(['exists', 'exists', 'exists', 'collision', 'exists', 'exists']);
      expect(JSON.stringify(second)).not.toContain('password');
      expect(await hashes()).toEqual(before);
      // The visitor's own account is untouched and still theirs.
      expect((await signIn({ username: squatter.username, password: PW, addrHash: 'sq' }, deps())).profileId).toBe(squatter.profileId);
      const p = generatePassword('learner1');
      expect(p).toMatch(/^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/);
    });

    it('PUBLIC holds no execute privilege on provision_demo_account, and no caller flag opens it', async () => {
      const [r] = await sql<{ acl: string | null; args: string }[]>`
        select p.proacl::text as acl, pg_get_function_identity_arguments(p.oid) as args
          from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
         where ns.nspname = ${SCHEMA} and p.proname = 'provision_demo_account'`;
      expect(r!.acl).not.toBeNull();
      expect(r!.acl).not.toMatch(/[{,]=X/);
      expect(r!.args).toBe('p_role user_role, p_username text, p_password_hash text');
      const pub = await sql<{ args: string }[]>`
        select pg_get_function_identity_arguments(p.oid) as args from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
         where ns.nspname = ${SCHEMA} and p.proname = 'create_demo_account'`;
      expect(pub[0]!.args).not.toMatch(/bool/);
    });
  });

  describe('sessions and identity', () => {
    it('a signed cookie never authenticates a demo account; an account token loads only as its own role', async () => {
      const a = await mk('learner');
      const legacy = signSession({ profileId: a.profileId, role: 'learner', expiresAt: new Date(Date.now() + DAY) }, SECRET);
      expect(await loadSession(sql, legacy, 'learner', SECRET)).toBeNull();
      expect(await loadSession(sql, a.token, 'educator', SECRET)).toBeNull();
      expect(await loadSession(sql, newAccountToken(), 'learner', SECRET)).toBeNull();
      expect((await loadSession(sql, a.token, 'learner', SECRET))!.kind).toBe('demo_account');
    });

    it('guests and seeded non-guest profiles keep their signed cookies and their meaning', async () => {
      const g = await guest('educator');
      const gs = (await loadSession(sql, g.token, 'educator', SECRET))!;
      expect(gs).toMatchObject({ isGuest: true, kind: 'guest', username: null });
      const id = randomUUID();
      await sql`insert into profiles (id, display_name, role, unit_id) select ${id}, 'Member educator', 'educator', id from units where name = '4-West Med-Surg'`;
      const ms = (await loadSession(sql, signSession({ profileId: id, role: 'educator', expiresAt: new Date(Date.now() + DAY) }, SECRET), 'educator', SECRET))!;
      expect(ms).toMatchObject({ isGuest: false, kind: 'member', username: null });
    });

    it('an expired session and an expired account are refused, and an expired account stays expired at sign-in', async () => {
      const a = await mk();
      await sql`update user_sessions set expires_at = now() - interval '1 minute' where profile_id = ${a.profileId}`;
      expect(await loadSession(sql, a.token, 'learner', SECRET)).toBeNull();
      const b = await mk();
      await sql`update guest_profiles set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours' where profile_id = ${b.profileId}`;
      expect(await loadSession(sql, b.token, 'learner', SECRET)).toBeNull();
      expect(await code(signIn({ username: b.username, password: PW, addrHash: 'x' }, deps()))).toBe('credentials');
      expect((await expiry(b.profileId)).getTime()).toBeLessThan(Date.now());
      await expect(sql`select issue_account_session(${b.profileId}, (select password_hash from demo_accounts where profile_id = ${b.profileId}), 'tok', 60)`).rejects.toThrow(/account_expired/);
    });

    it('only a successful sign-in extends the 60 days', async () => {
      const a = await mk();
      await sql`update guest_profiles set expires_at = now() + interval '1 day' where profile_id = ${a.profileId}`;
      expect(await code(signIn({ username: a.username, password: 'the wrong password 000', addrHash: 'x' }, deps()))).toBe('credentials');
      expect(await code(signIn({ username: name('nobody'), password: PW, addrHash: 'x' }, deps()))).toBe('credentials');
      expect(((await expiry(a.profileId)).getTime() - Date.now()) / DAY).toBeLessThan(1.1);
      await signIn({ username: a.username.toUpperCase(), password: PW, addrHash: 'x' }, deps());
      expect(((await expiry(a.profileId)).getTime() - Date.now()) / DAY).toBeGreaterThan(59.9);
      expect(await n('select count(*) as n from login_attempts')).toBe(2);
    });

    it('records the account notice version for an account and the guest version for a guest', async () => {
      const a = await mk();
      expect((await acceptNotice(sql, a.profileId)).version).toBe(ACCOUNT_NOTICE_VERSION);
      expect((await loadSession(sql, a.token, 'learner', SECRET))!.noticeAccepted).toBe(true);
      const g = await guest();
      expect((await acceptNotice(sql, g.profileId)).version).toBe(NOTICE_VERSION);
      expect((await loadSession(sql, g.token, 'learner', SECRET))!.noticeAccepted).toBe(true);
    });

    it('the guest button reuses a plain guest and never a signed-in demo account of the same role', async () => {
      const a = await mk('learner');
      const viaAccount = await continueAsGuest('learner', { sql, secret: SECRET, existingToken: a.token, origin: ORIGIN, host: 'app.example', address: null });
      expect(viaAccount.reused).toBe(false);
      expect(viaAccount.profileId).not.toBe(a.profileId);
      expect((await loadSession(sql, viaAccount.token, 'learner', SECRET))!.kind).toBe('guest');
      const again = await continueAsGuest('learner', { sql, secret: SECRET, existingToken: viaAccount.token, origin: ORIGIN, host: 'app.example', address: null });
      expect(again).toMatchObject({ reused: true, profileId: viaAccount.profileId });
    });

    it('C35: a successful switch to guest revokes the displaced account session; a failed switch leaves it signed in', async () => {
      const a = await mk('educator');
      const other = await signIn({ username: a.username, password: PW, addrHash: 'c35' }, deps());
      const press = () => continueAsGuest('educator', { sql, secret: SECRET, existingToken: a.token, origin: ORIGIN, host: 'app.example', address: null });

      // Failed switch: the creation limit is reached, or guest access is closed. Nothing is revoked.
      await sql`update access_limits set guest_creates_per_hour = 0`;
      await expect(press()).rejects.toMatchObject({ code: 'guest_closed' });
      expect((await loadSession(sql, a.token, 'educator', SECRET))!.profileId).toBe(a.profileId);
      // One guest from this address already exists in the hour, then the per-address limit is set to 1.
      await sql`update access_limits set guest_creates_per_hour = 100000`;
      await guest('learner');
      await sql`update access_limits set guest_creates_per_addr_per_hour = 1`;
      await expect(press()).rejects.toMatchObject({ code: 'guest_limit' });
      expect((await loadSession(sql, a.token, 'educator', SECRET))!.profileId).toBe(a.profileId);
      await expect(continueAsGuest('educator', { sql, secret: SECRET, existingToken: a.token, origin: 'https://evil.example', host: 'app.example', address: null })).rejects.toMatchObject({ code: 'forbidden' });
      expect((await loadSession(sql, a.token, 'educator', SECRET))!.profileId).toBe(a.profileId);

      // Successful switch: a replay of the old token is refused. The account's other session is not touched.
      await open(true);
      const g = await press();
      expect(g.reused).toBe(false);
      expect(await loadSession(sql, a.token, 'educator', SECRET)).toBeNull();
      expect(await n(`select count(*) as n from user_sessions where token_hash = '${sessionTokenHash(a.token)}'`)).toBe(0);
      expect((await loadSession(sql, other.token, 'educator', SECRET))!.profileId).toBe(a.profileId);
      expect((await loadSession(sql, g.token, 'educator', SECRET))!.kind).toBe('guest');
      // The account itself is intact: its owner can sign in again.
      expect((await signIn({ username: a.username, password: PW, addrHash: 'c35' }, deps())).profileId).toBe(a.profileId);
    });
  });

  describe('settings', () => {
    it('rename needs the current password and updates the name everywhere', async () => {
      const a = await mk();
      const next = name('Renamed');
      expect(await code(changeUsername({ profileId: a.profileId, currentPassword: 'not the password 12345', username: next, addrHash: 'x' }, deps()))).toBe('credentials');
      await changeUsername({ profileId: a.profileId, currentPassword: PW, username: next, addrHash: 'x' }, deps());
      expect((await loadSession(sql, a.token, 'learner', SECRET))!.username).toBe(next);
      expect((await sql<{ d: string }[]>`select display_name as d from profiles where id = ${a.profileId}`)[0]!.d).toBe(next);
      expect(await code(signIn({ username: a.username, password: PW, addrHash: 'x' }, deps()))).toBe('credentials');
      expect((await signIn({ username: next, password: PW, addrHash: 'x' }, deps())).profileId).toBe(a.profileId);
    });

    it('a password change needs the current password, revokes every other session and rotates the current one', async () => {
      const a = await mk();
      const other = await signIn({ username: a.username, password: PW, addrHash: 'x' }, deps());
      expect(await code(changePassword({ profileId: a.profileId, currentPassword: 'not the password 12345', newPassword: PW2, addrHash: 'x' }, deps()))).toBe('credentials');
      expect(await code(changePassword({ profileId: a.profileId, currentPassword: PW, newPassword: 'Sh0rt!x', addrHash: 'x' }, deps()))).toBe('validation');
      expect(await code(changePassword({ profileId: a.profileId, currentPassword: PW, newPassword: PW, addrHash: 'x' }, deps()))).toBe('validation');
      const fresh = await changePassword({ profileId: a.profileId, currentPassword: PW, newPassword: PW2, addrHash: 'x' }, deps());
      expect(await loadSession(sql, a.token, 'learner', SECRET)).toBeNull();
      expect(await loadSession(sql, other.token, 'learner', SECRET)).toBeNull();
      expect((await loadSession(sql, fresh.token, 'learner', SECRET))!.profileId).toBe(a.profileId);
      expect(await n(`select count(*) as n from user_sessions where profile_id = '${a.profileId}'`)).toBe(1);
      expect(await code(signIn({ username: a.username, password: PW, addrHash: 'y' }, deps()))).toBe('credentials');
      expect((await signIn({ username: a.username, password: PW2, addrHash: 'y' }, deps())).profileId).toBe(a.profileId);
    });

    it('a guest profile has no credentials to change', async () => {
      const g = await guest();
      expect(await code(changePassword({ profileId: g.profileId, currentPassword: PW, newPassword: PW2, addrHash: 'x' }, deps()))).toBe('not_account');
      expect(await code(changeUsername({ profileId: g.profileId, currentPassword: PW, username: name(), addrHash: 'x' }, deps()))).toBe('not_account');
    });
  });

  describe('sign-in throttle under simultaneous requests', () => {
    it('a burst against one username admits exactly the limit, counting attempts still being verified', async () => {
      const a = await mk();
      const burst = LOGIN_LIMIT_PER_USERNAME + 8;
      const out = await Promise.all(
        Array.from({ length: burst }, (_, i) => code(signIn({ username: a.username, password: 'the wrong password 000', addrHash: `burst-${i}` }, { sql: pool, cost: COST }))),
      );
      expect(out.filter((c) => c === 'credentials')).toHaveLength(LOGIN_LIMIT_PER_USERNAME);
      expect(out.filter((c) => c === 'throttled')).toHaveLength(burst - LOGIN_LIMIT_PER_USERNAME);
      expect(await n(`select count(*) as n from login_attempts where username_key = '${a.username.toLowerCase()}'`)).toBe(LOGIN_LIMIT_PER_USERNAME);
      // The right password is refused too while the limit is reached, and another account is unaffected.
      expect(await code(signIn({ username: a.username, password: PW, addrHash: 'calm' }, deps()))).toBe('throttled');
      const b = await mk();
      expect((await signIn({ username: b.username, password: PW, addrHash: 'calm' }, deps())).profileId).toBe(b.profileId);
    }, 60_000);

    it('a burst from one address against unknown usernames admits exactly the address limit', async () => {
      const burst = LOGIN_LIMIT_PER_ADDRESS + 8;
      const addrHash = `one-addr-${randomUUID()}`;
      const out = await Promise.all(
        Array.from({ length: burst }, () => code(signIn({ username: name('ghost'), password: 'the wrong password 000', addrHash }, { sql: pool, cost: COST }))),
      );
      expect(out.filter((c) => c === 'credentials')).toHaveLength(LOGIN_LIMIT_PER_ADDRESS);
      expect(out.filter((c) => c === 'throttled')).toHaveLength(burst - LOGIN_LIMIT_PER_ADDRESS);
    }, 60_000);

    it('an attempt is recorded before the password is checked, and old attempts are pruned', async () => {
      const key = name('held').toLowerCase();
      const c = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
      try {
        // Nine attempts whose verification has started and not finished: each row was committed before any check.
        for (let i = 0; i < LOGIN_LIMIT_PER_USERNAME - 1; i++) await c`select begin_login_attempt(${key}, ${`in-flight-${i}`}, ${LOGIN_LIMIT_PER_USERNAME}, ${LOGIN_LIMIT_PER_ADDRESS}, 900)`;
        await sql`select begin_login_attempt(${key}, 'tenth', ${LOGIN_LIMIT_PER_USERNAME}, ${LOGIN_LIMIT_PER_ADDRESS}, 900)`;
        await expect(sql`select begin_login_attempt(${key}, 'eleventh', ${LOGIN_LIMIT_PER_USERNAME}, ${LOGIN_LIMIT_PER_ADDRESS}, 900)`).rejects.toThrow(/login_throttled/);
        await sql`update login_attempts set at = now() - interval '16 minutes' where username_key = ${key}`;
        await sql`select begin_login_attempt(${key}, 'later', ${LOGIN_LIMIT_PER_USERNAME}, ${LOGIN_LIMIT_PER_ADDRESS}, 900)`;
        expect(await n(`select count(*) as n from login_attempts where username_key = '${key}'`)).toBe(1);
      } finally {
        await c.end({ timeout: 5 });
      }
    });
  });

  describe('a sign-in racing a password change (two connections, both orders)', () => {
    const blocked = async (pid: number) => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const [r] = await admin<{ w: boolean }[]>`select (wait_event_type = 'Lock') as w from pg_stat_activity where pid = ${pid}`;
        if (r?.w) return;
        await sleep(20);
      }
      throw new Error('The second connection never blocked on the account row: the calls did not overlap.');
    };
    const two = async () => {
      const mkc = () => postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA, statement_timeout: 20_000 } });
      const [x, y] = [mkc(), mkc()];
      const pid = async (c: Sql) => (await c<{ pid: number }[]>`select pg_backend_pid() as pid`)[0]!.pid;
      return { x, y, yPid: await pid(y), end: async () => { await x.end({ timeout: 5 }); await y.end({ timeout: 5 }); } };
    };

    it('password change commits first: the sign-in that verified the old password gets no session', async () => {
      const a = await mk();
      const oldHash = (await sql<{ h: string }[]>`select password_hash as h from demo_accounts where profile_id = ${a.profileId}`)[0]!.h;
      const newHash = await hashPassword(PW2, COST);
      const [changeTok, signTok] = [newAccountToken(), newAccountToken()];
      const { x, y, yPid, end } = await two();
      try {
        let release: () => void = () => {};
        const gate = new Promise<void>((r) => (release = r));
        let started: () => void = () => {};
        const holding = new Promise<void>((r) => (started = r));
        const change = x.begin(async (tx) => {
          await tx`select change_demo_password(${a.profileId}, ${oldHash}, ${newHash}, ${sessionTokenHash(changeTok)}, 600)`;
          started();
          await gate;
        });
        await holding;
        const signin = y`select issue_account_session(${a.profileId}, ${oldHash}, ${sessionTokenHash(signTok)}, 600)`.then(() => 'issued', (e: Error) => e.message);
        await blocked(yPid);
        release();
        await change;
        expect(await signin).toMatch(/password_changed/);
      } finally {
        await end();
      }
      expect(await loadSession(sql, signTok, 'learner', SECRET)).toBeNull();
      expect(await loadSession(sql, a.token, 'learner', SECRET)).toBeNull();
      expect((await loadSession(sql, changeTok, 'learner', SECRET))!.profileId).toBe(a.profileId);
      expect(await n(`select count(*) as n from user_sessions where profile_id = '${a.profileId}'`)).toBe(1);
    });

    it('sign-in commits first: the password change that follows revokes that session', async () => {
      const a = await mk();
      const oldHash = (await sql<{ h: string }[]>`select password_hash as h from demo_accounts where profile_id = ${a.profileId}`)[0]!.h;
      const newHash = await hashPassword(PW2, COST);
      const [changeTok, signTok] = [newAccountToken(), newAccountToken()];
      const { x, y, yPid, end } = await two();
      try {
        let release: () => void = () => {};
        const gate = new Promise<void>((r) => (release = r));
        let started: () => void = () => {};
        const holding = new Promise<void>((r) => (started = r));
        const signin = x.begin(async (tx) => {
          await tx`select issue_account_session(${a.profileId}, ${oldHash}, ${sessionTokenHash(signTok)}, 600)`;
          started();
          await gate;
        });
        await holding;
        const change = y`select change_demo_password(${a.profileId}, ${oldHash}, ${newHash}, ${sessionTokenHash(changeTok)}, 600)`.then(() => 'changed', (e: Error) => e.message);
        await blocked(yPid);
        release();
        await signin;
        expect(await change).toBe('changed');
      } finally {
        await end();
      }
      expect(await loadSession(sql, signTok, 'learner', SECRET)).toBeNull();
      expect((await loadSession(sql, changeTok, 'learner', SECRET))!.profileId).toBe(a.profileId);
      expect(await code(signIn({ username: a.username, password: PW, addrHash: 'r' }, deps()))).toBe('credentials');
    });

    it('through the library: a hash verified before a password change cannot be used after it', async () => {
      const a = await mk();
      const oldHash = (await sql<{ h: string }[]>`select password_hash as h from demo_accounts where profile_id = ${a.profileId}`)[0]!.h;
      await changePassword({ profileId: a.profileId, currentPassword: PW, newPassword: PW2, addrHash: 'x' }, deps());
      await expect(sql`select issue_account_session(${a.profileId}, ${oldHash}, 'late-token', 600)`).rejects.toThrow(/password_changed/);
      await expect(sql`select rename_demo_account(${a.profileId}, ${oldHash}, ${name()})`).rejects.toThrow(/password_changed/);
    });
  });

  describe('lock order (spec review, Nov 18)', () => {
    it('sign-in and cleanup take the guest row first: a sign-in on an expiring account and cleanup do not deadlock', async () => {
      const a = await mk();
      const h = (await sql<{ h: string }[]>`select password_hash as h from demo_accounts where profile_id = ${a.profileId}`)[0]!.h;
      const c = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA, statement_timeout: 20_000 } });
      try {
        let release: () => void = () => {};
        const gate = new Promise<void>((r) => (release = r));
        let started: () => void = () => {};
        const holding = new Promise<void>((r) => (started = r));
        // The sign-in holds its locks; cleanup runs meanwhile and must skip the locked guest, not wait or abort.
        const signin = c.begin(async (tx) => {
          await tx`select issue_account_session(${a.profileId}, ${h}, ${sessionTokenHash(newAccountToken())}, 600)`;
          started();
          await gate;
        });
        await holding;
        await sql`select cleanup_expired_guests(1000)`;
        release();
        await signin;
      } finally {
        await c.end({ timeout: 5 });
      }
      expect(await n(`select count(*) as n from demo_accounts where profile_id = '${a.profileId}'`)).toBe(1);
      const src = (await sql<{ s: string }[]>`select prosrc as s from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = ${SCHEMA} and p.proname = 'demo_account_lock'`)[0]!.s;
      expect(src.indexOf('from guest_profiles')).toBeGreaterThan(-1);
      expect(src.indexOf('from guest_profiles')).toBeLessThan(src.indexOf('from demo_accounts'));
    });

    it('sign-in attempts older than a day are pruned whoever made them', async () => {
      await sql`insert into login_attempts (username_key, addr_hash, at) select 'gone' || i, 'gone-addr' || i, now() - interval '2 days' from generate_series(1, 5) i`;
      await sql`select begin_login_attempt(${name('fresh').toLowerCase()}, 'fresh-addr', 10, 30, 900)`;
      expect(await n(`select count(*) as n from login_attempts where username_key like 'gone%'`)).toBe(0);
    });
  });

  describe('cleanup', () => {
    const expire = (id: string) =>
      sql`update guest_profiles set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours' where profile_id = ${id}`;

    it('removes an expired account with its sessions, credentials and work', async () => {
      const a = await mk();
      await sql`insert into attempts (learner_id, scenario_id, kind, transcript) values (${a.profileId}, ${scenarioId}, 'handoff', 'typed text')`;
      await expire(a.profileId);
      await sql`select cleanup_expired_guests(1000)`;
      for (const t of ['user_sessions', 'demo_accounts', 'guest_profiles', 'attempts']) {
        const col = t === 'attempts' ? 'learner_id' : 'profile_id';
        expect(await n(`select count(*) as n from ${t} where ${col} = '${a.profileId}'`), t).toBe(0);
      }
      expect(await n(`select count(*) as n from profiles where id = '${a.profileId}'`)).toBe(0);
      expect((await mk('learner', a.username)).profileId).not.toBe(a.profileId);
    });

    it('a skipped profile keeps its credentials and sessions, and still cannot sign in', async () => {
      const a = await mk();
      await sql`insert into attempts (learner_id, scenario_id, kind, transcript, is_synthetic_seed) values (${a.profileId}, ${scenarioId}, 'handoff', 'protected', true)`;
      await expire(a.profileId);
      await sql`select cleanup_expired_guests(1000)`;
      expect(await n(`select count(*) as n from demo_accounts where profile_id = '${a.profileId}'`)).toBe(1);
      expect(await n(`select count(*) as n from user_sessions where profile_id = '${a.profileId}'`)).toBe(1);
      expect(await loadSession(sql, a.token, 'learner', SECRET)).toBeNull();
      expect(await code(signIn({ username: a.username, password: PW, addrHash: 'x' }, deps()))).toBe('credentials');
    });

    it('an ordinary guest still gets the guest lifetime and is removed when it ends', async () => {
      const g = await guest();
      const hours = ((await expiry(g.profileId)).getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(167.9);
      expect(hours).toBeLessThan(168.1);
      await expire(g.profileId);
      await sql`select cleanup_expired_guests(1000)`;
      expect(await n(`select count(*) as n from profiles where id = '${g.profileId}'`)).toBe(0);
    });
  });

  describe('routes', () => {
    const api = () => {
      const d: ApiDeps = { sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} };
      return createApi(d);
    };
    const post = (cookie: string, body: unknown, origin = ORIGIN) =>
      new Request(`${ORIGIN}/api/x`, { method: 'POST', headers: { host: 'app.example', origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    /** Applies Set-Cookie headers to a cookie jar the way a browser would. */
    const apply = (jar: Map<string, string>, res: Response) => {
      for (const line of res.headers.getSetCookie()) {
        const [pair] = line.split(';');
        const i = pair!.indexOf('=');
        const [k, v] = [pair!.slice(0, i), pair!.slice(i + 1)];
        if (v === '' || /Max-Age=0/.test(line)) jar.delete(k);
        else jar.set(k, v);
      }
    };
    const header = (jar: Map<string, string>) => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const message = async (res: Response) => ((await res.json()) as { error: { message: string } }).error.message;

    it('a browser holding both guest roles signs in, then out, and ends with no identity; failures change no cookie', async () => {
      const a = await mk('learner');
      const [gl, ge] = [await guest('learner'), await guest('educator')];
      const jar = new Map([['sr_learner', gl.token], ['sr_educator', ge.token]]);

      const bad = await api()(signinOptions, signinHandler)(post(header(jar), { username: a.username, password: 'the wrong password 000' }));
      expect(bad.status).toBe(401);
      expect(await message(bad)).toBe(SIGN_IN_FAILED);
      expect(bad.headers.getSetCookie()).toEqual([]);
      const dup = await api()(signupOptions, signupHandler)(post(header(jar), { role: 'educator', username: a.username, password: PW }));
      expect(dup.status).toBe(409);
      expect(await message(dup)).toBe(USERNAME_TAKEN);
      expect(dup.headers.getSetCookie()).toEqual([]);
      expect((await loadSession(sql, jar.get('sr_learner'), 'learner', SECRET))!.profileId).toBe(gl.profileId);
      expect((await loadSession(sql, jar.get('sr_educator'), 'educator', SECRET))!.profileId).toBe(ge.profileId);

      const ok = await api()(signinOptions, signinHandler)(post(header(jar), { username: a.username, password: PW }));
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({ role: 'learner', next: '/notice?as=learner' });
      apply(jar, ok);
      expect([...jar.keys()]).toEqual(['sr_learner']);
      const token = jar.get('sr_learner')!;
      expect(token.startsWith('s2_')).toBe(true);
      for (const line of ok.headers.getSetCookie()) expect(line).toMatch(/HttpOnly; SameSite=Lax/);
      expect((await loadSession(sql, token, 'learner', SECRET))!.profileId).toBe(a.profileId);

      const out = await api()(signoutOptions, signoutHandler)(post(header(jar), {}));
      expect(out.status).toBe(200);
      expect(await out.json()).toEqual({ next: '/login' });
      apply(jar, out);
      expect(jar.size).toBe(0);
      expect(await loadSession(sql, token, 'learner', SECRET)).toBeNull();
      // The guests were only dropped from this browser: their profiles are untouched.
      expect((await loadSession(sql, gl.token, 'learner', SECRET))!.profileId).toBe(gl.profileId);
    });

    it('C35: signing in as another account revokes the session this browser held; a failed sign-in keeps it', async () => {
      const [a, b] = [await mk('learner'), await mk('educator')];
      const jar = new Map([['sr_learner', a.token]]);
      const bad = await api()(signinOptions, signinHandler)(post(header(jar), { username: b.username, password: 'the wrong password 000' }));
      expect(bad.status).toBe(401);
      expect((await loadSession(sql, a.token, 'learner', SECRET))!.profileId).toBe(a.profileId);
      const ok = await api()(signinOptions, signinHandler)(post(header(jar), { username: b.username, password: PW }));
      expect(ok.status).toBe(200);
      apply(jar, ok);
      expect([...jar.keys()]).toEqual(['sr_educator']);
      expect(await loadSession(sql, a.token, 'learner', SECRET)).toBeNull();
      expect((await loadSession(sql, jar.get('sr_educator'), 'educator', SECRET))!.profileId).toBe(b.profileId);
      // Signup from a signed-in browser displaces that session too.
      const held = jar.get('sr_educator')!;
      const up = await api()(signupOptions, signupHandler)(post(header(jar), { role: 'learner', username: name('third'), password: PW }));
      expect(up.status).toBe(200);
      expect(await loadSession(sql, held, 'educator', SECRET)).toBeNull();
    });

    it('signup signs the new account in; a cross-origin request is refused', async () => {
      const username = name('fresh');
      const res = await api()(signupOptions, signupHandler)(post('', { role: 'educator', username, password: PW }));
      expect(res.status).toBe(200);
      const jar = new Map<string, string>();
      apply(jar, res);
      expect((await loadSession(sql, jar.get('sr_educator'), 'educator', SECRET))!.username).toBe(username);
      const cross = await api()(signinOptions, signinHandler)(post('', { username, password: PW }, 'https://evil.example'));
      expect(cross.status).toBe(403);
      const extra = await api()(signinOptions, signinHandler)(post('', { username, password: PW, role: 'educator' }));
      expect(extra.status).toBe(400);
    });

    it('credential routes need a demo account, the notice and the current password; a guest is refused', async () => {
      const g = await guest('learner');
      await acceptNotice(sql, g.profileId);
      const asGuest = await api()(passwordOptions, passwordHandler)(post(`sr_learner=${g.token}`, { as: 'learner', currentPassword: PW, newPassword: PW2 }));
      expect(asGuest.status).toBe(403);
      expect(await message(asGuest)).toBe(ACCOUNT_ONLY);
      const guestRename = await api()(usernameOptions, usernameHandler)(post(`sr_learner=${g.token}`, { as: 'learner', currentPassword: PW, username: name() }));
      expect(guestRename.status).toBe(403);

      const a = await mk('learner');
      const noNotice = await api()(usernameOptions, usernameHandler)(post(`sr_learner=${a.token}`, { as: 'learner', currentPassword: PW, username: name() }));
      expect(noNotice.status).toBe(403);
      await acceptNotice(sql, a.profileId);
      const wrong = await api()(usernameOptions, usernameHandler)(post(`sr_learner=${a.token}`, { as: 'learner', currentPassword: 'not the password 12345', username: name() }));
      expect(wrong.status).toBe(401);
      const next = name('viaRoute');
      const renamed = await api()(usernameOptions, usernameHandler)(post(`sr_learner=${a.token}`, { as: 'learner', currentPassword: PW, username: next }));
      expect(await renamed.json()).toEqual({ username: next });

      const changed = await api()(passwordOptions, passwordHandler)(post(`sr_learner=${a.token}`, { as: 'learner', currentPassword: PW, newPassword: PW2 }));
      expect(changed.status).toBe(200);
      const jar = new Map([['sr_learner', a.token]]);
      apply(jar, changed);
      expect(jar.get('sr_learner')).not.toBe(a.token);
      expect(await loadSession(sql, a.token, 'learner', SECRET)).toBeNull();
      expect((await loadSession(sql, jar.get('sr_learner'), 'learner', SECRET))!.username).toBe(next);
    });

    it('sign-out with only guest cookies clears them and revokes nothing on the server', async () => {
      const g = await guest('educator');
      expect(await revokeSessions(sql, [g.token])).toBe(0);
      const out = await api()(signoutOptions, signoutHandler)(post(`sr_educator=${g.token}`, {}));
      const jar = new Map([['sr_educator', g.token]]);
      apply(jar, out);
      expect(jar.size).toBe(0);
    });
  });
});
