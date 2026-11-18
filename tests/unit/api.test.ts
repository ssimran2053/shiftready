// Ticket L1.2. withApi with injected dependencies; no database.
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApi, MAX_BODY_BYTES, noticeAcceptInput, NOTICE_REQUIRED, SCORING_PAUSED, ApiFailure, type ApiDeps } from '@/lib/api';
import { ModelActionError } from '@/lib/audit';
import type { Role, Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';
import { HANDOFF_MAX_CHARS, validateHandoffText } from '@/lib/handoff-text';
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
    // C23: the wrapper reads the stream itself, bounded, so neither convenience reader is used.
    expect(text).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
    expect(req.bodyUsed).toBe(true);
  });

  describe('body size cap (C23)', () => {
    const opts = { role: 'learner', guestMutation: 'session', input: z.strictObject({ transcript: z.string() }) } as const;
    /** A JSON body of exactly `bytes` bytes: {"transcript":"aaa…"}. */
    const sized = (bytes: number) => `{"transcript":"${'a'.repeat(bytes - '{"transcript":""}'.length)}"}`;
    const size = (s: string) => new TextEncoder().encode(s).byteLength;
    /** A request whose body arrives in chunks with no Content-Length, or with the one given. */
    function streamed(rawBody: string, contentLength?: number): Request {
      const bytes = new TextEncoder().encode(rawBody);
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          for (let i = 0; i < bytes.length; i += 4096) c.enqueue(bytes.slice(i, i + 4096));
          c.close();
        },
      });
      const h = new Headers({ host: 'app.example', origin: ORIGIN, cookie: BOTH });
      if (contentLength !== undefined) h.set('content-length', String(contentLength));
      return new Request(`${ORIGIN}/api/x`, { method: 'POST', headers: h, body, duplex: 'half' } as RequestInit);
    }

    it('the cap is 64 KiB', () => {
      expect(MAX_BODY_BYTES).toBe(65_536);
    });

    it('accepts a body of exactly the cap and refuses one byte more, before authentication and the handler', async () => {
      const { withApi, loadSession } = setup();
      const handler = vi.fn(async ({ input }: { input: { transcript: string } }) => ({ n: input.transcript.length }));
      const api = withApi(opts, handler);
      const atCap = sized(MAX_BODY_BYTES);
      expect(size(atCap)).toBe(MAX_BODY_BYTES);
      expect((await api(request('POST', { cookie: BOTH, rawBody: atCap }))).status).toBe(200);
      expect((await api(streamed(atCap))).status).toBe(200);
      expect(handler).toHaveBeenCalledTimes(2);
      loadSession.mockClear();
      handler.mockClear();

      const over = sized(MAX_BODY_BYTES + 1);
      const refused = [
        await api(request('POST', { cookie: BOTH, rawBody: over })),
        // No Content-Length: the bytes received decide.
        await api(streamed(over)),
        // A Content-Length that understates the size changes nothing.
        await api(streamed(over, 10)),
        // A Content-Length above the cap is refused even when the real body is small.
        await api(streamed('{"transcript":"a"}', MAX_BODY_BYTES + 1)),
      ];
      for (const res of refused) {
        expect(res.status).toBe(400);
        expect(await code(res)).toEqual({ code: 'validation', message: 'Invalid request.' });
      }
      expect(loadSession).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });

    it('stops reading once the cap is passed', async () => {
      const { withApi } = setup();
      let pulled = 0;
      const chunk = new TextEncoder().encode('a'.repeat(8192));
      const body = new ReadableStream<Uint8Array>(
        {
          pull(c) {
            pulled += 1;
            c.enqueue(chunk);
          },
        },
        { highWaterMark: 0 },
      );
      const req = new Request(`${ORIGIN}/api/x`, {
        method: 'POST',
        headers: { host: 'app.example', origin: ORIGIN, cookie: BOTH },
        body,
        duplex: 'half',
      } as RequestInit);
      expect((await withApi(opts, async () => ({}))(req)).status).toBe(400);
      // An endless body is cut off after the first chunk beyond 64 KiB, not read to exhaustion.
      expect(pulled).toBeLessThanOrEqual(MAX_BODY_BYTES / 8192 + 2);
    });

    it('accommodates the compact encoding of every maximum-length hand-off', async () => {
      const { withApi } = setup();
      const api = withApi(opts, async ({ input }) => validateHandoffText(input.transcript));
      const GRIN = String.fromCodePoint(0x1f600);
      const escaped = `{"transcript":"${'\\ud83d\\ude00'.repeat(HANDOFF_MAX_CHARS)}"}`;
      const bodies = [
        JSON.stringify({ transcript: 'a'.repeat(HANDOFF_MAX_CHARS) }),
        // Line breaks next to a non-whitespace character: a valid hand-off of exactly the limit.
        JSON.stringify({ transcript: `x${'\r\n'.repeat(HANDOFF_MAX_CHARS - 1)}` }),
        JSON.stringify({ transcript: GRIN.repeat(HANDOFF_MAX_CHARS) }),
        // The largest compact form: every character a non-BMP character written as two \u escapes.
        escaped,
      ];
      expect(size(escaped)).toBe(HANDOFF_MAX_CHARS * 12 + '{"transcript":""}'.length);
      for (const rawBody of bodies) {
        expect(size(rawBody)).toBeLessThanOrEqual(MAX_BODY_BYTES);
        const res = await api(request('POST', { cookie: BOTH, rawBody }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true, length: HANDOFF_MAX_CHARS });
      }
    });

    it('a transcript of only line breaks passes the byte check and still fails the blank rule', async () => {
      const { withApi } = setup();
      const api = withApi(opts, async ({ input }) => validateHandoffText(input.transcript));
      const rawBody = JSON.stringify({ transcript: '\r\n'.repeat(HANDOFF_MAX_CHARS) });
      expect(size(rawBody)).toBeLessThanOrEqual(MAX_BODY_BYTES);
      const res = await api(request('POST', { cookie: BOTH, rawBody }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: false, problem: 'empty', length: HANDOFF_MAX_CHARS });
    });

    it('refuses valid JSON that is padded with whitespace past the cap', async () => {
      const { withApi } = setup();
      const handler = vi.fn(async () => ({}));
      const rawBody = `{"transcript":"a"${' '.repeat(MAX_BODY_BYTES)}}`;
      expect(JSON.parse(rawBody)).toEqual({ transcript: 'a' });
      expect((await withApi(opts, handler)(request('POST', { cookie: BOTH, rawBody }))).status).toBe(400);
      expect(handler).not.toHaveBeenCalled();
    });

    it('decodes a multi-byte character that is split across two chunks', async () => {
      const { withApi } = setup();
      const GRIN = String.fromCodePoint(0x1f600);
      const bytes = new TextEncoder().encode(JSON.stringify({ transcript: `a${GRIN}b` }));
      // Cut inside the four-byte character.
      const cut = bytes.indexOf(0xf0) + 2;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes.slice(0, cut));
          c.enqueue(bytes.slice(cut));
          c.close();
        },
      });
      const req = new Request(`${ORIGIN}/api/x`, {
        method: 'POST',
        headers: { host: 'app.example', origin: ORIGIN, cookie: BOTH },
        body,
        duplex: 'half',
      } as RequestInit);
      const res = await withApi(opts, async ({ input }) => input)(req);
      expect(await res.json()).toEqual({ transcript: `a${GRIN}b` });
    });

    it('ignores a Content-Length that is not a plain number and counts the bytes instead', async () => {
      const { withApi } = setup();
      const api = withApi(opts, async ({ input }) => input);
      for (const bad of ['-1', 'abc', '1e9', '']) {
        const small = new Request(`${ORIGIN}/api/x`, {
          method: 'POST',
          headers: { host: 'app.example', origin: ORIGIN, cookie: BOTH, 'content-length': bad },
          body: '{"transcript":"a"}',
        });
        expect((await api(small)).status).toBe(200);
        const big = new Request(`${ORIGIN}/api/x`, {
          method: 'POST',
          headers: { host: 'app.example', origin: ORIGIN, cookie: BOTH, 'content-length': bad },
          body: sized(MAX_BODY_BYTES + 1),
        });
        expect((await api(big)).status).toBe(400);
      }
    });

    it('a request with no body at all is an empty object', async () => {
      const { withApi } = setup();
      const req = request('POST', { cookie: BOTH });
      expect(req.body).toBeNull();
      const res = await withApi({ role: 'learner', guestMutation: 'session' }, async ({ input }) => input)(req);
      expect(await res.json()).toEqual({});
    });

    it('an empty body is still an empty object', async () => {
      const { withApi } = setup();
      const res = await withApi({ role: 'learner', guestMutation: 'session' }, async ({ input }) => input)(request('POST', { cookie: BOTH }));
      expect(await res.json()).toEqual({});
    });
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
