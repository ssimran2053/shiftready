// Ticket L1.2 (F001 lean deviation, F008). Guest sessions: signed cookies, one per role.
// A cookie only names a profile. Role, unit, notice state and guest flag always come from the database.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { ACCOUNT_TERMS } from '@/lib/account-rules';
import type { Sql } from '@/lib/db';

export type Role = 'learner' | 'educator';
export const ROLES: readonly Role[] = ['learner', 'educator'];
export const COOKIE_NAMES: Record<Role, string> = { learner: 'sr_learner', educator: 'sr_educator' };

/** Bump when the notice text changes; every profile then has to accept again. */
export const NOTICE_VERSION = 'typed-4';
/**
 * Wording approved by Sim on Nov 18, 2026 (decisions D2, D3, D10). The retention lines describe
 * cleanup_expired_guests and create_guest in db/migrations/0002_guest_access.sql: change them together.
 * "Seven days" (access_limits.guest_session_hours = 168) and the AI scoring line are fixed text: if the
 * session length or hosted scoring changes, change the text and bump the version. D4 stays open.
 * typed-3 (Sim, Nov 18, 2026): hosted scoring is being enabled, so the line no longer says "paused".
 * typed-4 (Nov 18, 2026, E6 going live on Sim's decision; wording approved by Sim, Nov 18): a guest
 * educator can draft a huddle. New line on what is sent and stored; huddles join the deletion list
 * (migration 0004); audit records of huddle drafting are retained like those of scoring.
 * The deletion list also names review decisions (B6, live with E6); cleanup has deleted them since 0002.
 */
export const NOTICE_LINES: readonly string[] = [
  'ShiftReady is a training prototype. It is not a clinical tool, and its content has not been clinically reviewed.',
  'Every patient, chart and incident report here is synthetic.',
  'Do not enter real patient information, real names, or details from a real workplace.',
  "A hand-off you submit is stored in this prototype's database and is sent to Anthropic's Claude for AI scoring. If scoring is unavailable, your hand-off is still saved.",
  "If you draft a huddle as a guest educator, Anthropic's Claude writes it from synthetic chart text and mock policy text. The draft and your edits are stored in this prototype's database and are private to your guest profile.",
  'Text you have typed but not submitted is kept in this browser tab and can return if the tab is restored.',
  'This build does not collect or record audio.',
  'You are using a temporary guest profile. To limit repeated sign-ups, a keyed hash of your network address may be stored with it.',
  'Your guest session expires after seven days. After that, your guest profile, the stored address hash, your attempts, their feedback, your review decisions, your huddles and your rate-limit records become eligible for deletion.',
  'Deletion is not immediate. Cleanup runs when a new guest session is created or when an operator runs it, and a guest profile that shared records refer to can be skipped.',
  'Usage and audit records of AI scoring and huddle drafting are retained after guest cleanup and stay linked to your profile ID. Audit records can contain excerpts from your submitted hand-off.',
];

/**
 * Account notice (L1.2 follow-up, Demo accounts). Separate from NOTICE_VERSION so that adding accounts does
 * not make existing guests accept again. Only the guest-specific statements differ from NOTICE_LINES; the
 * account statements are lib/account-rules.ts ACCOUNT_TERMS (wording approved by Sim, Nov 18, 2026).
 */
export const ACCOUNT_NOTICE_VERSION = 'account-1';
export const ACCOUNT_NOTICE_LINES: readonly string[] = [
  NOTICE_LINES[0]!,
  NOTICE_LINES[1]!,
  NOTICE_LINES[2]!,
  NOTICE_LINES[3]!,
  "If you draft a huddle as a demo educator, Anthropic's Claude writes it from synthetic chart text and mock policy text. The draft and your edits are stored in this prototype's database and are private to your demo account.",
  NOTICE_LINES[5]!,
  NOTICE_LINES[6]!,
  ...ACCOUNT_TERMS,
  'To limit repeated sign-ups and sign-in attempts, a keyed hash of your network address may be stored.',
  'Deletion is not immediate. Cleanup runs when a new guest session is created or when an operator runs it, and a profile that shared records refer to can be skipped.',
  'Usage and audit records of AI scoring and huddle drafting are retained after cleanup and stay linked to your profile ID. Audit records can contain excerpts from your submitted hand-off.',
];

