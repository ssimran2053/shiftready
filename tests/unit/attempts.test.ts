// Ticket A5 (REQ-FUNC-018, 019, 020, 021, 023, 037). No database, no browser.
// Text rules, browser draft storage, panel state, and the two routes' refusals through the real
// wrapper (createApi) with the real options and handlers. Behavior that needs Postgres
// (atomic start, the lock, concurrency) is in tests/db/attempts.test.ts.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { clearDraft, clearRecovery, draftKey, openDrafts, recoveryKey, saveDraft, saveRecovery, type StorageLike } from '@/components/handoff/draft';
import * as labels from '@/components/handoff/labels';
import { initialPanelState, mergeRecovery, panelReducer, submitAction, type PanelAction, type PanelState } from '@/components/handoff/panel-state';
import { createApi, NOTICE_REQUIRED, type ApiDeps } from '@/lib/api';
import { startAttemptHandler, startAttemptOptions, submitAttemptHandler, submitAttemptOptions } from '@/lib/attempts';
import type { Role, Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';
import { HANDOFF_MAX_CHARS, handoffCounterText, handoffLength, handoffTextMessage, validateHandoffText } from '@/lib/handoff-text';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

const GRIN = String.fromCodePoint(0x1f600);
const ZWJ = String.fromCodePoint(0x200d);
/** Man, woman, girl joined into one visible emoji: five code points. */
const FAMILY = [0x1f468, 0x1f469, 0x1f467].map((c) => String.fromCodePoint(c)).join(ZWJ);
const HIGH = String.fromCharCode(0xd83d);
const LOW = String.fromCharCode(0xde00);
const NUL = String.fromCharCode(0);

describe('hand-off text rules', () => {
  it('the limit is 4,000 (Sim, Nov 15)', () => {
    expect(HANDOFF_MAX_CHARS).toBe(4000);
  });

  it('counts a line break as 1 however it is written', () => {
    expect(handoffLength('a\nb')).toBe(3);
    expect(handoffLength('a\r\nb')).toBe(3);
    expect(handoffLength('a\rb')).toBe(3);
    expect(handoffLength('a\r\n\r\nb')).toBe(4);
    expect(handoffLength('a\n\rb')).toBe(4);
  });

  it('counts code points: one emoji is 1, a joined emoji counts each part', () => {
    expect(GRIN.length).toBe(2);
    expect(handoffLength(GRIN)).toBe(1);
    expect(handoffLength(FAMILY)).toBe(5);
    expect(handoffLength('')).toBe(0);
    expect(handoffLength('K 3.1')).toBe(5);
  });

  it('accepts exactly 4,000 and refuses 4,001, without changing the text', () => {
    expect(validateHandoffText('a'.repeat(4000))).toEqual({ ok: true, length: 4000 });
    expect(validateHandoffText('a'.repeat(4001))).toEqual({ ok: false, problem: 'too_long', length: 4001 });
  });

  it('applies the same limit to emoji and line breaks', () => {
    expect(validateHandoffText(GRIN.repeat(4000))).toEqual({ ok: true, length: 4000 });
    expect(validateHandoffText(GRIN.repeat(4001)).ok).toBe(false);
    expect(validateHandoffText(`x${'\r\n'.repeat(3999)}`)).toEqual({ ok: true, length: 4000 });
    expect(validateHandoffText(`x${'\r\n'.repeat(4000)}`)).toEqual({ ok: false, problem: 'too_long', length: 4001 });
  });

  it('refuses empty and whitespace-only text', () => {
    for (const t of ['', ' ', '\n', ' \t\r\n ', String.fromCharCode(0xa0)]) {
      expect(validateHandoffText(t), JSON.stringify(t)).toMatchObject({ ok: false, problem: 'empty' });
    }
    expect(validateHandoffText(' a ')).toEqual({ ok: true, length: 3 });
  });

  it('refuses a NUL character and half a surrogate pair', () => {
    for (const t of [`a${NUL}b`, `a${HIGH}`, `${LOW}a`, `a${HIGH}b`, `${LOW}${HIGH}`]) {
      expect(validateHandoffText(t)).toMatchObject({ ok: false, problem: 'invalid' });
    }
    expect(validateHandoffText(`${HIGH}${LOW}`)).toEqual({ ok: true, length: 1 });
  });

  it('words the messages and the counter', () => {
    expect(handoffTextMessage('empty', 0)).toBe('Type your hand-off before submitting.');
    expect(handoffTextMessage('too_long', 4001)).toBe('Your hand-off is 4,001 characters. The limit is 4,000.');
    expect(handoffTextMessage('invalid', 3)).toBe('Your hand-off contains characters that cannot be saved.');
    expect(handoffCounterText(0)).toBe('0 / 4,000');
    expect(handoffCounterText(4001)).toBe('4,001 / 4,000');
  });
});

// ---- Draft storage ----

class FakeStorage implements StorageLike {
  map = new Map<string, string>();
  failRead = false;
  failWrite = false;
  writes = 0;
  get length() {
    if (this.failRead) throw new Error('denied');
    return this.map.size;
  }
  key(i: number) {
    if (this.failRead) throw new Error('denied');
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    if (this.failRead) throw new Error('denied');
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.failWrite) throw new Error('quota');
    this.writes += 1;
    this.map.set(k, v);
  }
  removeItem(k: string) {
    if (this.failWrite) throw new Error('quota');
    this.writes += 1;
    this.map.delete(k);
  }
}

