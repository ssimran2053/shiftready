// Ticket L1.2 (F001 lean deviation, F008). Pure session, cookie and address logic; no database.
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  addrHash,
  clientAddress,
  continueAsGuest,
  cookieOptions,
  COOKIE_NAMES,
  GuestError,
  NOTICE_LINES,
  NOTICE_VERSION,
  readCookie,
  sameOrigin,
  sessionSecret,
  signSession,
  verifySession,
} from '@/lib/auth';
import type { Sql } from '@/lib/db';

const SECRET = 'unit-test-secret-0123456789abcdef-0123456789';
const PID = '11111111-2222-4333-8444-555555555555';
const NOW = new Date('2026-11-13T12:00:00Z');
const LATER = new Date('2026-11-14T12:00:00Z');
const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

describe('session token', () => {
  const token = signSession({ profileId: PID, role: 'learner', expiresAt: LATER }, SECRET);

  it('round-trips a valid token', () => {
    expect(verifySession(token, SECRET, NOW)).toEqual({ v: 1, pid: PID, role: 'learner', exp: Math.floor(LATER.getTime() / 1000) });
  });

  it('rejects a tampered payload', () => {
    const [, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 1, pid: PID, role: 'educator', exp: 9999999999 })).toString('base64url');
    expect(verifySession(`${forged}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it('rejects a tampered or missing signature', () => {
    const [body, sig] = token.split('.') as [string, string];
    const flipped = sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A');
    expect(verifySession(`${body}.${flipped}`, SECRET, NOW)).toBeNull();
    expect(verifySession(`${body}.`, SECRET, NOW)).toBeNull();
    expect(verifySession(body, SECRET, NOW)).toBeNull();
    expect(verifySession(`${token}.extra`, SECRET, NOW)).toBeNull();
  });

  it('rejects the wrong secret', () => {
    expect(verifySession(token, `${SECRET}x`, NOW)).toBeNull();
  });

  it('rejects an expired token, including exactly at expiry', () => {
    expect(verifySession(token, SECRET, LATER)).toBeNull();
    expect(verifySession(token, SECRET, new Date(LATER.getTime() + 1))).toBeNull();
    expect(verifySession(token, SECRET, new Date(LATER.getTime() - 1000))).not.toBeNull();
  });

  it('rejects empty, null and garbage input without throwing', () => {
    for (const t of [null, undefined, '', '.', 'a.b', '%%%.%%%']) expect(verifySession(t, SECRET, NOW)).toBeNull();
  });

  it('rejects a correctly signed payload with a bad shape', () => {
    const sign = (o: unknown) => {
      const body = Buffer.from(JSON.stringify(o)).toString('base64url');
      return `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`;
    };
    expect(verifySession(sign({ v: 1, pid: PID, role: 'admin', exp: 9999999999 }), SECRET, NOW)).toBeNull();
    expect(verifySession(sign({ v: 1, pid: 'not-a-uuid', role: 'learner', exp: 9999999999 }), SECRET, NOW)).toBeNull();
    expect(verifySession(sign({ v: 2, pid: PID, role: 'learner', exp: 9999999999 }), SECRET, NOW)).toBeNull();
    expect(verifySession(sign({ v: 1, pid: PID, role: 'learner', exp: 'never' }), SECRET, NOW)).toBeNull();
    expect(verifySession(sign({ v: 1, pid: PID, role: 'learner', exp: 9999999999 }), SECRET, NOW)).not.toBeNull();
  });
});

describe('secret and cookies', () => {
  it('refuses a missing or short SESSION_SECRET', () => {
    expect(() => sessionSecret({})).toThrow(/SESSION_SECRET/);
    expect(() => sessionSecret({ SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
    expect(sessionSecret({ SESSION_SECRET: SECRET })).toBe(SECRET);
  });

  it('sets HttpOnly, SameSite=Lax, Path=/ and the expiry; Secure in production', () => {
    expect(cookieOptions(LATER, { NODE_ENV: 'production' })).toEqual({ httpOnly: true, sameSite: 'lax', secure: true, path: '/', expires: LATER });
    expect(cookieOptions(LATER, { NODE_ENV: 'development' }).secure).toBe(false);
  });

  it('uses one cookie per role and reads each by exact name', () => {
    expect(COOKIE_NAMES).toEqual({ learner: 'sr_learner', educator: 'sr_educator' });
    const header = 'other=1; sr_learner=L.tok; sr_educator=E.tok';
    expect(readCookie(header, 'sr_learner')).toBe('L.tok');
    expect(readCookie(header, 'sr_educator')).toBe('E.tok');
    expect(readCookie(header, 'sr_')).toBeNull();
    expect(readCookie(null, 'sr_learner')).toBeNull();
  });
});

describe('client address', () => {
  const spoof = { 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '6.6.6.6', forwarded: 'for=6.6.6.6', 'x-vercel-forwarded-for': '6.6.6.6' };

  it('trusts no forwarding header off the platform', () => {
    expect(clientAddress(headers(spoof), {})).toBeNull();
    expect(clientAddress(headers(spoof), { VERCEL: '0' })).toBeNull();
  });

  it('reads only the platform header on Vercel', () => {
    expect(clientAddress(headers({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '6.6.6.6' }), { VERCEL: '1' })).toBe('203.0.113.7');
    expect(clientAddress(headers({ 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '6.6.6.6' }), { VERCEL: '1' })).toBeNull();
  });

  it('puts every request without a trusted address into one bucket, and never stores the address', () => {
    expect(addrHash(null, SECRET)).toBe(addrHash(null, SECRET));
    expect(addrHash('203.0.113.7', SECRET)).not.toBe(addrHash(null, SECRET));
    expect(addrHash('203.0.113.7', SECRET)).not.toContain('203.0.113.7');
    expect(addrHash('203.0.113.7', SECRET)).not.toBe(addrHash('203.0.113.7', `${SECRET}x`));
  });
});

describe('same-origin check', () => {
  it('accepts only the page origin', () => {
    expect(sameOrigin('https://app.example', 'app.example')).toBe(true);
    expect(sameOrigin('http://localhost:3000', 'localhost:3000')).toBe(true);
  });

  it('rejects missing, null, malformed and foreign origins', () => {
    for (const o of [null, undefined, '', 'null', 'not a url', 'https://evil.example', 'https://app.example.evil.example', 'file:///x', 'https://app.example:8443']) {
      expect(sameOrigin(o, 'app.example')).toBe(false);
    }
    expect(sameOrigin('https://app.example', null)).toBe(false);
  });
});

describe('continueAsGuest guards that need no database', () => {
  const sql = (() => {
    throw new Error('database must not be reached');
  }) as unknown as Sql;
  const base = { sql, secret: SECRET, existingToken: null, host: 'app.example', address: null, now: NOW };

  it('refuses a cross-origin or origin-less call before any query', async () => {
    await expect(continueAsGuest('learner', { ...base, origin: 'https://evil.example' })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(continueAsGuest('learner', { ...base, origin: null })).rejects.toBeInstanceOf(GuestError);
  });

  it('refuses any role other than learner or educator', async () => {
    await expect(continueAsGuest('admin' as never, { ...base, origin: 'https://app.example' })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('takes no unit or profile id from the caller', () => {
    expect(continueAsGuest.length).toBe(2);
  });
});

describe('notice text (typed-only build)', () => {
  const text = NOTICE_LINES.join(' ');

  it('is versioned', () => {
    expect(NOTICE_VERSION).toBe('typed-1');
  });

  it('keeps the approved statements', () => {
    expect(text).toContain('training prototype');
    expect(text).toContain('synthetic');
    expect(text).toContain('Do not enter real patient information');
    expect(text).toContain("When you submit a hand-off for AI scoring, its text is stored in this prototype's database and sent to Anthropic's Claude.");
    expect(text).toContain('does not collect or record audio');
  });

  it('makes no retention promise and no validation claim', () => {
    expect(text).not.toMatch(/deleted|days|retention/i);
    expect(text).not.toMatch(/clinically validated|licensed|nurse-led|hospital-tested/i);
  });
});