/**
 * Who the profile is, always from the database and never from the kind of token:
 * 'demo_account' has a demo_accounts row (and a guest_profiles row, so isGuest is true and its work is private);
 * 'guest' has only a guest_profiles row; 'member' has neither (the seeded non-guest profiles).
 */
export type SessionKind = 'guest' | 'demo_account' | 'member';

export type Session = {
  profileId: string;
  role: Role;
  unitId: string | null;
  /** True for a guest AND for a demo account. Use `sessionKind` to tell them apart. */
  isGuest: boolean;
  /** Set by loadSession. Optional so that code building a Session by hand keeps its meaning. */
  kind?: SessionKind;
  /** Demo accounts only. */
  username?: string | null;
  /** True only when the current NOTICE_VERSION was accepted. */
  noticeAccepted: boolean;
  /** Guests only. */
  expiresAt: Date | null;
};

type Payload = { v: 1; pid: string; role: Role; exp: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);

export function sessionSecret(env: Record<string, string | undefined> = process.env): string {
  const s = env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET is missing or shorter than 32 characters (see .env.example).');
  return s;
}

const mac = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');

export function signSession(p: { profileId: string; role: Role; expiresAt: Date }, secret: string): string {
  const payload: Payload = { v: 1, pid: p.profileId, role: p.role, exp: Math.floor(p.expiresAt.getTime() / 1000) };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${mac(body, secret)}`;
}

/** Returns the payload only for an untampered, unexpired token. Never throws. */
export function verifySession(token: string | null | undefined, secret: string, now: Date): Payload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts as [string, string];
  const want = Buffer.from(mac(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  let p: unknown;
  try {
    p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof p !== 'object' || p === null) return null;
  const o = p as Record<string, unknown>;
  if (o.v !== 1 || !isUuid(o.pid) || (o.role !== 'learner' && o.role !== 'educator')) return null;
  if (typeof o.exp !== 'number' || !Number.isFinite(o.exp) || o.exp * 1000 <= now.getTime()) return null;
  return { v: 1, pid: o.pid, role: o.role, exp: o.exp };
}

export function cookieOptions(expiresAt: Date, env: Record<string, string | undefined> = process.env) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  };
}

export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

type SessionRow = {
  id: string;
  role: string;
  unit_id: string | null;
  notice_accepted_at: Date | null;
  notice_version: string | null;
  is_guest: boolean;
  expires_at: Date | null;
  username: string | null;
};

export const sessionKind = (s: Pick<Session, 'kind' | 'isGuest'>): SessionKind => s.kind ?? (s.isGuest ? 'guest' : 'member');
export const noticeLinesFor = (s: Pick<Session, 'kind' | 'isGuest'>): readonly string[] =>
  sessionKind(s) === 'demo_account' ? ACCOUNT_NOTICE_LINES : NOTICE_LINES;

/** Account session tokens are random, start with this prefix, and are stored only as a SHA-256. */
export const ACCOUNT_TOKEN_PREFIX = 's2_';
export const sessionTokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Authenticates the token as `role`. The profile is loaded from the database on every call:
 * a deleted or expired guest, or a profile whose role differs from the cookie, is refused.
 * Two kinds of token (L1.2 follow-up):
 * - `s2_...`: a server-side account session. It must be unexpired and belong to a live demo account.
 * - anything else: the signed cookie, as before. It is refused for a profile that has a password
 *   (a demo account), so a signed cookie can never stand in for a password sign-in.
 */
export async function loadSession(sql: Sql, token: string | null | undefined, role: Role, secret: string, now = new Date()): Promise<Session | null> {
  let rows: SessionRow[];
  const viaAccount = typeof token === 'string' && token.startsWith(ACCOUNT_TOKEN_PREFIX);
  if (viaAccount) {
    rows = await sql<SessionRow[]>`
      select p.id, p.role, p.unit_id, p.notice_accepted_at, p.notice_version,
             true as is_guest, g.expires_at, a.username
        from user_sessions s
        join demo_accounts a on a.profile_id = s.profile_id
        join profiles p on p.id = a.profile_id
        join guest_profiles g on g.profile_id = p.id
       where s.token_hash = ${sessionTokenHash(token)} and s.expires_at > ${now}`;
  } else {
    const p = verifySession(token, secret, now);
    if (!p || p.role !== role) return null;
    rows = await sql<SessionRow[]>`
      select p.id, p.role, p.unit_id, p.notice_accepted_at, p.notice_version,
             (g.profile_id is not null) as is_guest, g.expires_at, a.username
        from profiles p
        left join guest_profiles g on g.profile_id = p.id
        left join demo_accounts a on a.profile_id = p.id
       where p.id = ${p.pid}`;
  }
  const r = rows[0];
  if (!r || r.role !== role) return null;
  if (!viaAccount && r.username !== null) return null;
  const kind: SessionKind = r.username !== null ? 'demo_account' : r.is_guest ? 'guest' : 'member';
  if (r.is_guest && (!r.expires_at || r.expires_at.getTime() <= now.getTime())) return null;
  return {
    profileId: r.id,
    role,
    unitId: r.unit_id,
    isGuest: r.is_guest,
    kind,
    username: r.username,
    noticeAccepted: r.notice_accepted_at !== null && r.notice_version === (kind === 'demo_account' ? ACCOUNT_NOTICE_VERSION : NOTICE_VERSION),
    expiresAt: r.expires_at,
  };
}

/**
 * The client address, only where the platform sets it. On Vercel (`VERCEL=1`) the platform writes
 * `x-vercel-forwarded-for` itself and overwrites `x-forwarded-for` (Vercel docs, Request headers).
 * Anywhere else no forwarding header is trusted and the answer is null.
 */
export function clientAddress(headers: { get(name: string): string | null }, env: Record<string, string | undefined> = process.env): string | null {
  if (env.VERCEL !== '1') return null;
  const raw = headers.get('x-vercel-forwarded-for');
  const first = raw?.split(',')[0]?.trim();
  return first ? first : null;
}

/** Keyed hash for the creation limit. Requests without a trusted address share one strict bucket. */
export function addrHash(address: string | null, secret: string): string {
  return createHmac('sha256', secret).update(`addr:${address ?? 'untrusted'}`).digest('hex');
}

/** Mutations must come from the page's own origin. Missing, `null` or malformed Origin fails. */
export function sameOrigin(origin: string | null | undefined, host: string | null | undefined): boolean {
  if (!origin || !host) return false;
  try {
    const o = new URL(origin);
    return (o.protocol === 'https:' || o.protocol === 'http:') && o.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export type GuestErrorCode = 'guest_closed' | 'guest_limit' | 'forbidden';
export class GuestError extends Error {
  constructor(public readonly code: GuestErrorCode) {
    super(code);
  }
}

export type GuestLogin = { token: string; expiresAt: Date; profileId: string; reused: boolean };

/**
 * Signs a guest in as `role`. `role` is a server-side literal: callers never pass a unit or a profile id,
 * and the database function fixes the unit to 4-West. A valid session for that role is reused.
 */
export async function continueAsGuest(
  role: Role,
  deps: {
    sql: Sql;
    secret: string;
    existingToken: string | null;
    origin: string | null;
    host: string | null;
    address: string | null;
    now?: Date;
  },
): Promise<GuestLogin> {
  if (role !== 'learner' && role !== 'educator') throw new GuestError('forbidden');
  if (!sameOrigin(deps.origin, deps.host)) throw new GuestError('forbidden');
  const now = deps.now ?? new Date();
  const existing = await loadSession(deps.sql, deps.existingToken, role, deps.secret, now);
  // A demo account also has isGuest = true. The guest button must never reuse a named account.
  if (existing && sessionKind(existing) === 'guest' && existing.expiresAt) {
    return { token: deps.existingToken!, expiresAt: existing.expiresAt, profileId: existing.profileId, reused: true };
  }
  let row: { profile_id: string; expires_at: Date } | undefined;
  try {
    const rows = await deps.sql<{ profile_id: string; expires_at: Date }[]>`
      select profile_id, expires_at from create_guest(${role}::user_role, ${addrHash(deps.address, deps.secret)})`;
    row = rows[0];
  } catch (err) {
    const m = err instanceof Error ? err.message : '';
    if (m.includes('guest_limit')) throw new GuestError('guest_limit');
    if (m.includes('guest_closed')) throw new GuestError('guest_closed');
    throw err;
  }
  if (!row) throw new GuestError('guest_closed');
  // C35: the guest button is about to replace this role's cookie. If that cookie was an account session,
  // revoke it on the server, so the displaced token cannot be replayed. Only after the guest exists:
  // a failed switch (closed, limit) throws above and leaves the account signed in.
  if (deps.existingToken?.startsWith(ACCOUNT_TOKEN_PREFIX)) {
    await deps.sql`delete from user_sessions where token_hash = ${sessionTokenHash(deps.existingToken)}`;
  }
  return {
    token: signSession({ profileId: row.profile_id, role, expiresAt: row.expires_at }, deps.secret),
    expiresAt: row.expires_at,
    profileId: row.profile_id,
    reused: false,
  };
}

/** Records the current notice version and the server time on this profile only. A repeat changes nothing. */
export async function acceptNotice(sql: Sql, profileId: string): Promise<{ version: string; acceptedAt: Date }> {
  // A demo account records ACCOUNT_NOTICE_VERSION; every other profile records NOTICE_VERSION.
  await sql`
    update profiles p set notice_accepted_at = now(), notice_version = v.version
      from (select case when exists (select 1 from demo_accounts a where a.profile_id = ${profileId})
                        then ${ACCOUNT_NOTICE_VERSION} else ${NOTICE_VERSION} end as version) v
     where p.id = ${profileId} and (p.notice_accepted_at is null or p.notice_version is distinct from v.version)`;
  const rows = await sql<{ notice_accepted_at: Date; notice_version: string }[]>`
    select notice_accepted_at, notice_version from profiles where id = ${profileId}`;
  const r = rows[0];
  if (!r) throw new Error('profile not found');
  return { version: r.notice_version, acceptedAt: r.notice_accepted_at };
}

/** Owner id of an attempt, or null. For `owner` rules in lib/api.ts. */
export async function attemptOwner(sql: Sql, attemptId: string): Promise<string | null> {
  if (!isUuid(attemptId)) return null;
  const rows = await sql<{ learner_id: string }[]>`select learner_id from attempts where id = ${attemptId}`;
  return rows[0]?.learner_id ?? null;
}

export type OwnedAttempt = { id: string; learner_id: string; scenario_id: string; kind: string; status: string; scoring_status: string };

/** The attempt, only if this session's profile owns it. Someone else's attempt looks like a missing one. */
export async function getOwnedAttempt(sql: Sql, session: Session, attemptId: string): Promise<OwnedAttempt | null> {
  if (!isUuid(attemptId)) return null;
  const rows = await sql<OwnedAttempt[]>`
    select id, learner_id, scenario_id, kind, status, scoring_status
      from attempts where id = ${attemptId} and learner_id = ${session.profileId}`;
  return rows[0] ?? null;
}