const P1 = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const P2 = 'aaaaaaaa-0000-4000-8000-0000000000a2';
const S1 = 'bbbbbbbb-0000-4000-8000-000000000001';
const S2 = 'bbbbbbbb-0000-4000-8000-000000000002';
const A1 = 'cccccccc-0000-4000-8000-000000000001';
const A2 = 'cccccccc-0000-4000-8000-000000000002';
const ids = { profileId: P1, scenarioId: S1 };

describe('draft storage (sessionStorage rules)', () => {
  it('keys a draft by learner, scenario and attempt, and recovery text by learner and scenario', () => {
    expect(draftKey(ids, A1)).toBe(`sr:draft:v1:${P1}:${S1}:${A1}`);
    expect(recoveryKey(ids)).toBe(`sr:recover:v1:${P1}:${S1}`);
  });

  it('restores the draft of the confirmed open attempt after a reload', () => {
    const s = new FakeStorage();
    expect(saveDraft(s, ids, A1, 'bp 84/50')).toBe(true);
    expect(openDrafts(s, ids, A1)).toEqual({ available: true, draft: 'bp 84/50', recovery: null });
  });

  it('reads nothing when the server confirms no open attempt, and deletes that stale draft', () => {
    const s = new FakeStorage();
    saveDraft(s, ids, A1, 'old');
    expect(openDrafts(s, ids, null)).toEqual({ available: true, draft: null, recovery: null });
    expect(s.map.size).toBe(0);
  });

  it('never returns the draft of another attempt, and deletes it', () => {
    const s = new FakeStorage();
    saveDraft(s, ids, A1, 'for attempt 1');
    expect(openDrafts(s, ids, A2).draft).toBeNull();
    expect(s.map.has(draftKey(ids, A1))).toBe(false);
  });

  it("never returns another learner's draft or recovery text, and deletes both", () => {
    const s = new FakeStorage();
    const other = { profileId: P2, scenarioId: S1 };
    saveDraft(s, other, A1, 'other learner draft');
    saveRecovery(s, other, 'other learner recovery');
    expect(openDrafts(s, ids, A1)).toEqual({ available: true, draft: null, recovery: null });
    expect(s.map.size).toBe(0);
  });

  it("keeps this learner's draft on another scenario", () => {
    const s = new FakeStorage();
    const elsewhere = { profileId: P1, scenarioId: S2 };
    saveDraft(s, elsewhere, A2, 'other scenario');
    openDrafts(s, ids, null);
    expect(s.map.get(draftKey(elsewhere, A2))).toBe('other scenario');
  });

  it('clears the draft after a confirmed submission and keeps it otherwise', () => {
    const s = new FakeStorage();
    saveDraft(s, ids, A1, 'text');
    // A failed or unconfirmed submit calls nothing: the entry is still there.
    expect(s.map.get(draftKey(ids, A1))).toBe('text');
    expect(clearDraft(s, ids, A1)).toBe(true);
    expect(s.map.size).toBe(0);
  });

  it('an emptied box removes the entry', () => {
    const s = new FakeStorage();
    saveDraft(s, ids, A1, 'x');
    saveDraft(s, ids, A1, '');
    expect(s.map.size).toBe(0);
  });

  it('keeps recovery text across reloads, apart from any draft, until it is cleared', () => {
    const s = new FakeStorage();
    saveRecovery(s, ids, 'unsent');
    clearDraft(s, ids, A1);
    // Reload: the attempt is submitted, so the server confirms no open attempt.
    expect(openDrafts(s, ids, null)).toEqual({ available: true, draft: null, recovery: 'unsent' });
    // Reload with a new open attempt: recovery is offered, not restored as that attempt's draft.
    expect(openDrafts(s, ids, A2)).toEqual({ available: true, draft: null, recovery: 'unsent' });
    expect(clearRecovery(s, ids)).toBe(true);
    expect(openDrafts(s, ids, A2).recovery).toBeNull();
  });

  it('reports unavailable storage without throwing: missing, unreadable, unwritable', () => {
    expect(openDrafts(null, ids, A1)).toEqual({ available: false, draft: null, recovery: null });
    expect(saveDraft(null, ids, A1, 'x')).toBe(false);
    const unreadable = new FakeStorage();
    unreadable.failRead = true;
    expect(openDrafts(unreadable, ids, A1)).toEqual({ available: false, draft: null, recovery: null });
    const full = new FakeStorage();
    full.failWrite = true;
    expect(saveDraft(full, ids, A1, 'x')).toBe(false);
    expect(clearDraft(full, ids, A1)).toBe(false);
    expect(saveRecovery(full, ids, 'x')).toBe(false);
    expect(clearRecovery(full, ids)).toBe(false);
  });

  it('opening writes nothing when there is nothing stale', () => {
    const s = new FakeStorage();
    saveDraft(s, ids, A1, 'kept');
    const before = s.writes;
    openDrafts(s, ids, A1);
    expect(s.writes).toBe(before);
  });
});

