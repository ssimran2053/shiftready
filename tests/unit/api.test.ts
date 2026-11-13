// Ticket L1.2. withApi with injected dependencies; no database.
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApi, noticeAcceptInput, NOTICE_REQUIRED, SCORING_PAUSED, ApiFailure, type ApiDeps } from '@/lib/api';
import { ModelActionError } from '@/lib/audit';
import type { Role, Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';
import { LimitError } from '@/lib/rate-limit';

const ORIGIN = 'https://app.example';
const UNIT = 'aaaaaaaa-0000-4000-8000-000000000001';
const LEARNER = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const EDUCATOR = 'aaaaaaaa-0000-4000-8000-0000000000e1';

const session = (role: Role, over: Partial<Session> = {}): Session => ({
  profileId: role === 'learner' ? LEARNER : EDUCATOR,
  role,
  unitId: UNIT,
  isGuest: true,
  noticeAccepted: true,
  expiresAt: new Date('2026-12-01T00:00:00Z'),
  ...over,
});

/** The fake accepts a token only for the role it was minted for: `ok-learner`, `ok-educator`. */
function setup(over: { learner?: Partial<Session>; educator?: Partial<Session> } = {}) {
  const loadSession = vi.fn(async (_sql: Sql, token: string | null | undefined, role: Role) =>
    token === `ok-${role}` ? session(role, over[role]) : null,
  );
  const log = vi.fn();
  const deps: ApiDeps = {
    sql: () => ({}) as Sql,
    secret: () => 'x'.repeat(40),
    now: () => new Date('2026-11-13T12:00:00Z'),
    loadSession: loadSession as unknown as ApiDeps['loadSession'],
    log,
  };
  return { withApi: createApi(deps), loadSession, log };
}

function request(
  method: string,
  o: { cookie?: string; origin?: string | null; body?: unknown; rawBody?: string; path?: string } = {},
): Request {
  const h = new Headers({ host: 'app.example' });
  if (o.cookie) h.set('cookie', o.cookie);
  if (o.origin !== null && method !== 'GET') h.set('origin', o.origin ?? ORIGIN);
  if (o.origin && method === 'GET') h.set('origin', o.origin);
  const init: RequestInit = { method, headers: h };
  if (o.rawBody !== undefined) init.body = o.rawBody;
  else if (o.body !== undefined) init.body = JSON.stringify(o.body);
  return new Request(`${ORIGIN}${o.path ?? '/api/x'}`, init);
}

const code = async (res: Response) => ((await res.json()) as { error: { code: string; message: string } }).error;
const BOTH = 'sr_learner=ok-learner; sr_educator=ok-educator';

describe('authentication and role', () => {
  it('returns unauthorized with the SDD error shape when there is no session', async () => {
    const { withApi } = setup();
    const handler = vi.fn(async () => ({}));
    const res = await withApi({ role: 'learner' }, handler)(request('GET'));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: 'unauthorized', message: 'Sign in to continue.' } });
    expect(handler).not.toHaveBeenCalled();
  });

  it('reads only the declared role cookie: an educator cookie does not open a learner route', async () => {
    const { withApi, loadSession } = setup();
    const res = await withApi({ role: 'learner' }, async () => ({}))(request('GET', { cookie: 'sr_educator=ok-educator' }));
    expect(res.status).toBe(401);
    expect(loadSession).toHaveBeenCalledTimes(1);
    expect(loadSession.mock.calls[0]![2]).toBe('learner');
  });

  it('with both cookies present, a learner route gets the learner profile and an educator route the educator', async () => {
    const { withApi } = setup();
    const who = async (role: Role) =>
      (await (await withApi({ role }, async ({ session: s }) => ({ id: s.profileId }))(request('GET', { cookie: BOTH }))).json()) as { id: string };
    expect((await who('learner')).id).toBe(LEARNER);
    expect((await who('educator')).id).toBe(EDUCATOR);
  });
});

