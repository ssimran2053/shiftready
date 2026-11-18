// Ticket L1.2 (F001 lean deviation, F008, N026). Every JSON route goes through withApi (CLAUDE.md §6).
//
// Order: 1 origin check (mutations) → 2 role selector → 3 authenticate that role's cookie →
// 4 guest-mutation rule and notice gate → 5 full input validation → 6 unit guard and ownership → 7 handler.
// The body is read once. A guest mutation is refused unless the route declares it, and a declaration
// never replaces the ownership check.

import { z } from 'zod';
import { db, type Sql } from '@/lib/db';
import { acceptNotice, COOKIE_NAMES, loadSession, readCookie, sameOrigin, sessionSecret, type Role, type Session } from '@/lib/auth';
import { ModelActionError } from '@/lib/audit';
import { LimitError } from '@/lib/rate-limit';

/** SDD §5. */
export type ApiErrorCode = 'unauthorized' | 'forbidden' | 'not_found' | 'validation' | 'rate_limited' | 'upstream' | 'conflict';
export type ApiError = { error: { code: ApiErrorCode; message: string } };

const STATUS: Record<ApiErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  validation: 400,
  rate_limited: 429,
  upstream: 503,
  conflict: 409,
};

const MESSAGE: Record<ApiErrorCode, string> = {
  unauthorized: 'Sign in to continue.',
  forbidden: 'You are not allowed to do that.',
  not_found: 'Not found.',
  validation: 'Invalid request.',
  // 05b §3, exact text.
  rate_limited: "You've reached the practice limit for this hour. Try again later.",
  upstream: 'Something went wrong. Try again later.',
  conflict: 'That action conflicts with the current state.',
};

export const NOTICE_REQUIRED = 'Accept the training notice to continue.';
export const SCORING_PAUSED = 'Scoring is paused for this demo. Try again later.';

export class ApiFailure extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message?: string,
  ) {
    super(message ?? MESSAGE[code]);
  }
}

export type RouteRole = 'public' | Role | 'selected';
export type OwnerOf<I> = (input: I, sql: Sql) => Promise<string | null>;

type Base<I, R extends RouteRole> = {
  role: R;
  /** Use z.strictObject so unknown keys are rejected. A 'selected' route must include `as`. */
  input?: z.ZodType<I>;
  /** Require input.unitId to equal the session's unit. */
  unitGuard?: boolean;
  /** Only the notice-acceptance route sets this. */
  allowWithoutNotice?: boolean;
};

/**
 * `owner` returns the owner id of the row a request targets. When present it is enforced for every
 * method and every session, reads included: any other owner, or none, is `not_found`.
 * `guestMutation: 'session'`: the handler touches only the session's own profile or creates rows it owns.
 * `guestMutation: 'target'`: the request names an existing row, so `owner` is required.
 */
type Guard<I> = { guestMutation?: 'session'; owner?: OwnerOf<I> } | { guestMutation: 'target'; owner: OwnerOf<I> };

export type ApiOptions<I, R extends RouteRole> = Base<I, R> & Guard<I>;

export type ApiContext<I, R extends RouteRole> = {
  session: R extends 'public' ? null : Session;
  input: I;
  sql: Sql;
  req: Request;
};

export type ApiDeps = {
  sql: () => Sql;
  secret: () => string;
  now: () => Date;
  loadSession: typeof loadSession;
  log: (message: string, detail?: unknown) => void;
};

type RouteArg = { params?: Promise<Record<string, string | string[] | undefined>> };