// ---- Panel state ----

const run = (s: PanelState, ...actions: PanelAction[]) => actions.reduce(panelReducer, s);
const editing = (text: string) => run(initialPanelState(A1), { type: 'edit', text });

describe('panel state', () => {
  it('starts idle without an open attempt and editing with one', () => {
    expect(initialPanelState(null)).toMatchObject({ phase: 'idle', attemptId: null, text: '' });
    expect(initialPanelState(A1)).toMatchObject({ phase: 'editing', attemptId: A1, text: '' });
  });

  it('a stored draft fills an empty box', () => {
    expect(run(initialPanelState(A1), { type: 'stored', draft: 'saved', recovery: null }).text).toBe('saved');
  });

  it('a stored draft never overwrites text already entered', () => {
    expect(run(editing('typed first'), { type: 'stored', draft: 'saved', recovery: null }).text).toBe('typed first');
  });

  it('a stored draft is ignored when there is no open attempt', () => {
    expect(run(initialPanelState(null), { type: 'stored', draft: 'saved', recovery: null })).toMatchObject({ phase: 'idle', text: '' });
  });

  it('the text is editable only while editing', () => {
    const submitting = run(editing('one'), { type: 'submit' });
    expect(run(submitting, { type: 'edit', text: 'two' }).text).toBe('one');
    const done = run(submitting, { type: 'submit_ok' });
    expect(done.phase).toBe('submitted');
    expect(run(done, { type: 'edit', text: 'two' }).text).toBe('one');
    expect(run(done, { type: 'submit' }).phase).toBe('submitted');
  });

  it('a lost reply keeps the text, read-only, and the retry sends the same attempt and text', () => {
    const lost = run(editing('my hand-off'), { type: 'submit' }, submitAction({ kind: 'network' }));
    expect(lost).toMatchObject({ phase: 'unconfirmed', attemptId: A1, text: 'my hand-off', error: labels.SUBMIT_UNCONFIRMED });
    expect(run(lost, { type: 'edit', text: 'changed' }).text).toBe('my hand-off');
    const retry = run(lost, { type: 'submit' });
    expect(retry).toMatchObject({ phase: 'submitting', attemptId: A1, text: 'my hand-off' });
    // The server saved the first one and answers the repeat with success.
    expect(run(retry, submitAction({ kind: 'ok', data: {} }))).toMatchObject({ phase: 'submitted', text: 'my hand-off', error: null });
  });

  it('a server error is also an unknown outcome', () => {
    expect(submitAction({ kind: 'http', status: 503, message: 'x' })).toEqual({ type: 'submit_unknown' });
    expect(submitAction({ kind: 'http', status: 500, message: null })).toEqual({ type: 'submit_unknown' });
  });

  it('a correctable refusal returns to editing with the text and the server message', () => {
    const s = run(editing('x'), { type: 'submit' }, submitAction({ kind: 'http', status: 400, message: 'Your hand-off is 4,001 characters. The limit is 4,000.' }));
    expect(s).toMatchObject({ phase: 'editing', text: 'x', error: 'Your hand-off is 4,001 characters. The limit is 4,000.' });
    expect(submitAction({ kind: 'http', status: 401, message: null })).toEqual({ type: 'submit_rejected', message: labels.GENERIC_ERROR });
  });

  it('a confirmed conflict locks the editor and turns the text into recovery text', () => {
    const s = run(editing('unsent'), { type: 'submit' }, submitAction({ kind: 'http', status: 409, message: 'whatever' }));
    expect(s).toMatchObject({ phase: 'locked', text: '', recovery: 'unsent', error: labels.ATTEMPT_CONFLICT });
    // Locked for good: no edit, no submit.
    expect(run(s, { type: 'edit', text: 'a' }, { type: 'submit' })).toEqual(s);
  });

  it('an attempt that is gone locks the same way', () => {
    const s = run(editing('unsent'), { type: 'submit' }, submitAction({ kind: 'http', status: 404, message: null }));
    expect(s).toMatchObject({ phase: 'locked', recovery: 'unsent', error: labels.ATTEMPT_GONE });
  });

  it('a second refused attempt adds to the unsent text and never replaces it (review finding 1)', () => {
    const open = run(initialPanelState(A2), { type: 'stored', draft: null, recovery: 'first unsent' });
    const locked = run(open, { type: 'edit', text: 'second unsent' }, { type: 'submit' }, submitAction({ kind: 'http', status: 409, message: null }));
    expect(locked).toMatchObject({ phase: 'locked', text: '', recovery: 'first unsent\n\nsecond unsent' });
    expect(mergeRecovery(null, 'a')).toBe('a');
    expect(mergeRecovery('a', 'b')).toBe('a\n\nb');
    expect(mergeRecovery('a', '')).toBe('a');
    expect(mergeRecovery('a', 'a')).toBe('a');
    expect(mergeRecovery('', 'b')).toBe('b');
  });

  it('recovery text moves into a new attempt and is then gone', () => {
    const locked = run(editing('unsent'), { type: 'submit' }, submitAction({ kind: 'http', status: 409, message: null }));
    const moved = run(locked, { type: 'start' }, { type: 'started', attemptId: A2, carry: true });
    expect(moved).toMatchObject({ phase: 'editing', attemptId: A2, text: 'unsent', recovery: null, error: null });
  });

  it('a failed start keeps the recovery text and the locked state', () => {
    const locked = run(editing('unsent'), { type: 'submit' }, submitAction({ kind: 'http', status: 409, message: null }));
    expect(run(locked, { type: 'start' }, { type: 'start_failed', message: 'no' })).toMatchObject({ phase: 'locked', recovery: 'unsent', error: 'no' });
  });

  it('recovery text found after a reload is offered, not put into any editor', () => {
    const idle = run(initialPanelState(null), { type: 'stored', draft: null, recovery: 'unsent' });
    expect(idle).toMatchObject({ phase: 'idle', text: '', recovery: 'unsent' });
    const open = run(initialPanelState(A2), { type: 'stored', draft: null, recovery: 'unsent' });
    expect(open).toMatchObject({ phase: 'editing', text: '', recovery: 'unsent' });
  });

  it('copying into an open attempt needs an empty box', () => {
    const open = run(initialPanelState(A2), { type: 'stored', draft: null, recovery: 'unsent' });
    expect(run(open, { type: 'copy_recovery' })).toMatchObject({ text: 'unsent', recovery: null });
    const busy = run(open, { type: 'edit', text: 'new words' }, { type: 'copy_recovery' });
    expect(busy).toMatchObject({ text: 'new words', recovery: 'unsent', error: labels.BOX_NOT_EMPTY });
  });

  it('discarding removes the recovery text; from the locked state the panel returns to Start', () => {
    const locked = run(editing('unsent'), { type: 'submit' }, submitAction({ kind: 'http', status: 409, message: null }));
    expect(run(locked, { type: 'discard_recovery' })).toMatchObject({ phase: 'idle', attemptId: null, text: '', recovery: null, error: null });
    const open = run(initialPanelState(A2), { type: 'stored', draft: 'd', recovery: 'unsent' }, { type: 'discard_recovery' });
    expect(open).toMatchObject({ phase: 'editing', text: 'd', recovery: null });
  });

  it('a retry after submission is a new attempt with an empty box (F037)', () => {
    const done = run(editing('first'), { type: 'submit' }, { type: 'submit_ok' });
    expect(run(done, { type: 'start' }, { type: 'started', attemptId: A2, carry: false })).toMatchObject({ phase: 'editing', attemptId: A2, text: '' });
  });
});