describe("role: 'selected'", () => {
  const opts = { role: 'selected', input: noticeAcceptInput, allowWithoutNotice: true, guestMutation: 'session' } as const;

  it('with both cookies present, authenticates only the role named in the body', async () => {
    const { withApi, loadSession } = setup();
    const api = withApi(opts, async ({ session: s }) => ({ id: s.profileId }));
    expect(await (await api(request('POST', { cookie: BOTH, body: { as: 'educator' } }))).json()).toEqual({ id: EDUCATOR });
    expect(await (await api(request('POST', { cookie: BOTH, body: { as: 'learner' } }))).json()).toEqual({ id: LEARNER });
    expect(loadSession.mock.calls.map((c) => c[2])).toEqual(['educator', 'learner']);
  });

  it('is unauthorized when the named cookie is invalid, even if the other one is valid', async () => {
    const { withApi } = setup();
    const handler = vi.fn(async () => ({}));
    const res = await withApi(opts, handler)(request('POST', { cookie: 'sr_learner=bad; sr_educator=ok-educator', body: { as: 'learner' } }));
    expect(res.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails validation on a missing or invalid selector before any cookie is read', async () => {
    const { withApi, loadSession } = setup();
    const api = withApi(opts, async () => ({}));
    for (const body of [{}, { as: 'admin' }, { as: ['learner'] }]) {
      expect((await api(request('POST', { cookie: BOTH, body }))).status).toBe(400);
    }
    expect(loadSession).not.toHaveBeenCalled();
  });

  it('rejects a client-supplied profile id and other unknown keys', async () => {
    const { withApi } = setup();
    const handler = vi.fn(async () => ({}));
    const res = await withApi(opts, handler)(request('POST', { cookie: BOTH, body: { as: 'learner', profileId: EDUCATOR } }));
    expect(res.status).toBe(400);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('origin check on mutations', () => {
  const run = async (origin: string | null) => {
    const { withApi, loadSession } = setup();
    const handler = vi.fn(async () => ({}));
    const res = await withApi({ role: 'learner', guestMutation: 'session' }, handler)(request('POST', { cookie: BOTH, origin, body: {} }));
    return { res, handler, loadSession };
  };

  it('accepts the same origin', async () => {
    expect((await run(ORIGIN)).res.status).toBe(200);
  });

  it.each([[null], ['null'], ['not a url'], ['https://evil.example'], ['https://app.example.evil.example']])(
    'refuses Origin %s before authenticating',
    async (origin) => {
      const { res, handler, loadSession } = await run(origin);
      expect(res.status).toBe(403);
      expect(handler).not.toHaveBeenCalled();
      expect(loadSession).not.toHaveBeenCalled();
    },
  );

  it('does not require Origin on GET', async () => {
    const { withApi } = setup();
    expect((await withApi({ role: 'learner' }, async () => ({}))(request('GET', { cookie: BOTH }))).status).toBe(200);
  });
});

describe('guest mutations are denied by default', () => {
  it('refuses a guest POST, PATCH, PUT and DELETE on a route that declares nothing', async () => {
    const { withApi } = setup();
    const handler = vi.fn(async () => ({}));
    const api = withApi({ role: 'educator' }, handler);
    for (const m of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      expect((await api(request(m, { cookie: BOTH, body: {} }))).status).toBe(403);
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it('lets a guest read the same route', async () => {
    const { withApi } = setup();
    expect((await withApi({ role: 'educator' }, async () => ({ ok: true }))(request('GET', { cookie: BOTH }))).status).toBe(200);
  });

  it('lets a non-guest profile mutate a route that declares nothing', async () => {
    const { withApi } = setup({ educator: { isGuest: false, expiresAt: null } });
    expect((await withApi({ role: 'educator' }, async () => ({}))(request('POST', { cookie: BOTH, body: {} }))).status).toBe(200);
  });

  it("refuses to build a 'target' route without an owner rule, and public routes with guards", () => {
    const { withApi } = setup();
    expect(() => withApi({ role: 'learner', guestMutation: 'target' } as never, async () => ({}))).toThrow(/owner/);
    expect(() => withApi({ role: 'public', guestMutation: 'session' }, async () => ({}))).toThrow(/public/);
  });
});

describe('ownership', () => {
  const input = z.strictObject({ id: z.string() });
  const owners: Record<string, string> = { mine: LEARNER, theirs: 'aaaaaaaa-0000-4000-8000-0000000000b2' };
  const owner = async (i: { id: string }) => owners[i.id] ?? null;

  it("a permitted mutation still needs ownership: another guest's id is not_found and the handler never runs", async () => {
    const { withApi } = setup();
    const handler = vi.fn(async () => ({ done: true }));
    const api = withApi({ role: 'learner', input, guestMutation: 'target', owner }, handler);
    expect((await api(request('POST', { cookie: BOTH, body: { id: 'theirs' } }))).status).toBe(404);
    expect((await api(request('POST', { cookie: BOTH, body: { id: 'missing' } }))).status).toBe(404);
    expect(handler).not.toHaveBeenCalled();
    expect((await api(request('POST', { cookie: BOTH, body: { id: 'mine' } }))).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('applies to private reads too, with the id taken from route params', async () => {
    const { withApi } = setup();
    const handler = vi.fn(async () => ({}));
    const api = withApi({ role: 'learner', input, owner }, handler);
    const get = (id: string) => api(request('GET'), { params: Promise.resolve({ id }) });
    expect((await api(request('GET', { cookie: BOTH }), { params: Promise.resolve({ id: 'theirs' }) })).status).toBe(404);
    expect((await get('mine')).status).toBe(401);
    expect((await api(request('GET', { cookie: BOTH }), { params: Promise.resolve({ id: 'mine' }) })).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('applies to non-guest sessions as well', async () => {
    const { withApi } = setup({ learner: { isGuest: false, expiresAt: null } });
    const api = withApi({ role: 'learner', input, owner }, async () => ({}));
    expect((await api(request('POST', { cookie: BOTH, body: { id: 'theirs' } }))).status).toBe(404);
  });
});

describe('unit guard', () => {
  const input = z.strictObject({ unitId: z.string() });

  it("allows the session's unit and refuses any other", async () => {
    const { withApi } = setup();
    const api = withApi({ role: 'educator', input, unitGuard: true }, async () => ({}));
    expect((await api(request('GET', { cookie: BOTH, path: `/api/x?unitId=${UNIT}` }))).status).toBe(200);
    expect((await api(request('GET', { cookie: BOTH, path: '/api/x?unitId=aaaaaaaa-0000-4000-8000-000000000002' }))).status).toBe(403);
    expect((await api(request('GET', { cookie: BOTH }))).status).toBe(400);
  });
});

describe('notice gate', () => {
  it('blocks every route until the current notice is accepted, except the one that opts out', async () => {
    const { withApi } = setup({ learner: { noticeAccepted: false } });
    const handler = vi.fn(async () => ({}));
    const res = await withApi({ role: 'learner' }, handler)(request('GET', { cookie: BOTH }));
    expect(res.status).toBe(403);
    expect((await code(res)).message).toBe(NOTICE_REQUIRED);
    expect(handler).not.toHaveBeenCalled();
    const open = withApi({ role: 'learner', allowWithoutNotice: true, guestMutation: 'session' }, async () => ({}));
    expect((await open(request('POST', { cookie: BOTH, body: {} }))).status).toBe(200);
  });

  it('the opt-out does not bypass authentication', async () => {
    const { withApi } = setup();
    const open = withApi({ role: 'learner', allowWithoutNotice: true, guestMutation: 'session' }, async () => ({}));
    expect((await open(request('POST', { body: {} }))).status).toBe(401);
  });
});

describe('body handling and validation', () => {
  it('reads the body stream once', async () => {
    const { withApi } = setup();
    const req = request('POST', { cookie: BOTH, body: { n: 1 } });
    const text = vi.spyOn(req, 'text');
    const json = vi.spyOn(req, 'json');
    const res = await withApi({ role: 'learner', guestMutation: 'session', input: z.strictObject({ n: z.number() }) }, async ({ input }) => input)(req);
    expect(await res.json()).toEqual({ n: 1 });
    expect(text).toHaveBeenCalledTimes(1);
    expect(json).not.toHaveBeenCalled();
  });

  it('fails validation on malformed JSON, a non-object body, and a schema mismatch', async () => {
    const { withApi } = setup();
    const api = withApi({ role: 'learner', guestMutation: 'session', input: z.strictObject({ n: z.number() }) }, async () => ({}));
    for (const rawBody of ['{', '[1]', '"x"', '{"n":"1"}', '{"n":1,"extra":true}']) {
      expect((await api(request('POST', { cookie: BOTH, rawBody }))).status).toBe(400);
    }
  });
});

describe('error mapping', () => {
  const thrown = async (err: unknown) => {
    const { withApi, log } = setup();
    const res = await withApi({ role: 'learner' }, async () => {
      throw err;
    })(request('GET', { cookie: BOTH }));
    return { res, error: await code(res), log };
  };

  it('maps rate_limited to 429 with the exact 05b text', async () => {
    const { res, error } = await thrown(new LimitError('rate_limited'));
    expect(res.status).toBe(429);
    expect(error).toEqual({ code: 'rate_limited', message: "You've reached the practice limit for this hour. Try again later." });
  });

  it.each([['model_paused'], ['budget_exhausted']] as const)('maps %s to upstream 503 with the paused text', async (c) => {
    const { res, error } = await thrown(new LimitError(c));
    expect(res.status).toBe(503);
    expect(error).toEqual({ code: 'upstream', message: SCORING_PAUSED });
  });

  it('maps a model action failure to upstream', async () => {
    const { res, error } = await thrown(new ModelActionError('audit_failed', 'x'));
    expect(res.status).toBe(503);
    expect(error.code).toBe('upstream');
  });

  it('passes an ApiFailure through', async () => {
    const { res, error } = await thrown(new ApiFailure('conflict'));
    expect(res.status).toBe(409);
    expect(error.code).toBe('conflict');
  });

  it('never leaks the detail of an unknown error', async () => {
    const { res, error, log } = await thrown(new Error('connect ECONNREFUSED postgres://user:secret@db'));
    expect(res.status).toBe(503);
    expect(JSON.stringify(error)).not.toMatch(/ECONNREFUSED|secret|postgres/);
    expect(error).toEqual({ code: 'upstream', message: 'Something went wrong. Try again later.' });
    expect(log).toHaveBeenCalled();
  });

  it('marks every response no-store', async () => {
    const { withApi } = setup();
    const res = await withApi({ role: 'learner' }, async () => ({}))(request('GET', { cookie: BOTH }));
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