function errorResponse(code: ApiErrorCode, message?: string): Response {
  const body: ApiError = { error: { code, message: message ?? MESSAGE[code] } };
  return Response.json(body, { status: STATUS[code], headers: { 'cache-control': 'no-store' } });
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * C23 (Sim, Nov 18, 2026): the largest request body any route reads, in bytes. A demo operating limit.
 * It accommodates the compact JSON encoding of a maximum-length hand-off (lib/handoff-text.ts), Unicode
 * and escapes included. JSON allows any amount of whitespace between tokens, so a valid request padded
 * past this size is refused on purpose.
 */
export const MAX_BODY_BYTES = 65_536;

/**
 * Reads the body as UTF-8 and stops as soon as it passes MAX_BODY_BYTES. A Content-Length above the cap
 * is refused before anything is read; the count of bytes actually received decides in every other case,
 * so a missing or understated Content-Length changes nothing.
 */
async function readBody(req: Request): Promise<string> {
  const declared = req.headers.get('content-length');
  if (declared !== null && /^\d+$/.test(declared.trim()) && Number(declared) > MAX_BODY_BYTES) throw new ApiFailure('validation');
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      throw new ApiFailure('validation');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export function createApi(deps: ApiDeps) {
  return function withApi<I = Record<string, never>, R extends RouteRole = RouteRole>(
    opts: ApiOptions<I, R>,
    handler: (ctx: ApiContext<I, R>) => Promise<unknown>,
  ) {
    if (opts.guestMutation === 'target' && !opts.owner) throw new Error("withApi: guestMutation 'target' needs an owner rule.");
    if (opts.role === 'public' && (opts.owner || opts.guestMutation || opts.unitGuard)) {
      throw new Error('withApi: a public route cannot declare owner, unitGuard or guestMutation.');
    }

    return async function route(req: Request, arg?: RouteArg): Promise<Response> {
      try {
        const method = req.method.toUpperCase();
        const mutation = method !== 'GET' && method !== 'HEAD';
        const url = new URL(req.url);

        // 1. Origin.
        if (mutation && !sameOrigin(req.headers.get('origin'), req.headers.get('host') ?? url.host)) {
          throw new ApiFailure('forbidden');
        }

        // Raw input: read the body once.
        let raw: Record<string, unknown> = {};
        if (mutation) {
          const text = await readBody(req);
          if (text.trim() !== '') {
            let parsed: unknown;
            try {
              parsed = JSON.parse(text);
            } catch {
              throw new ApiFailure('validation');
            }
            if (!isPlainObject(parsed)) throw new ApiFailure('validation');
            raw = parsed;
          }
        } else {
          raw = Object.fromEntries(url.searchParams);
        }
        const params = arg?.params ? await arg.params : undefined;
        if (params) raw = { ...raw, ...params };

        // 2 and 3. Role selector, then authenticate only that role's cookie.
        let session: Session | null = null;
        if (opts.role !== 'public') {
          let role: Role;
          if (opts.role === 'selected') {
            if (raw.as !== 'learner' && raw.as !== 'educator') throw new ApiFailure('validation');
            role = raw.as;
          } else {
            role = opts.role;
          }
          const token = readCookie(req.headers.get('cookie'), COOKIE_NAMES[role]);
          session = await deps.loadSession(deps.sql(), token, role, deps.secret(), deps.now());
          if (!session) throw new ApiFailure('unauthorized');

          // 4. Authorization that needs no input.
          if (mutation && session.isGuest && !opts.guestMutation) throw new ApiFailure('forbidden');
          if (!session.noticeAccepted && !opts.allowWithoutNotice) throw new ApiFailure('forbidden', NOTICE_REQUIRED);
        }

        // 5. Full validation.
        let input: I;
        if (opts.input) {
          const r = opts.input.safeParse(raw);
          if (!r.success) throw new ApiFailure('validation');
          input = r.data;
        } else {
          input = raw as I;
        }

        // 6. Unit guard and ownership.
        if (session) {
          if (opts.unitGuard) {
            const unitId = (input as { unitId?: unknown }).unitId;
            if (typeof unitId !== 'string' || unitId === '') throw new ApiFailure('validation');
            if (!session.unitId || unitId !== session.unitId) throw new ApiFailure('forbidden');
          }
          if (opts.owner) {
            const owner = await opts.owner(input, deps.sql());
            if (!owner || owner !== session.profileId) throw new ApiFailure('not_found');
          }
        }

        // 7. Handler.
        const out = await handler({ session: session as ApiContext<I, R>['session'], input, sql: deps.sql(), req });
        if (out instanceof Response) return out;
        return Response.json(out ?? {}, { headers: { 'cache-control': 'no-store' } });
      } catch (err) {
        if (err instanceof ApiFailure) return errorResponse(err.code, err.message);
        if (err instanceof LimitError) {
          if (err.code === 'rate_limited') return errorResponse('rate_limited');
          if (err.code === 'model_paused' || err.code === 'budget_exhausted') return errorResponse('upstream', SCORING_PAUSED);
          if (err.code === 'input_too_large') return errorResponse('validation');
          deps.log('limit error', err.code);
          return errorResponse('upstream');
        }
        if (err instanceof ModelActionError) return errorResponse('upstream');
        deps.log('unhandled route error', err);
        return errorResponse('upstream');
      }
    };
  };
}

export const withApi = createApi({
  sql: db,
  secret: sessionSecret,
  now: () => new Date(),
  loadSession,
  log: (message, detail) => console.error(`[api] ${message}`, detail ?? ''),
});

/**
 * POST /api/notice/accept (F008). The body names the role; only that role's cookie is authenticated,
 * and only that profile is updated. There is no profile id in the request.
 */
export const noticeAcceptInput = z.strictObject({ as: z.enum(['learner', 'educator']) });
export const noticeAcceptOptions = {
  role: 'selected',
  input: noticeAcceptInput,
  allowWithoutNotice: true,
  guestMutation: 'session',
} as const satisfies ApiOptions<z.infer<typeof noticeAcceptInput>, 'selected'>;
export async function noticeAcceptHandler(ctx: ApiContext<z.infer<typeof noticeAcceptInput>, 'selected'>) {
  const r = await acceptNotice(ctx.sql, ctx.session.profileId);
  return { version: r.version, acceptedAt: r.acceptedAt.toISOString() };
}
