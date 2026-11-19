// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Server-only: password hashing and the
// account database calls. The browser form imports lib/account-rules.ts, never this file.
//
// A demo account is a private guest profile with a username and a password (migration 0005). Emails are
// not verified and there is no recovery. Locking, limits and expiry are decided in SQL so they hold across
// concurrent requests and application instances:
// - begin_login_attempt records an attempt BEFORE the password is checked (username lock, then address lock).
// - issue_account_session, change_demo_password and rename_demo_account lock the account row and recheck
//   the hash that was just verified, so a sign-in racing a password change cannot leave a usable session.

import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import {
  ACCOUNT_SESSION_SECONDS,
  LOGIN_LIMIT_PER_ADDRESS,
  LOGIN_LIMIT_PER_USERNAME,
  LOGIN_WINDOW_SECONDS,
  PASSWORD_MAX,
  PASSWORD_MESSAGE,
  USERNAME_MESSAGE,
  passwordProblems,
  usernameProblems,
} from '@/lib/account-rules';
import { ACCOUNT_TOKEN_PREFIX, sessionTokenHash, type Role } from '@/lib/auth';
import type { Sql } from '@/lib/db';

if (typeof window !== 'undefined') throw new Error('lib/accounts.ts is server-only.');

export type AccountErrorCode =
  | 'validation'
  | 'username_taken'
  | 'signup_closed'
  | 'signup_limit'
  | 'credentials'
  | 'throttled'
  | 'not_account';