// ---- Routes through the real wrapper ----

const ORIGIN = 'https://app.example';
const UNIT = 'aaaaaaaa-0000-4000-8000-000000000001';
const EDUCATOR = 'aaaaaaaa-0000-4000-8000-0000000000e1';

function setup(over: Partial<Session> = {}, ownerOf: (attemptId: string) => string | null = () => P1) {
  const ownerLookups: string[] = [];
  const begin = vi.fn(async () => ({ status: 'not_found' }));
  // attemptOwner is the only query that runs outside the handlers' transaction.
  const sql = Object.assign(
    async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      const id = String(values[0]);
      ownerLookups.push(id);
      const owner = ownerOf(id);
      return owner ? [{ learner_id: owner }] : [];
    },
    { begin },
  ) as unknown as Sql;
  const session = (role: Role): Session => ({
    profileId: role === 'learner' ? P1 : EDUCATOR,
    role,
    unitId: UNIT,
    isGuest: true,
    noticeAccepted: true,
    expiresAt: new Date('2026-12-01T00:00:00Z'),
    ...over,
  });
  const deps: ApiDeps = {
    sql: () => sql,
    secret: () => 'x'.repeat(40),
    now: () => new Date('2026-11-16T12:00:00Z'),
    loadSession: (async (_sql: Sql, token: string | null | undefined, role: Role) => (token === `ok-${role}` ? session(role) : null)) as unknown as ApiDeps['loadSession'],
    log: vi.fn(),
  };
  const withApi = createApi(deps);
  return {
    start: withApi(startAttemptOptions, startAttemptHandler),
    submit: withApi(submitAttemptOptions, submitAttemptHandler),
    begin,
    ownerLookups,
  };
}

