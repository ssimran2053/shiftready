// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial; KNOWN_ISSUES C34). Needs a reachable Postgres
// at DATABASE_URL (.env.local) whose user may create roles and set its session role.
// Migration 0006: the app's role, shiftready_app. `owner` is the migrating role; `app` is a connection whose
// session role is shiftready_app, so every statement on it runs with the app's privileges only.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changePassword, changeUsername, createAccount, hashPassword, revokeSessions, signIn, type HashCost } from '@/lib/accounts';
import { acceptNotice, continueAsGuest, loadSession, type Role } from '@/lib/auth';
import { approveHuddle, fakeHuddleClient, generateHuddle, HUDDLE_MODEL, listLearnerHuddles } from '@/lib/huddle';
import { startAttempt } from '@/lib/attempts';
import { JUDGE_ACCOUNTS, provisionJudgeAccounts } from '@/scripts/demo-accounts';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/app-role.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const SCHEMA = `role_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const SECRET = 'db-test-secret-0123456789abcdef-0123456789';
const AS_OF_TEXT = '2026-11-19T18:00:00-08:00';
const ORIGIN = 'https://app.example';
const COST: HashCost = { N: 1024, r: 8, p: 1 };
const PW = 'a long test passphrase 01';
const DENIED = /permission denied/;

/** What shiftready_app may do to each table. A table missing here fails the test: decide, then grant. */
const ALL = ['DELETE', 'INSERT', 'SELECT', 'UPDATE'];
const EXPECTED: Record<string, string[]> = {
  access_limits: ['SELECT'],
  model_prices: ['SELECT'],
  schema_migrations: ['SELECT'],
  audit_log: ['INSERT', 'SELECT'],
  demo_accounts: ['DELETE', 'SELECT'],
  action_reservations: ALL, attempts: ALL, backtest_runs: ALL, chart_lines: ALL, educator_reviews: ALL, feedback: ALL,
  feedback_items: ALL, guest_profiles: ALL, incident_feed_status: ALL, incident_reports: ALL, login_attempts: ALL,
  model_usage: ALL, patients: ALL, preceptor_weekly_digests: ALL, profiles: ALL, reviewer_signoffs: ALL,
  scenario_secrets: ALL, scenarios: ALL, scoring_key_items: ALL, scoring_keys: ALL, unit_warnings: ALL, units: ALL,
  user_sessions: ALL,
};

describe.skipIf(!url)('The app database role (migration 0006)', () => {
  let admin: Sql;
  let owner: Sql;
  let app: Sql;
  const name = (p = 'role') => `${p}_${randomUUID().slice(0, 8)}`;
  const guest = (role: Role, sql: Sql = app) => continueAsGuest(role, { sql, secret: SECRET, existingToken: null, origin: ORIGIN, host: 'app.example', address: null });

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    owner = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(owner);
    await seed(owner, { asOf: new Date(AS_OF_TEXT) });
    await owner`update access_limits set kill_switch = false, daily_budget_microusd = 50000000, total_budget_microusd = 50000000,
                  guest_creates_per_hour = 100000, guest_creates_per_addr_per_hour = 100000, guest_session_hours = 168`;
    await owner`insert into model_prices values (${HUDDLE_MODEL}, 2000000, 10000000) on conflict (model) do nothing`;
    app = postgres(url!, { max: 2, onnotice: () => {}, connection: { search_path: SCHEMA, role: 'shiftready_app' } });
  }, 60_000);

  afterAll(async () => {
    await app?.end({ timeout: 5 });
    await owner?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  it('the app connection really runs as shiftready_app, a role with no login and no ownership', async () => {
    expect((await app<{ r: string }[]>`select current_user as r`)[0]!.r).toBe('shiftready_app');
    const [r] = await owner<{ login: boolean; su: boolean; createrole: boolean; createdb: boolean }[]>`
      select rolcanlogin as login, rolsuper as su, rolcreaterole as createrole, rolcreatedb as createdb from pg_roles where rolname = 'shiftready_app'`;
    expect(r).toMatchObject({ su: false, createrole: false, createdb: false });
    expect(await owner`select 1 from pg_tables where schemaname = ${SCHEMA} and tableowner = 'shiftready_app'`).toHaveLength(0);
    await expect(app.unsafe('create table sneaky (id int)')).rejects.toThrow(DENIED);
    await expect(app.unsafe('alter table profiles add column sneaky int')).rejects.toThrow(/must be owner|permission denied/);
  });

  it('every table has a decided privilege set, and it is exactly what the role holds', async () => {
    const rows = await owner<{ t: string; privs: string[] }[]>`
      select t.tablename as t,
             coalesce((select array_agg(p.privilege_type::text) from information_schema.role_table_grants p
                        where p.table_schema = ${SCHEMA} and p.table_name = t.tablename and p.grantee = 'shiftready_app'), '{}') as privs
        from pg_tables t where t.schemaname = ${SCHEMA} order by 1`;
    expect(rows.map((r) => r.t)).toEqual(Object.keys(EXPECTED).sort());
    for (const r of rows) expect([...r.privs].sort(), r.t).toEqual(EXPECTED[r.t]);
  });

  it('C34: the app role cannot provision or reach the helpers; the owner provisions with signup closed', async () => {
    await owner`update access_limits set account_signup_open = false`;
    const h = await hashPassword(PW, COST);
    await expect(app`select * from provision_demo_account('learner'::user_role, ${name('p')}, ${h})`).rejects.toThrow(DENIED);
    await expect(app`select demo_account_insert(${randomUUID()}, ${name('p')}, ${h})`).rejects.toThrow(DENIED);
    await expect(app`select demo_account_lock(${randomUUID()}, ${h})`).rejects.toThrow(DENIED);
    for (const fn of ['provision_demo_account', 'demo_account_insert', 'demo_account_lock']) {
      const [r] = await owner<{ ok: boolean }[]>`
        select has_function_privilege('shiftready_app', p.oid, 'execute') as ok from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
         where ns.nspname = ${SCHEMA} and p.proname = ${fn}`;
      expect(r!.ok, fn).toBe(false);
    }
    // The public path is closed too, for the app role as for anyone.
    await expect(createAccount({ role: 'learner', username: name('c'), password: PW, addrHash: 'a' }, { sql: app, cost: COST })).rejects.toMatchObject({ code: 'signup_closed' });
    // The operator script, on the owner connection, creates all six; the same script on the app connection cannot.
    const tag = randomUUID().slice(0, 4);
    const accounts = JUDGE_ACCOUNTS.map((a) => ({ ...a, username: `${a.username}_${tag}` }));
    await expect(provisionJudgeAccounts(app, COST, accounts)).rejects.toThrow(DENIED);
    expect(await owner`select 1 from demo_accounts where username_key like ${`%\\_${tag}`}`).toHaveLength(0);
    const made = await provisionJudgeAccounts(owner, COST, accounts);
    expect(made.map((r) => r.status)).toEqual(Array(6).fill('created'));
    // And the app can sign one of them in.
    const first = made[0]!;
    if (first.status !== 'created') throw new Error('unreachable');
    expect((await signIn({ username: first.username, password: first.password, addrHash: 'a' }, { sql: app, cost: COST })).role).toBe('learner');
  });

  it('the app role cannot write credentials, limits, prices, migrations or audit history directly', async () => {
    const g = await guest('learner');
    await expect(app`insert into demo_accounts (profile_id, username, username_key, password_hash) values (${g.profileId}, 'direct', 'direct', 'h')`).rejects.toThrow(DENIED);
    await expect(app`update demo_accounts set password_hash = 'h'`).rejects.toThrow(DENIED);
    await expect(app`update access_limits set account_signup_open = true`).rejects.toThrow(DENIED);
    await expect(app`update access_limits set kill_switch = false, total_budget_microusd = 999999999`).rejects.toThrow(DENIED);
    await expect(app`insert into model_prices values ('x', 1, 1)`).rejects.toThrow(DENIED);
    await expect(app`delete from schema_migrations`).rejects.toThrow(DENIED);
    await expect(app`update audit_log set flow = 'x'`).rejects.toThrow(DENIED);
    await expect(app`delete from audit_log`).rejects.toThrow(DENIED);
    await expect(app`insert into audit_log (flow) values ('app_role_test')`).resolves.toBeDefined();
  });

  it('the credential functions run as the owner with a fixed search path and are closed to PUBLIC', async () => {
    const rows = await owner<{ name: string; definer: boolean; config: string[] | null; acl: string }[]>`
      select p.proname as name, p.prosecdef as definer, p.proconfig as config, p.proacl::text as acl
        from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = ${SCHEMA} and p.proname in ('create_demo_account', 'issue_account_session', 'change_demo_password', 'rename_demo_account') order by 1`;
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      expect(r.definer, r.name).toBe(true);
      expect((r.config ?? []).join(','), r.name).toContain(`search_path=${SCHEMA}`);
      expect(r.acl, r.name).not.toMatch(/[{,]=X/);
      expect(r.acl, r.name).toContain('shiftready_app=X');
    }
    // Everything else stays an invoker function: the app's own privileges apply inside it.
    const others = await owner<{ name: string }[]>`
      select p.proname as name from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = ${SCHEMA} and p.prosecdef`;
    expect(others.map((o) => o.name).sort()).toEqual(rows.map((r) => r.name));
  });

  it('everything the app does for guests and accounts works as the app role', async () => {
    await owner`update access_limits set account_signup_open = true`;
    // An expired guest and an expired account exist, so the cleanup inside create_guest has real rows to delete.
    const oldGuest = await guest('learner', owner);
    const oldAcct = await createAccount({ role: 'learner', username: name('old'), password: PW, addrHash: 'old' }, { sql: owner, cost: COST });
    await owner`update guest_profiles set created_at = now() - interval '3 hours', expires_at = now() - interval '2 hours' where profile_id in (${oldGuest.profileId}, ${oldAcct.profileId})`;

    const g = await guest('learner');
    expect(await owner`select 1 from profiles where id in (${oldGuest.profileId}, ${oldAcct.profileId})`).toHaveLength(0);
    expect((await acceptNotice(app, g.profileId)).version).toBe('typed-4');
    const gs = (await loadSession(app, g.token, 'learner', SECRET))!;
    expect(gs).toMatchObject({ kind: 'guest', noticeAccepted: true });
    const scenarioId = (await app<{ id: string }[]>`select id from scenarios where type = 'handoff' and unit_id = ${gs.unitId} limit 1`)[0]!.id;
    const started = await startAttempt(app, gs, scenarioId);
    expect(started.status).toBe('ok');

    const username = name('acct');
    const a = await createAccount({ role: 'educator', username, password: PW, addrHash: 'a' }, { sql: app, cost: COST });
    expect((await acceptNotice(app, a.profileId)).version).toBe('account-1');
    await expect(signIn({ username, password: 'the wrong password 000', addrHash: 'a' }, { sql: app, cost: COST })).rejects.toMatchObject({ code: 'credentials' });
    const again = await signIn({ username, password: PW, addrHash: 'a' }, { sql: app, cost: COST });
    const renamed = name('new');
    await changeUsername({ profileId: a.profileId, currentPassword: PW, username: renamed, addrHash: 'a' }, { sql: app, cost: COST });
    const fresh = await changePassword({ profileId: a.profileId, currentPassword: PW, newPassword: 'another long passphrase 02', addrHash: 'a' }, { sql: app, cost: COST });
    expect(await loadSession(app, again.token, 'educator', SECRET)).toBeNull();
    const session = (await loadSession(app, fresh.token, 'educator', SECRET))!;
    expect(session).toMatchObject({ kind: 'demo_account', username: renamed, isGuest: true });

    // A huddle through the real library with the stand-in client: reservation, usage, audit, draft, approval.
    const env = { DEMO_AS_OF: AS_OF_TEXT, MODEL_KILL_SWITCH: 'false', ANTHROPIC_API_KEY: '' };
    const alertId = (await app<{ id: string }[]>`select id from unit_warnings where unit_id = ${session.unitId} and level = 'alert' order by as_of desc limit 1`)[0]!.id;
    const deps = { env, client: (_m: unknown, cues: Parameters<typeof fakeHuddleClient>[1]) => fakeHuddleClient('fake_ok', cues), log: () => {} };
    const r = await generateHuddle(app, session, alertId, deps);
    if (r.status !== 'draft') throw new Error(`expected a draft, got ${JSON.stringify(r).slice(0, 200)}`);
    const approved = await approveHuddle(app, session, { huddleId: r.huddle.huddleId, revision: r.huddle.revision, confirmed: true }, { env, log: () => {} });
    expect(approved).toMatchObject({ status: 'approved_published', audience: 'private' });
    expect(await listLearnerHuddles(app, gs, { env, log: () => {} })).toEqual([]);

    expect(await revokeSessions(app, [fresh.token])).toBe(1);
    expect(await loadSession(app, fresh.token, 'educator', SECRET)).toBeNull();
  }, 60_000);
});