export class AccountError extends Error {
  constructor(
    public readonly code: AccountErrorCode,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** scrypt cost. N=2^15, r=8, p=3 needs about 32 MB per hash. Tests may pass a smaller cost. */
export type HashCost = { N: number; r: number; p: number };
export const DEFAULT_COST: HashCost = { N: 32768, r: 8, p: 3 };
const KEY_BYTES = 32;
const SALT_BYTES = 16;

function scrypt(password: string, salt: Buffer, cost: HashCost): Promise<Buffer> {
  const options: ScryptOptions = { N: cost.N, r: cost.r, p: cost.p, maxmem: 256 * cost.N * cost.r };
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize('NFKC'), salt, KEY_BYTES, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** `scrypt$N$r$p$salt$key`, salt and key in base64url. */
export async function hashPassword(password: string, cost: HashCost = DEFAULT_COST): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, cost);
  return `scrypt$${cost.N}$${cost.r}$${cost.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

/** Never throws: a malformed stored value is simply not a match. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (![N, r, p].every((n) => Number.isSafeInteger(n) && n > 0) || N > 1 << 20 || r > 32 || p > 16) return false;
  if (password.length > PASSWORD_MAX) return false;
  try {
    const want = Buffer.from(parts[5]!, 'base64url');
    const got = await scrypt(password, Buffer.from(parts[4]!, 'base64url'), { N, r, p });
    return want.length === got.length && timingSafeEqual(want, got);
  } catch {
    return false;
  }
}

/** Checked for an unknown username, so a missing account costs the same time as a wrong password. */
const dummyHashes = new Map<string, Promise<string>>();
function dummyHash(cost: HashCost): Promise<string> {
  const k = `${cost.N}:${cost.r}:${cost.p}`;
  let h = dummyHashes.get(k);
  if (!h) {
    h = hashPassword(randomBytes(24).toString('base64url'), cost);
    dummyHashes.set(k, h);
  }
  return h;
}

export const newAccountToken = () => `${ACCOUNT_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;

/** The key used for uniqueness and for throttling. Bounded, so a huge input cannot become a huge key. */
export const usernameKey = (username: string) => username.trim().toLowerCase().slice(0, 64);

const dbMessage = (err: unknown) => (err instanceof Error ? err.message : '');
function asAccountError(err: unknown): unknown {
  const m = dbMessage(err);
  if (m.includes('username_taken')) return new AccountError('username_taken');
  if (m.includes('signup_closed') || m.includes('guest_closed')) return new AccountError('signup_closed');
  if (m.includes('guest_limit')) return new AccountError('signup_limit');
  if (m.includes('login_throttled')) return new AccountError('throttled');
  if (m.includes('password_changed') || m.includes('account_expired') || m.includes('account_gone')) return new AccountError('credentials');
  if (m.includes('invalid_account') || m.includes('invalid_login')) return new AccountError('validation');
  return err;
}

function checkRules(username: string, password: string): void {
  const u = usernameProblems(username);
  if (u.length > 0) throw new AccountError('validation', USERNAME_MESSAGE[u[0]!]);
  const p = passwordProblems(password, username);
  if (p.length > 0) throw new AccountError('validation', PASSWORD_MESSAGE[p[0]!]);
}

export type AccountSession = { profileId: string; role: Role; token: string; expiresAt: Date };
type Deps = { sql: Sql; cost?: HashCost };

async function issue(sql: Sql, profileId: string, verifiedHash: string, attemptId: string | null): Promise<{ token: string; expiresAt: Date }> {
  const token = newAccountToken();
  try {
    const expiresAt = await sql.begin(async (tx) => {
      const rows = await tx<{ exp: Date }[]>`
        select issue_account_session(${profileId}, ${verifiedHash}, ${sessionTokenHash(token)}, ${ACCOUNT_SESSION_SECONDS}) as exp`;
      if (attemptId) await tx`select clear_login_attempt(${attemptId})`;
      return rows[0]!.exp;
    });
    return { token, expiresAt };
  } catch (err) {
    throw asAccountError(err);
  }
}

/**
 * Public registration. Cheap checks (rules, open signup, a free name) come before any hashing. The database
 * function decides again under its own lock, applies the guest creation limits and fixes the unit to 4-West.
 */
export async function createAccount(
  input: { role: Role; username: string; password: string; addrHash: string },
  deps: Deps,
): Promise<AccountSession> {
  if (input.role !== 'learner' && input.role !== 'educator') throw new AccountError('validation');
  checkRules(input.username, input.password);
  const { sql } = deps;
  const [pre] = await sql<{ open: boolean; taken: boolean }[]>`
    select coalesce((select account_signup_open from access_limits), false) as open,
           exists (select 1 from demo_accounts where username_key = ${usernameKey(input.username)}) as taken`;
  if (!pre?.open) throw new AccountError('signup_closed');
  if (pre.taken) throw new AccountError('username_taken');
  const hash = await hashPassword(input.password, deps.cost);
  let profileId: string;
  try {
    const rows = await sql<{ profile_id: string }[]>`
      select profile_id from create_demo_account(${input.role}::user_role, ${input.addrHash}, ${input.username}, ${hash})`;
    profileId = rows[0]!.profile_id;
  } catch (err) {
    throw asAccountError(err);
  }
  const s = await issue(sql, profileId, hash, null);
  return { profileId, role: input.role, ...s };
}

/**
 * Sign-in. Every failure is the same 'credentials' error: unknown name, wrong password, expired account,
 * or a password changed while this request was checking the old one. Only 'throttled' differs.
 */
export async function signIn(input: { username: string; password: string; addrHash: string }, deps: Deps): Promise<AccountSession> {
  const { sql } = deps;
  const key = usernameKey(typeof input.username === 'string' ? input.username : '');
  const password = typeof input.password === 'string' ? input.password : '';
  let attemptId: string;
  try {
    const rows = await sql<{ id: string }[]>`
      select begin_login_attempt(${key}, ${input.addrHash}, ${LOGIN_LIMIT_PER_USERNAME}, ${LOGIN_LIMIT_PER_ADDRESS}, ${LOGIN_WINDOW_SECONDS}) as id`;
    attemptId = rows[0]!.id;
  } catch (err) {
    throw asAccountError(err);
  }
  const [row] = await sql<{ profile_id: string; password_hash: string; role: Role; live: boolean }[]>`
    select a.profile_id, a.password_hash, p.role, (g.expires_at > now()) as live
      from demo_accounts a
      join profiles p on p.id = a.profile_id
      join guest_profiles g on g.profile_id = a.profile_id
     where a.username_key = ${key}`;
  const ok = await verifyPassword(password, row?.password_hash ?? (await dummyHash(deps.cost ?? DEFAULT_COST)));
  if (!row || !ok || !row.live || (row.role !== 'learner' && row.role !== 'educator')) throw new AccountError('credentials');
  const s = await issue(sql, row.profile_id, row.password_hash, attemptId);
  return { profileId: row.profile_id, role: row.role, ...s };
}

/** The account's stored hash, after the current password was verified against it. Counts as a sign-in attempt. */
async function verifyCurrent(sql: Sql, profileId: string, current: string, addrHash: string): Promise<{ hash: string; username: string }> {
  const [row] = await sql<{ username: string; username_key: string; password_hash: string }[]>`
    select username, username_key, password_hash from demo_accounts where profile_id = ${profileId}`;
  if (!row) throw new AccountError('not_account');
  let attemptId: string;
  try {
    const rows = await sql<{ id: string }[]>`
      select begin_login_attempt(${row.username_key}, ${addrHash}, ${LOGIN_LIMIT_PER_USERNAME}, ${LOGIN_LIMIT_PER_ADDRESS}, ${LOGIN_WINDOW_SECONDS}) as id`;
    attemptId = rows[0]!.id;
  } catch (err) {
    throw asAccountError(err);
  }
  if (!(await verifyPassword(typeof current === 'string' ? current : '', row.password_hash))) throw new AccountError('credentials');
  await sql`select clear_login_attempt(${attemptId})`;
  return { hash: row.password_hash, username: row.username };
}

/** Rename. Needs the current password. The unique key decides, also under a race. */
export async function changeUsername(
  input: { profileId: string; currentPassword: string; username: string; addrHash: string },
  deps: Deps,
): Promise<{ username: string }> {
  const u = usernameProblems(input.username);
  if (u.length > 0) throw new AccountError('validation', USERNAME_MESSAGE[u[0]!]);
  const cur = await verifyCurrent(deps.sql, input.profileId, input.currentPassword, input.addrHash);
  // The rule is "the password must not contain the username". The password is known here, so a NEW
  // username that appears inside it is refused, the same as at sign-up.
  if (passwordProblems(input.currentPassword, input.username).includes('contains_username')) {
    throw new AccountError('validation', 'That username is part of your password. Choose another username.');
  }
  try {
    await deps.sql`select rename_demo_account(${input.profileId}, ${cur.hash}, ${input.username})`;
  } catch (err) {
    throw asAccountError(err);
  }
  return { username: input.username };
}

/**
 * Password change. Needs the current password. Every session of the account is revoked in the same
 * transaction, and the caller gets one new session in place of the one it used.
 */
export async function changePassword(
  input: { profileId: string; currentPassword: string; newPassword: string; addrHash: string },
  deps: Deps,
): Promise<{ token: string; expiresAt: Date }> {
  const cur = await verifyCurrent(deps.sql, input.profileId, input.currentPassword, input.addrHash);
  const p = passwordProblems(input.newPassword, cur.username);
  if (p.length > 0) throw new AccountError('validation', PASSWORD_MESSAGE[p[0]!]);
  if (input.newPassword === input.currentPassword) throw new AccountError('validation', 'The new password must differ from the current one.');
  const next = await hashPassword(input.newPassword, deps.cost);
  const token = newAccountToken();
  try {
    const rows = await deps.sql<{ exp: Date }[]>`
      select change_demo_password(${input.profileId}, ${cur.hash}, ${next}, ${sessionTokenHash(token)}, ${ACCOUNT_SESSION_SECONDS}) as exp`;
    return { token, expiresAt: rows[0]!.exp };
  } catch (err) {
    throw asAccountError(err);
  }
}

/** Revokes account sessions by token. A signed guest cookie has no server-side row: clearing the cookie is all there is. */
export async function revokeSessions(sql: Sql, tokens: readonly string[]): Promise<number> {
  const hashes = tokens.filter((t) => t.startsWith(ACCOUNT_TOKEN_PREFIX)).map(sessionTokenHash);
  if (hashes.length === 0) return 0;
  let n = 0;
  for (const h of hashes) n += (await sql`delete from user_sessions where token_hash = ${h} returning token_hash`).length;
  return n;
}