const LEARNER_COOKIE = 'sr_learner=ok-learner';
function post(body: unknown, o: { cookie?: string; origin?: string | null } = {}): Request {
  const h = new Headers({ host: 'app.example' });
  if (o.cookie) h.set('cookie', o.cookie);
  if (o.origin !== null) h.set('origin', o.origin ?? ORIGIN);
  return new Request(`${ORIGIN}/api/attempts`, { method: 'POST', headers: h, body: JSON.stringify(body) });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const error = async (res: Response) => ((await res.json()) as { error: { code: string; message: string } }).error;
const GOOD = { transcript: 'Bed 12 hand-off', inputMode: 'typed' };

describe('POST /api/attempts and POST /api/attempts/:id/submit: refusals before any write', () => {
  it('no cookie is unauthorized', async () => {
    const t = setup();
    expect((await t.start(post({ scenarioId: S1 }))).status).toBe(401);
    expect((await t.submit(post(GOOD), params(A1))).status).toBe(401);
    expect(t.begin).not.toHaveBeenCalled();
  });

  it('an educator cookie alone is unauthorized', async () => {
    const t = setup();
    const cookie = 'sr_educator=ok-educator';
    expect((await t.start(post({ scenarioId: S1 }, { cookie }))).status).toBe(401);
    expect((await t.submit(post(GOOD, { cookie }), params(A1))).status).toBe(401);
    expect(t.begin).not.toHaveBeenCalled();
  });

  it('a missing or foreign Origin is forbidden', async () => {
    const t = setup();
    for (const origin of [null, 'https://evil.example']) {
      expect((await t.start(post({ scenarioId: S1 }, { cookie: LEARNER_COOKIE, origin }))).status).toBe(403);
      expect((await t.submit(post(GOOD, { cookie: LEARNER_COOKIE, origin }), params(A1))).status).toBe(403);
    }
    expect(t.begin).not.toHaveBeenCalled();
  });

  it('a notice that is not accepted (or not current) is forbidden with the notice message', async () => {
    const t = setup({ noticeAccepted: false });
    const a = await t.start(post({ scenarioId: S1 }, { cookie: LEARNER_COOKIE }));
    const b = await t.submit(post(GOOD, { cookie: LEARNER_COOKIE }), params(A1));
    expect([a.status, b.status]).toEqual([403, 403]);
    expect((await error(a)).message).toBe(NOTICE_REQUIRED);
    expect(t.begin).not.toHaveBeenCalled();
  });

  it('start refuses invalid input', async () => {
    const t = setup();
    for (const body of [{}, { scenarioId: 'nope' }, { scenarioId: S1, extra: 1 }, { scenarioId: S1, learnerId: P2 }, { scenarioId: 7 }]) {
      const res = await t.start(post(body, { cookie: LEARNER_COOKIE }));
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(t.begin).not.toHaveBeenCalled();
  });

  it('submit refuses invalid input: missing or wrong fields, voice modes, unknown keys', async () => {
    const t = setup();
    const bad = [
      {},
      { inputMode: 'typed' },
      { transcript: 'x' },
      { transcript: 7, inputMode: 'typed' },
      { transcript: 'x', inputMode: 'voice' },
      { transcript: 'x', inputMode: 'mixed' },
      { transcript: 'x', inputMode: 'typed', audio: 'AAAA' },
      { transcript: 'x', inputMode: 'typed', scoringStatus: 'succeeded' },
    ];
    for (const body of bad) {
      const res = await t.submit(post(body, { cookie: LEARNER_COOKIE }), params(A1));
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(t.begin).not.toHaveBeenCalled();
  });

  it('submit needs a well-formed id from the URL', async () => {
    const t = setup();
    expect((await t.submit(post(GOOD, { cookie: LEARNER_COOKIE }), params('not-a-uuid'))).status).toBe(400);
    // No route parameter and no id at all.
    expect((await t.submit(post(GOOD, { cookie: LEARNER_COOKIE }))).status).toBe(400);
    expect(t.ownerLookups).toEqual([]);
  });

  it('the URL id decides which attempt is meant: a body id cannot override it', async () => {
    const t = setup({}, (id) => (id === A1 ? P1 : P2));
    // URL names the caller's attempt, body names someone else's: the caller's is used.
    await t.submit(post({ ...GOOD, id: A2 }, { cookie: LEARNER_COOKIE }), params(A1));
    expect(t.ownerLookups).toEqual([A1]);
    // URL names someone else's attempt, body names the caller's: refused as not found, nothing started.
    const res = await t.submit(post({ ...GOOD, id: A1 }, { cookie: LEARNER_COOKIE }), params(A2));
    expect(res.status).toBe(404);
    expect(t.ownerLookups).toEqual([A1, A2]);
    expect(t.begin).toHaveBeenCalledTimes(1);
  });

  it("another learner's attempt and an unknown attempt both look missing", async () => {
    const other = setup({}, () => P2);
    const none = setup({}, () => null);
    const a = await other.submit(post(GOOD, { cookie: LEARNER_COOKIE }), params(A1));
    const b = await none.submit(post(GOOD, { cookie: LEARNER_COOKIE }), params(A1));
    expect([a.status, b.status]).toEqual([404, 404]);
    expect(await error(a)).toEqual(await error(b));
    expect(other.begin).not.toHaveBeenCalled();
  });

  it('a learner session without a unit is forbidden', async () => {
    const t = setup({ unitId: null });
    expect((await t.start(post({ scenarioId: S1 }, { cookie: LEARNER_COOKIE }))).status).toBe(403);
    expect((await t.submit(post(GOOD, { cookie: LEARNER_COOKIE }), params(A1))).status).toBe(403);
    expect(t.begin).not.toHaveBeenCalled();
  });

  it('guests may use both routes only through declared rules; submit keeps the owner rule', () => {
    expect(startAttemptOptions).toMatchObject({ role: 'learner', guestMutation: 'session' });
    expect(submitAttemptOptions).toMatchObject({ role: 'learner', guestMutation: 'target' });
    expect(typeof submitAttemptOptions.owner).toBe('function');
    expect('allowWithoutNotice' in startAttemptOptions || 'allowWithoutNotice' in submitAttemptOptions).toBe(false);
  });
});

// ---- Source checks ----

describe('A5 source', () => {
  /** Code only: the file's comments name the tables it must not read. */
  const lib = read('lib/attempts.ts')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const handoff = ['HandoffPanel.tsx', 'draft.ts', 'panel-state.ts', 'labels.ts'].map((f) => read(`components/handoff/${f}`)).join('\n');

  it('the route files bind exactly the tested options and handlers', () => {
    expect(read('app/api/attempts/route.ts')).toContain('export const POST = withApi(startAttemptOptions, startAttemptHandler);');
    expect(read('app/api/attempts/[id]/submit/route.ts')).toContain('export const POST = withApi(submitAttemptOptions, submitAttemptHandler);');
  });

  it('makes no model call and reserves no model action', () => {
    expect(lib).not.toMatch(/runModelAction|reserveModelAction|reserve_action|@anthropic-ai|lib\/ai\//);
  });

  it('reads no key, secret, feedback or scenario_json (attempt-first rule, F020)', () => {
    expect(lib).not.toMatch(/scenario_secrets|scoring_key|feedback_items|from feedback|join feedback|scenario_json|cue_json|script_json/);
    // B4 (Nov 17): the panel now reads `coverage` counts from the submit reply, which exists only after
    // submission; it still requests no key, cue or secret (Sim to confirm this narrowing).
    expect(handoff).not.toMatch(/scenario_secrets|scoring_key|resultsTitle|cueMatcher/);
  });

  it('holds no audio or voice code (F023, by inspection)', () => {
    expect(`${lib}\n${handoff}`).not.toMatch(/<audio|MediaRecorder|getUserMedia|AudioContext|SpeechRecognition|deepgram/i);
  });

  // B4 (Nov 17): the three-field reply remains for the C27 exception and when scoring refuses after a save.
  it('the confirmation reply has exactly three fields and no feedback or coverage', () => {
    expect(lib).toContain("const confirm: SubmitConfirmRes = { attemptId: r.attemptId, status: 'submitted', scoringStatus: r.scoringStatus };");
    expect(lib).toContain('if (r.exception) return confirm;');
    expect(lib).toContain('return { attemptId: r.attemptId, kind: r.kind };');
  });

  it('the submitted message is the approved one and nothing says scoring is queued or running', () => {
    expect(labels.SUBMITTED).toBe('Submitted. Scoring is not available yet.');
    for (const text of Object.values(labels)) {
      expect(text).not.toMatch(/queued|in progress|being scored|will be scored|pass|fail|score:/i);
    }
  });

  it('the panel saves nothing before the stored draft has been read, and never truncates input', () => {
    const panel = read('components/handoff/HandoffPanel.tsx');
    expect(panel).toContain('if (restored.current && state.phase ===');
    expect(panel).not.toMatch(/maxLength|\.slice\(|\.substring\(/);
    expect(panel).toContain("readOnly={state.phase !== 'editing'}");
    // Review finding 1 and 4: the stored recovery text is merged, and a second click sends nothing.
    expect(panel).toContain('saveRecovery(storage.current, ids, mergeRecovery(recovery, text))');
    expect(panel).toContain('if (!attemptId || inFlight.current) return;');
  });

  it('uses sessionStorage only, never localStorage or a cookie', () => {
    expect(handoff).toContain('window.sessionStorage');
    expect(handoff).not.toMatch(/localStorage|document\.cookie|indexedDB/);
  });
});
