// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Options and handlers for /api/account/*.
// Logic lives here so it is tested without Next; the route files only bind it to withApi.
//
// Cookies: a SUCCESSFUL account sign-in (or signup) clears both role cookies and sets one, so no other
// identity stays behind in the browser. A failed request sets no cookie: existing guest sessions stay usable.
// Sign-out revokes an account session on the server and clears both cookies. A signed guest cookie has no
// server-side row, so for a guest sign-out only clears the browser's cookies.

import { z } from 'zod';
import {
  ACCOUNT_ONLY,
  CURRENT_PASSWORD_WRONG,
  SIGN_IN_FAILED,
  SIGN_IN_THROTTLED,
  SIGNUP_CLOSED,
  SIGNUP_LIMIT,
  USERNAME_TAKEN,
} from '@/lib/account-rules';
import { AccountError, changePassword, changeUsername, createAccount, revokeSessions, signIn, type HashCost } from '@/lib/accounts';
import { ApiFailure, type ApiContext, type ApiOptions } from '@/lib/api';
import { addrHash, clientAddress, COOKIE_NAMES, readCookie, ROLES, sessionKind, sessionSecret, type Role } from '@/lib/auth';

/** Tests replace the hashing cost and the secret. */
export const accountDeps: { cost?: HashCost; secret: () => string; env: () => Record<string, string | undefined> } = {
  secret: sessionSecret,
  env: () => process.env,
};

const cookieAttrs = () => `Path=/; HttpOnly; SameSite=Lax${accountDeps.env().NODE_ENV === 'production' ? '; Secure' : ''}`;
const setCookie = (name: string, value: string, expires: Date) => `${name}=${value}; Expires=${expires.toUTCString()}; ${cookieAttrs()}`;
const clearCookie = (name: string) => `${name}=; Expires=${new Date(0).toUTCString()}; Max-Age=0; ${cookieAttrs()}`;

/** The session tokens this browser sent, one per role cookie at most. */
const heldTokens = (req: Request): string[] => {
  const header = req.headers.get('cookie');
  return ROLES.map((r) => readCookie(header, COOKIE_NAMES[r])).filter((t): t is string => !!t);
};

/** Clears both role cookies, then sets `set` if given. */
function respond(body: unknown, set?: { role: Role; token: string; expiresAt: Date }): Response {
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  for (const r of ROLES) if (!set || r !== set.role) headers.append('set-cookie', clearCookie(COOKIE_NAMES[r]));
  if (set) headers.append('set-cookie', setCookie(COOKIE_NAMES[set.role], set.token, set.expiresAt));
  return new Response(JSON.stringify(body), { status: 200, headers });
}

function fail(err: unknown, wrongPassword = SIGN_IN_FAILED): never {
  if (err instanceof AccountError) {
    if (err.code === 'validation') throw new ApiFailure('validation', err.message === 'validation' ? undefined : err.message);
    if (err.code === 'username_taken') throw new ApiFailure('conflict', USERNAME_TAKEN);
    if (err.code === 'signup_closed') throw new ApiFailure('forbidden', SIGNUP_CLOSED);
    if (err.code === 'signup_limit') throw new ApiFailure('rate_limited', SIGNUP_LIMIT);
    if (err.code === 'throttled') throw new ApiFailure('rate_limited', SIGN_IN_THROTTLED);
    if (err.code === 'credentials') throw new ApiFailure('unauthorized', wrongPassword);
    if (err.code === 'not_account') throw new ApiFailure('forbidden', ACCOUNT_ONLY);
  }
  throw err;
}

const address = (req: Request) => addrHash(clientAddress(req.headers, accountDeps.env()), accountDeps.secret());
// Lengths are bounded here only to refuse absurd input; the real rules are in lib/account-rules.ts.
const text = z.string().max(1024);

export const signupInput = z.strictObject({ role: z.enum(['learner', 'educator']), username: text, password: text });
export const signupOptions = { role: 'public', input: signupInput } as const satisfies ApiOptions<z.infer<typeof signupInput>, 'public'>;
export async function signupHandler(ctx: ApiContext<z.infer<typeof signupInput>, 'public'>) {
  try {
    const s = await createAccount({ ...ctx.input, addrHash: address(ctx.req) }, { sql: ctx.sql, cost: accountDeps.cost });
    // Only after success: an account session this browser held is displaced, so it is revoked (C35).
    await revokeSessions(ctx.sql, heldTokens(ctx.req));
    return respond({ role: s.role, next: `/notice?as=${s.role}` }, s);
  } catch (err) {
    fail(err);
  }
}

export const signinInput = z.strictObject({ username: text, password: text });
export const signinOptions = { role: 'public', input: signinInput } as const satisfies ApiOptions<z.infer<typeof signinInput>, 'public'>;
export async function signinHandler(ctx: ApiContext<z.infer<typeof signinInput>, 'public'>) {
  try {
    const s = await signIn({ ...ctx.input, addrHash: address(ctx.req) }, { sql: ctx.sql, cost: accountDeps.cost });
    // Only after success: an account session this browser held is displaced, so it is revoked (C35).
    await revokeSessions(ctx.sql, heldTokens(ctx.req));
    return respond({ role: s.role, next: `/notice?as=${s.role}` }, s);
  } catch (err) {
    fail(err);
  }
}

/** Public on purpose: signing out must work with an expired or missing session. Origin is still checked. */
export const signoutOptions = { role: 'public', input: z.strictObject({}) } as const satisfies ApiOptions<Record<string, never>, 'public'>;
export async function signoutHandler(ctx: ApiContext<Record<string, never>, 'public'>) {
  await revokeSessions(ctx.sql, heldTokens(ctx.req));
  return respond({ next: '/login' });
}

const asRole = z.enum(['learner', 'educator']);

export const usernameInput = z.strictObject({ as: asRole, currentPassword: text, username: text });
export const usernameOptions = {
  role: 'selected',
  input: usernameInput,
  guestMutation: 'session',
} as const satisfies ApiOptions<z.infer<typeof usernameInput>, 'selected'>;
export async function usernameHandler(ctx: ApiContext<z.infer<typeof usernameInput>, 'selected'>) {
  if (sessionKind(ctx.session) !== 'demo_account') throw new ApiFailure('forbidden', ACCOUNT_ONLY);
  try {
    return await changeUsername(
      { profileId: ctx.session.profileId, currentPassword: ctx.input.currentPassword, username: ctx.input.username, addrHash: address(ctx.req) },
      { sql: ctx.sql, cost: accountDeps.cost },
    );
  } catch (err) {
    fail(err, CURRENT_PASSWORD_WRONG);
  }
}

export const passwordInput = z.strictObject({ as: asRole, currentPassword: text, newPassword: text });
export const passwordOptions = {
  role: 'selected',
  input: passwordInput,
  guestMutation: 'session',
} as const satisfies ApiOptions<z.infer<typeof passwordInput>, 'selected'>;
export async function passwordHandler(ctx: ApiContext<z.infer<typeof passwordInput>, 'selected'>) {
  if (sessionKind(ctx.session) !== 'demo_account') throw new ApiFailure('forbidden', ACCOUNT_ONLY);
  try {
    const s = await changePassword(
      { profileId: ctx.session.profileId, currentPassword: ctx.input.currentPassword, newPassword: ctx.input.newPassword, addrHash: address(ctx.req) },
      { sql: ctx.sql, cost: accountDeps.cost },
    );
    // The other role's cookie is cleared too: after a password change only this one session exists.
    return respond({ ok: true }, { role: ctx.session.role, ...s });
  } catch (err) {
    fail(err, CURRENT_PASSWORD_WRONG);
  }
}
