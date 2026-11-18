// Ticket B4 (REQ-FUNC-025, 026, 027, 129, 131; REQ-NONFUNC-005). Unit tests for lib/scoring.ts with fake
// providers and fake database dependencies: no network, no key, no database.

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const sdkCtor = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/sdk', () => ({
  default: class FakeAnthropic {
    messages = { countTokens: vi.fn(), create: vi.fn() };
    constructor(opts: unknown) {
      sdkCtor(opts);
    }
  },
}));

import { ModelActionError, ProviderError, runModelAction, type ModelActionDeps } from '@/lib/audit';
import type { Sql } from '@/lib/db';
import { resolveHandoffItems, type CausalKeyItem } from '@/lib/scoring/causal';
import {
  assertScoringConfig,
  buildCountRequest,
  buildScoringRequest,
  COMMENT_MAX,
  createSdkClient,
  cutComment,
  fakeClient,
  freezeRun,
  handleResponse,
  HandoffScore,
  marginPpm,
  plannedInputTokens,
  readScoringBounds,
  restoreTarget,
  runMetadata,
  scoringAttempts,
  scoringConfig,
  scoringProviderMode,
  ScoringConfigError,
  SCORING_ATTEMPTS,
  SCORING_MAX_DURATION_S,
  SCORING_PIPELINE_VERSION,
  SCORING_PROVIDER_TIMEOUT_MS,
  SCORING_SDK_VERSION,
  sddCoverage,
  usageOf,
  validateOffsets,
  StoreValidationError,
  type KeySnapshotItem,
  type RawResponse,
  type ScoringBounds,
} from '@/lib/scoring';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (f: string) => readFileSync(path.join(ROOT, f), 'utf8');

const BOUNDS: ScoringBounds = { model: 'claude-sonnet-5-5', maxInputTokens: 30_000, maxOutputTokens: 16_000, attempts: 2, marginPpm: 100_000 };
const ENV_OK = { SCORING_MODEL: 'claude-sonnet-5-5', SCORING_MAX_INPUT_TOKENS: '30000', SCORING_MAX_OUTPUT_TOKENS: '16000', SCORING_INPUT_MARGIN: '0.10' };

const P = randomUUID();
const C = randomUUID();
const R = randomUUID();
const snap = (id: string, o: Partial<KeySnapshotItem> = {}): KeySnapshotItem => ({
  id, parentId: null, urgencyClass: 'routine', ncjmmStep: 'recognize_cues', critical: false, keywords: [], label: `item ${id.slice(0, 4)}`,
  sbarSection: 'A', chartLineId: null, chartLine: null, ...o,
});
const ITEMS: KeySnapshotItem[] = [
  snap(P, { keywords: ['potassium'], urgencyClass: 'urgent', critical: true }),
  snap(C, { parentId: P, keywords: ['weak'], ncjmmStep: 'analyze_cues' }),
  snap(R, { keywords: ['allergy'], sbarSection: 'B' }),
];
const frozen = (o: { fake?: boolean; items?: KeySnapshotItem[] } = {}) =>
  freezeRun({ runId: randomUUID(), keyId: randomUUID(), keyVersion: '1.0', items: o.items ?? ITEMS, promptText: 'PROMPT', bounds: BOUNDS, env: {}, fake: o.fake ?? false });
const keyItems = (f = frozen()): CausalKeyItem[] => f.keySnapshot.map((i) => ({ id: i.id, parentId: i.parentId, urgencyClass: i.urgencyClass, ncjmmStep: i.ncjmmStep, critical: i.critical, keywords: i.keywords }));

const TRANSCRIPT = 'Potassium is 3.1 this morning. He says his legs feel weak. No known allergy.';
const goodOutput = () => ({
  items: [
    { keyItemId: P, verdict: 'covered', evidence: 'Potassium is 3.1 this morning.', comment: 'ok', certainty: 'high' },
    { keyItemId: C, verdict: 'covered', evidence: 'He says his legs feel weak.', comment: 'ok', certainty: 'high' },
    { keyItemId: R, verdict: 'missed', evidence: '', comment: 'ok', certainty: 'high' },
  ],
  sbarOrderComment: 'fine',
  cexComments: [],
});
const response = (text: string, stop = 'end_turn'): RawResponse => ({
  stop_reason: stop,
  content: [{ type: 'thinking' }, { type: 'text', text }],
  usage: { input_tokens: 100, output_tokens: 50 },
});

describe('request builder (SDD §7.5, CLAUDE.md §6)', () => {
  it('sends none of the banned settings, in the generation and the count body', () => {
    const f = frozen();
    for (const body of [buildScoringRequest(f, TRANSCRIPT), buildCountRequest(f, TRANSCRIPT)] as Record<string, unknown>[]) {
      for (const k of ['temperature', 'top_p', 'top_k', 'tool_choice', 'tools', 'fallbacks', 'thinking', 'betas', 'stop_sequences']) expect(body).not.toHaveProperty(k);
      const msgs = body.messages as { role: string }[];
      expect(msgs.map((m) => m.role)).toEqual(['user']);
    }
  });

  it('pins the model, max_tokens, effort and the structured-output format', () => {
    const body = buildScoringRequest(frozen(), TRANSCRIPT);
    expect(body.model).toBe('claude-sonnet-5-5');
    expect(body.max_tokens).toBe(16_000);
    expect(body.output_config.effort).toBe('medium');
    expect(body.output_config.format).toMatchObject({ type: 'json_schema' });
    expect(body.system).toBe('PROMPT');
    expect(buildCountRequest(frozen(), TRANSCRIPT)).not.toHaveProperty('max_tokens');
  });

  it('puts the transcript and key items inside tags, verbatim, without keywords, criticality or urgency', () => {
    const content = buildScoringRequest(frozen(), TRANSCRIPT).messages[0]!.content;
    expect(content).toContain(`<transcript>\n${TRANSCRIPT}\n</transcript>`);
    const keyBlock = /<key_items>\n([\s\S]*)\n<\/key_items>/.exec(content)![1]!;
    const sent = JSON.parse(keyBlock) as Record<string, unknown>[];
    expect(sent.map((i) => i.id)).toEqual([P, C, R]);
    for (const i of sent) expect(Object.keys(i).sort()).toEqual(['chartLine', 'id', 'label', 'ncjmmStep', 'parentId', 'sbarSection']);
  });

  it('the SDK client is built with retries off and the provider timeout', () => {
    sdkCtor.mockClear();
    createSdkClient('test-key');
    expect(sdkCtor).toHaveBeenCalledTimes(1);
    expect(sdkCtor).toHaveBeenCalledWith({ apiKey: 'test-key', maxRetries: 0, timeout: SCORING_PROVIDER_TIMEOUT_MS });
    expect(SCORING_PROVIDER_TIMEOUT_MS).toBe(30_000);
    expect(SCORING_ATTEMPTS).toBe(2);
  });

  it('the source never names a banned setting or a refusal fallback in lib/scoring.ts code', () => {
    const src = read('lib/scoring.ts').replace(/^\s*\/\/.*$/gm, '');
    expect(src).not.toMatch(/\b(temperature|top_p|top_k|tool_choice|fallbacks|budget_tokens|server-side-fallback)\b/);
    expect(src).not.toMatch(/role:\s*'assistant'/);
  });

  it('run metadata carries the identities, and `fake: true` only for fake runs', () => {
    const real = runMetadata(frozen());
    expect(real).toMatchObject({ schema: 1, model: 'claude-sonnet-5-5', sdkVersion: '1.7.0', effort: 'medium', thinking: 'adaptive', maxTokens: 16_000, promptVersion: 'handoff-score.v2', pipelineVersion: 'b4.3', buildId: 'local' });
    expect(real).not.toHaveProperty('fake');
    expect(runMetadata(frozen({ fake: true }))).toMatchObject({ fake: true });
  });

  it('the frozen run is immutable and hashes identify its inputs', () => {
    const f = frozen();
    expect(Object.isFrozen(f)).toBe(true);
    expect(Object.isFrozen(f.keySnapshot)).toBe(true);
    expect(Object.isFrozen(f.keySnapshot[0])).toBe(true);
    expect(f.promptHash).toBe(createHash('sha256').update('PROMPT').digest('hex'));
    expect(frozen().keyHash).toBe(f.keyHash);
    expect(frozen({ items: [ITEMS[0]!] }).keyHash).not.toBe(f.keyHash);
    expect(freezeRun({ runId: 'x', keyId: 'k', keyVersion: '1', items: ITEMS, promptText: 'P', bounds: BOUNDS, env: { VERCEL_GIT_COMMIT_SHA: 'abc123' }, fake: false }).buildId).toBe('abc123');
  });
});

describe('configuration', () => {
  it('fake provider: refused in production and any Vercel environment, unknown values refused', () => {
    expect(scoringProviderMode({})).toBe('real');
    expect(scoringProviderMode({ SCORING_FAKE_PROVIDER: '' })).toBe('real');
    expect(scoringProviderMode({ SCORING_FAKE_PROVIDER: 'ok', NODE_ENV: 'development' })).toBe('fake_ok');
    expect(scoringProviderMode({ SCORING_FAKE_PROVIDER: 'fail', NODE_ENV: 'test' })).toBe('fake_fail');
    for (const env of [
      { SCORING_FAKE_PROVIDER: 'ok', NODE_ENV: 'production' },
      { SCORING_FAKE_PROVIDER: 'ok', VERCEL: '1' },
      { SCORING_FAKE_PROVIDER: 'ok', VERCEL: '' },
      { SCORING_FAKE_PROVIDER: 'fail', VERCEL_ENV: 'preview' },
      { SCORING_FAKE_PROVIDER: 'ok', VERCEL_ENV: 'development' },
      { SCORING_FAKE_PROVIDER: 'yes' },
      { SCORING_FAKE_PROVIDER: 'OK' },
      { SCORING_FAKE_PROVIDER: 'real' },
    ]) {
      expect(() => scoringProviderMode(env)).toThrow(ScoringConfigError);
    }
  });

  it('bounds: all four values required; model must be claude-sonnet-5-5', () => {
    expect(readScoringBounds(ENV_OK)).toEqual({ model: 'claude-sonnet-5-5', maxInputTokens: 30_000, maxOutputTokens: 16_000, attempts: 2, marginPpm: 100_000 });
    expect(readScoringBounds({})).toBeNull();
    for (const k of Object.keys(ENV_OK)) expect(readScoringBounds({ ...ENV_OK, [k]: undefined })).toBeNull();
    expect(readScoringBounds({ ...ENV_OK, SCORING_MODEL: 'claude-opus-5-5' })).toBeNull();
    for (const bad of ['0', '-1', '1.5', '1e4', ' 300', 'abc', '9007199254740993']) expect(readScoringBounds({ ...ENV_OK, SCORING_MAX_INPUT_TOKENS: bad })).toBeNull();
  });

  it('calibration attempts: unset is two, "1" is one locally, refused in production and Vercel, other values give no bounds', () => {
    expect(scoringAttempts({})).toBe(2);
    expect(SCORING_ATTEMPTS).toBe(2);
    expect(scoringAttempts({ SCORING_CALIBRATION_ATTEMPTS: '1', NODE_ENV: 'development' })).toBe(1);
    expect(readScoringBounds(ENV_OK)!.attempts).toBe(2);
    expect(readScoringBounds({ ...ENV_OK, SCORING_CALIBRATION_ATTEMPTS: '1' })!.attempts).toBe(1);
    for (const bad of ['0', '2', '3', '', ' 1', '1.0', '01', 'one', '-1']) {
      expect(scoringAttempts({ SCORING_CALIBRATION_ATTEMPTS: bad })).toBeNull();
      expect(readScoringBounds({ ...ENV_OK, SCORING_CALIBRATION_ATTEMPTS: bad })).toBeNull();
    }
    for (const where of [{ NODE_ENV: 'production' }, { VERCEL: '1' }, { VERCEL: '' }, { VERCEL_ENV: 'preview' }, { VERCEL_ENV: 'production' }]) {
      for (const v of ['1', '2', '']) {
        expect(() => scoringAttempts({ SCORING_CALIBRATION_ATTEMPTS: v, ...where })).toThrow(ScoringConfigError);
        expect(() => readScoringBounds({ ...ENV_OK, SCORING_CALIBRATION_ATTEMPTS: v, ...where })).toThrow(ScoringConfigError);
      }
      // Unset: production and Vercel run normally with two attempts.
      expect(readScoringBounds({ ...ENV_OK, ...where })!.attempts).toBe(2);
    }
    // The route modules refuse to load (assertScoringConfig), not only the request.
    expect(() => assertScoringConfig({ SCORING_CALIBRATION_ATTEMPTS: '1', NODE_ENV: 'production' })).toThrow(ScoringConfigError);
    expect(() => assertScoringConfig({ SCORING_CALIBRATION_ATTEMPTS: '1', VERCEL: '1' })).toThrow(ScoringConfigError);
    expect(() => assertScoringConfig({ SCORING_CALIBRATION_ATTEMPTS: '1', VERCEL_ENV: 'preview' })).toThrow(ScoringConfigError);
    expect(() => assertScoringConfig({ SCORING_CALIBRATION_ATTEMPTS: '1', NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertScoringConfig({ NODE_ENV: 'production', VERCEL: '1' })).not.toThrow();
    // The run identity tells a one-attempt run from a two-attempt run.
    const one = readScoringBounds({ ...ENV_OK, SCORING_CALIBRATION_ATTEMPTS: '1' })!;
    expect(scoringConfig(one).attempts).toBe(1);
    expect(freezeRun({ runId: randomUUID(), keyId: randomUUID(), keyVersion: '1.0', items: ITEMS, promptText: 'PROMPT', bounds: one, env: {}, fake: false }).configHash).not.toBe(frozen().configHash);
    // One generation call is one HTTP request: SDK retries are off.
    sdkCtor.mockClear();
    createSdkClient('test-key');
    expect(sdkCtor).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0 }));
  });

  it('margin: a decimal from 0 to 1 with at most six places', () => {
    expect(marginPpm('0')).toBe(0);
    expect(marginPpm('0.10')).toBe(100_000);
    expect(marginPpm('0.000001')).toBe(1);
    expect(marginPpm('1')).toBe(1_000_000);
    expect(marginPpm('1.0')).toBe(1_000_000);
    for (const bad of ['1.000001', '1.5', '2', '.1', '0.1234567', '-0.1', '10%', '', undefined]) expect(marginPpm(bad)).toBeNull();
  });

  it('planned input is ceil(count × (1 + margin)), exactly', () => {
    expect(plannedInputTokens(1000, 100_000)).toBe(1100);
    expect(plannedInputTokens(999, 100_000)).toBe(1099); // 1098.9
    expect(plannedInputTokens(10, 100_000)).toBe(11);
    expect(plannedInputTokens(7, 0)).toBe(7);
    expect(plannedInputTokens(1, 1)).toBe(2); // 1.000001
    expect(plannedInputTokens(27_273, 100_000)).toBe(30_001); // above a 30,000 bound: refused before reservation
    expect(plannedInputTokens(27_272, 100_000)).toBe(30_000); // at the bound: allowed
    expect(() => plannedInputTokens(-1, 0)).toThrow();
    expect(() => plannedInputTokens(1.5, 0)).toThrow();
  });

  it('restoration targets: not_started stays, failed stays, a reclaimed stale running becomes failed', () => {
    expect(restoreTarget('not_started')).toBe('not_started');
    expect(restoreTarget('failed')).toBe('failed');
    expect(restoreTarget('running')).toBe('failed');
  });

  it('offsets are validated: 0 ≤ start < end ≤ transcript length, both or neither', () => {
    expect(() => validateOffsets(null, null, 'abc')).not.toThrow();
    expect(() => validateOffsets(0, 3, 'abc')).not.toThrow();
    for (const [s, e] of [[0, 4], [-1, 2], [2, 2], [3, 1], [0, null], [null, 2], [0.5, 2]] as [number | null, number | null][]) {
      expect(() => validateOffsets(s, e, 'abc')).toThrow(StoreValidationError);
    }
  });
});

describe('response handling: B3 exactly once per response', () => {
  it('a valid response is parsed, thinking skipped, B3 run once, and its own object returned', () => {
    const spy = vi.fn(resolveHandoffItems);
    const r = handleResponse(response(JSON.stringify(goodOutput())), TRANSCRIPT, keyItems(), spy);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(r.resolved).toBe(spy.mock.results[0]!.value);
    expect(Object.isFrozen(r.resolved)).toBe(true);
  });

  it.each([
    ['refusal', response(JSON.stringify(goodOutput()), 'refusal')],
    ['max_tokens', response(JSON.stringify(goodOutput()), 'max_tokens')],
    ['invalid_json', response('{not json')],
    ['schema_failure', response(JSON.stringify({ items: [] }))],
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), items: [{ ...goodOutput().items[0], verdict: 'blocked_by_unrecognized_cue' }] }))],
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), items: goodOutput().items.map((i, n) => (n === 0 ? { ...i, comment: 7 } : i)) }))],
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), sbarOrderComment: 7 }))],
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), sbarOrderComment: null }))],
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), cexComments: [{ domain: 'content', comment: 7 }] }))],
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), cexComments: null }))],
    // b4.3: a fourth mini-CEX entry is dropped only when it is valid; an invalid one still fails the response.
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), cexComments: [...['setting', 'content', 'organization'].map((domain) => ({ domain, comment: 'ok' })), { domain: 'bedside_manner', comment: 'ok' }] }))],
    ['schema_failure', response(JSON.stringify({ ...goodOutput(), cexComments: [...['setting', 'content', 'organization'].map((domain) => ({ domain, comment: 'ok' })), { domain: 'content' }] }))],
    ['causal_input', response(JSON.stringify({ ...goodOutput(), items: goodOutput().items.slice(0, 2) }))],
    ['causal_input', response(JSON.stringify({ ...goodOutput(), items: [...goodOutput().items, goodOutput().items[0]] }))],
    ['causal_input', response(JSON.stringify({ ...goodOutput(), items: [...goodOutput().items.slice(0, 2), { ...goodOutput().items[2], keyItemId: randomUUID() }] }))],
  ])('%s is a ProviderError that carries usage', (reason, raw) => {
    const spy = vi.fn(resolveHandoffItems);
    let err: unknown;
    try {
      handleResponse(raw, TRANSCRIPT, keyItems(), spy);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).message).toBe(reason);
    expect((err as ProviderError).usage).toEqual({ inputTokens: 100, outputTokens: 50 });
    expect((err as ProviderError).final).toBe(false);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
  });

  describe('display text (b4.3): shortened in code, the original HandoffScore is the final check', () => {
    const withComment = (comment: string) => ({ ...goodOutput(), items: goodOutput().items.map((i, n) => (n === 0 ? { ...i, comment } : i)) });
    const cex = (n: number, comment = 'ok') => ['setting', 'organization', 'communication', 'content', 'clinical_judgment'].slice(0, n).map((domain) => ({ domain, comment }));

    it('a 201-character item comment is accepted, stored form is 200, and the change is recorded; raw is untouched', () => {
      const out = withComment('x'.repeat(201));
      const r = handleResponse(response(JSON.stringify(out)), TRANSCRIPT, keyItems());
      expect(r.output.items[0]!.comment).toBe('x'.repeat(200));
      expect(r.adjustments).toEqual({ shortenedComments: [{ field: 'items.comment', keyItemId: out.items[0]!.keyItemId, originalLength: 201 }], droppedCexEntries: 0 });
      expect(HandoffScore.safeParse(r.output).success).toBe(true);
      expect(r.raw).toEqual(out);
      expect((r.raw as typeof out).items[0]!.comment).toHaveLength(201);
    });

    it('a cutoff that falls inside an emoji ends on a whole character (199 units), and passes the original schema', () => {
      const comment = 'x'.repeat(199) + '😀' + ' tail';
      expect(comment.charCodeAt(199)).toBeGreaterThanOrEqual(0xd800);
      expect(comment.charCodeAt(199)).toBeLessThanOrEqual(0xdbff);
      const r = handleResponse(response(JSON.stringify(withComment(comment))), TRANSCRIPT, keyItems());
      const stored = r.output.items[0]!.comment;
      expect(stored).toBe('x'.repeat(199));
      expect(stored).toHaveLength(199);
      // No lone surrogate: the stored text survives a UTF-8 round trip unchanged.
      expect(Buffer.from(stored, 'utf8').toString('utf8')).toBe(stored);
      expect(HandoffScore.safeParse(r.output).success).toBe(true);
      expect(r.adjustments.shortenedComments).toEqual([expect.objectContaining({ field: 'items.comment', originalLength: comment.length })]);
      // An emoji that ends exactly at the limit is kept whole.
      expect(cutComment('x'.repeat(198) + '😀' + 'yy')).toBe('x'.repeat(198) + '😀');
      expect(cutComment('x'.repeat(198) + '😀')).toHaveLength(COMMENT_MAX);
      // Text that was already malformed: a lone high surrogate at the cut is removed; the cut itself never
      // creates a lone surrogate, and it does not repair one the provider sent elsewhere.
      expect(cutComment('x'.repeat(199) + '\ud83d' + 'yy')).toBe('x'.repeat(199));
      expect(cutComment('x'.repeat(199) + '\ude00' + 'yy')).toBe('x'.repeat(199) + '\ude00');
    });

    it('exactly 200 characters and exactly three mini-CEX entries are untouched and nothing is recorded', () => {
      const out = { ...withComment('y'.repeat(200)), sbarOrderComment: 'z'.repeat(200), cexComments: cex(3, 'c'.repeat(200)) };
      const r = handleResponse(response(JSON.stringify(out)), TRANSCRIPT, keyItems());
      expect(r.output).toEqual(out);
      expect(r.adjustments).toEqual({ shortenedComments: [], droppedCexEntries: 0 });
    });

    it('four valid mini-CEX entries: the first three are kept and one drop is recorded, separately from shortening', () => {
      const out = { ...goodOutput(), sbarOrderComment: 's'.repeat(250), cexComments: [...cex(2), { domain: 'communication', comment: 'c'.repeat(300) }, { domain: 'content', comment: 'd'.repeat(999) }] };
      const r = handleResponse(response(JSON.stringify(out)), TRANSCRIPT, keyItems());
      expect(r.output.cexComments).toEqual([...cex(2), { domain: 'communication', comment: 'c'.repeat(200) }]);
      expect(r.output.sbarOrderComment).toBe('s'.repeat(200));
      expect(r.adjustments).toEqual({
        shortenedComments: [{ field: 'sbarOrderComment', originalLength: 250 }, { field: 'cexComments.comment', index: 2, originalLength: 300 }],
        droppedCexEntries: 1,
      });
      expect((r.raw as typeof out).cexComments).toHaveLength(4);
    });

    it('verdict, evidence, certainty and ids are never changed by shortening', () => {
      const out = withComment('x'.repeat(500));
      const r = handleResponse(response(JSON.stringify(out)), TRANSCRIPT, keyItems());
      const strip = (o: { items: { comment: string }[] }) => o.items.map(({ comment: _c, ...rest }) => rest);
      expect(strip(r.output)).toEqual(strip(out));
    });
  });

  it('usage counts every billed input category', () => {
    expect(usageOf({ stop_reason: 'end_turn', content: [], usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 3, cache_read_input_tokens: 2 } })).toEqual({ inputTokens: 15, outputTokens: 5 });
  });

  // runModelAction with its database steps replaced: the retry contract with real response handling.
  const fakeSql = {} as Sql;
  const deps = (): Partial<ModelActionDeps> => ({
    reserve: async () => 'action-1',
    startAttempt: vi.fn(async () => 1),
    writeAudit: vi.fn(async () => {}),
    cost: async () => 1n,
    settle: async () => 'settled' as const,
    log: () => {},
    env: {},
  });
  const spec = { actorId: randomUUID(), flow: 'handoff_score', bounds: { model: 'claude-sonnet-5-5', maxInputTokens: 100, maxOutputTokens: 100, attempts: 2 }, inputTokens: 50, runMetadata: { ...runMetadata(frozen()), maxTokens: 100 } };

  it.each(['refusal', 'max_tokens', 'schema', 'causal'])('a %s failure then a valid response: one retry, success on attempt 2', async (kind) => {
    const bad: Record<string, RawResponse> = {
      refusal: response('{}', 'refusal'),
      max_tokens: response('{', 'max_tokens'),
      schema: response(JSON.stringify({ items: 'x' })),
      causal: response(JSON.stringify({ ...goodOutput(), items: goodOutput().items.slice(1) })),
    };
    const spy = vi.fn(resolveHandoffItems);
    const kept = new Map<number, unknown>();
    const d = deps();
    const r = await runModelAction(fakeSql, spec, async (attempt) => {
      const raw = attempt === 1 ? bad[kind]! : response(JSON.stringify(goodOutput()));
      const parsed = handleResponse(raw, TRANSCRIPT, keyItems(), spy);
      kept.set(attempt, parsed.resolved);
      return { output: parsed.output, usage: usageOf(raw) };
    }, d);
    expect(r.attempts).toBe(2);
    expect(d.writeAudit).toHaveBeenCalledTimes(2);
    expect(kept.get(r.attempts)).toBe(spy.mock.results[spy.mock.results.length - 1]!.value);
  });

  it('with one attempt reserved, a retryable failure makes exactly one call (calibration probe)', async () => {
    const d = deps();
    const gen = vi.fn(async () => response(JSON.stringify({ items: 'x' })));
    const err = await runModelAction(fakeSql, { ...spec, bounds: { ...spec.bounds, attempts: 1 } }, async () => {
      const raw = await gen();
      handleResponse(raw, TRANSCRIPT, keyItems());
      return { output: null };
    }, d).catch((e: unknown) => e);
    expect(err).toMatchObject({ reason: 'provider_failed' });
    expect(gen).toHaveBeenCalledTimes(1);
    expect(d.startAttempt).toHaveBeenCalledTimes(1);
    expect(d.writeAudit).toHaveBeenCalledTimes(1);
  });

  it('two failures give provider_failed after exactly two calls', async () => {
    const d = deps();
    const gen = vi.fn(async () => response('{oops'));
    const err = await runModelAction(fakeSql, spec, async () => {
      const raw = await gen();
      handleResponse(raw, TRANSCRIPT, keyItems());
      return { output: null };
    }, d).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ModelActionError);
    expect(err).toMatchObject({ reason: 'provider_failed' });
    expect(gen).toHaveBeenCalledTimes(2);
  });
});

describe('coverage counts (never pass/fail)', () => {
  it('the four verdict categories plus underReview equal total', () => {
    const outputs = [
      goodOutput(),
      { ...goodOutput(), items: goodOutput().items.map((i) => ({ ...i, verdict: 'missed', evidence: '' })) },
      // A failed quote (held) and a held child.
      { ...goodOutput(), items: [{ ...goodOutput().items[0]!, evidence: 'Sodium is 140 today.' }, goodOutput().items[1]!, goodOutput().items[2]!] },
      // C28-style negation hold on the parent.
      { ...goodOutput(), items: [{ ...goodOutput().items[0]!, evidence: 'Potassium is 3.1 this morning.' }, goodOutput().items[1]!, goodOutput().items[2]!] },
    ];
    const transcripts = [TRANSCRIPT, TRANSCRIPT, TRANSCRIPT, 'Not sure that Potassium is 3.1 this morning. He says his legs feel weak.'];
    outputs.forEach((o, i) => {
      const r = handleResponse(response(JSON.stringify(o)), transcripts[i]!, keyItems());
      const c = r.resolved.coverage;
      expect(c.covered + c.partial + c.missed + c.blocked + c.underReview).toBe(c.total);
      expect(c.total).toBe(3);
      const sdd = sddCoverage(c);
      expect(Object.keys(sdd).sort()).toEqual(['blocked', 'covered', 'criticalGaps', 'missed', 'partial', 'total']);
      expect(r.resolved.items.filter((x) => x.needsReview)).toHaveLength(c.underReview);
    });
  });
});

describe('fake provider', () => {
  it('ok: deterministic, labeled, valid against the schema, quotes copied exactly from the hand-off', async () => {
    const f = frozen({ fake: true });
    const client = fakeClient('fake_ok', f, TRANSCRIPT);
    expect(client.fake).toBe(true);
    const n = await client.countTokens(buildCountRequest(f, TRANSCRIPT));
    expect(Number.isSafeInteger(n) && n > 0).toBe(true);
    const raw = await client.generate(buildScoringRequest(f, TRANSCRIPT));
    const text = raw.content.map((b) => b.text ?? '').join('');
    const out = HandoffScore.parse(JSON.parse(text));
    for (const i of out.items) if (i.verdict !== 'missed') expect(TRANSCRIPT).toContain(i.evidence);
    expect(out.items.map((i) => i.verdict)).toEqual(['covered', 'covered', 'covered']);
    expect(text).toContain('Fake scoring (local test, no model call).');
    expect(await client.generate(buildScoringRequest(f, TRANSCRIPT))).toEqual(raw);
  });

  it('fail: every response fails validation', async () => {
    const f = frozen({ fake: true });
    const raw = await fakeClient('fake_fail', f, TRANSCRIPT).generate(buildScoringRequest(f, TRANSCRIPT));
    expect(() => handleResponse(raw, TRANSCRIPT, keyItems(f))).toThrow(ProviderError);
  });

  it('building a fake client never constructs the SDK client', () => {
    sdkCtor.mockClear();
    const f = frozen({ fake: true });
    fakeClient('fake_ok', f, TRANSCRIPT);
    fakeClient('fake_fail', f, TRANSCRIPT);
    expect(sdkCtor).not.toHaveBeenCalled();
  });
});

describe('pipeline identity', () => {
  // lib/ai/anthropic.ts is pinned too (the SDK seam). A change to any pinned file fails here until the pins and SCORING_PIPELINE_VERSION are updated together.
  const PINS: Record<string, string> = {
    'lib/normalize.ts': '2c7954c5497087801efc46c0f41f14876a743ca047aa7d862d2933df67fc8230',
    'lib/scoring/quotes.ts': '49e98834bc6cc8f1256d4aaa254b397974a78fb6ef66874d368154bde92ed7b0',
    'lib/confidence.ts': '8988b78f5a0e3bbedde3ef4d29e82ed6b58464c5cfb8ff4516f5be1f74a7794d',
    'lib/scoring/causal.ts': '17c40c520eb4b45fd390fd53fcc9ef16436b4637a5c200b0139a062c8c0aff2f',
    'lib/scoring.ts': '6728ff42ffbba0ee7a375966288541e04be8ac084fa696a95b1fdd9fab3f92d8',
    'prompts/handoff-score.v2.md': '6d7c7155e8b6dff0d53aea6e8f7145687161a7170ac4e5c023ecf02ff18eee71',
    'lib/ai/anthropic.ts': 'bf01aaf7e544d4ba9f0df9db672b08c3654282a293c79a279e18676a98331e9e',
  };
  it(`pipeline version ${SCORING_PIPELINE_VERSION} matches the pinned source hashes`, () => {
    expect(SCORING_PIPELINE_VERSION).toBe('b4.3');
    const actual = Object.fromEntries(Object.keys(PINS).map((f) => [f, createHash('sha256').update(read(f)).digest('hex')]));
    expect(actual).toEqual(PINS);
  });

  it('the recorded SDK version is the one package.json pins', () => {
    const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
    expect(pkg.dependencies['@anthropic-ai/sdk']).toBe(SCORING_SDK_VERSION);
  });
});

describe('route files', () => {
  it.each(['app/api/attempts/[id]/submit/route.ts', 'app/api/attempts/[id]/rescore/route.ts'])('%s: maxDuration literal equals the constant, config asserted at load, one withApi POST', (f) => {
    const src = read(f);
    expect(src).toContain(`export const maxDuration = ${SCORING_MAX_DURATION_S};`);
    expect(src).toMatch(/^assertScoringConfig\(\);$/m);
    expect(src.match(/^export const POST = withApi\(/gm)).toHaveLength(1);
  });

  it('rescore uses its own options with an ownership rule; submit keeps the C27 branch before scoring', () => {
    expect(read('app/api/attempts/[id]/rescore/route.ts')).toContain('withApi(rescoreOptions, rescoreHandler)');
    const lib = read('lib/attempts.ts');
    expect(lib.indexOf('if (r.exception) return confirm;')).toBeGreaterThan(-1);
    expect(lib.indexOf('if (r.exception) return confirm;')).toBeLessThan(lib.indexOf("scoreAttempt(ctx.sql, ctx.session, r.attemptId, 'submit', scoring)"));
  });
});

describe('hand-off panel: scoring replies (components/handoff)', async () => {
  const ps = await import('@/components/handoff/panel-state');
  const labels = await import('@/components/handoff/labels');
  const A = randomUUID();
  const view = (scoringStatus: string, scoringNotice?: string) => ps.readScoringReply({ attemptId: A, status: 'submitted', scoringStatus, ...(scoringNotice ? { scoringNotice } : {}) })!;
  const scored = { attemptId: A, feedbackId: randomUUID(), status: 'submitted', scoringStatus: 'succeeded', coverage: { covered: 6, partial: 1, missed: 1, blocked: 2, total: 11, criticalGaps: 1 }, acuityInversionFlagged: true, underReviewCount: 1 };

  it('the retry route comes from the stored scoringStatus: failed → rescore, not_started and running → same-text submit', () => {
    for (const n of [undefined, 'paused', 'rate_limited', 'unavailable', 'failed']) expect(ps.retryRoute(view('failed', n))).toBe('rescore');
    for (const n of ['paused', 'rate_limited', 'unavailable']) expect(ps.retryRoute(view('not_started', n))).toBe('submit');
    // C27 fix: not_started with no notice is a confirmation that cannot start scoring: no retry.
    expect(view('not_started').closed).toBe(true);
    expect(ps.retryRoute(view('not_started'))).toBeNull();
    expect(ps.retryLabel(view('not_started'))).toBeNull();
    expect(ps.scoringMessage(view('not_started'))).toBe(labels.NOTICE_UNAVAILABLE);
    expect(ps.retryRoute(view('running'))).toBe('submit');
    expect(ps.retryRoute(view('failed', 'too_long_to_score'))).toBeNull();
    expect(ps.retryRoute(ps.readScoringReply(scored)!)).toBeNull();
    // The sequence of the paused-rescore test in tests/db/scoring.test.ts: each failed step goes to /rescore.
    expect(['failed', 'failed', 'succeeded'].map((st) => ps.retryRoute(view(st, st === 'failed' ? 'paused' : undefined)))).toEqual(['rescore', 'rescore', null]);
  });

  it('each reply state maps to its message; every message says the hand-off is saved; no pass or fail wording', () => {
    expect(ps.scoringMessage(ps.readScoringReply(scored))).toBe(labels.SAVED);
    expect(ps.scoringMessage(view('running'))).toBe(labels.SCORING_RUNNING);
    expect(ps.scoringMessage(view('not_started', 'paused'))).toBe(labels.NOTICE_PAUSED);
    expect(ps.scoringMessage(view('failed', 'paused'))).toBe(labels.NOTICE_PAUSED);
    expect(ps.scoringMessage(view('not_started', 'rate_limited'))).toBe(labels.NOTICE_RATE_LIMITED);
    expect(ps.scoringMessage(view('not_started', 'unavailable'))).toBe(labels.NOTICE_UNAVAILABLE);
    expect(ps.scoringMessage(view('failed', 'too_long_to_score'))).toBe(labels.NOTICE_TOO_LONG);
    expect(ps.scoringMessage(view('failed', 'failed'))).toBe(labels.NOTICE_NOT_SCORED);
    expect(ps.scoringMessage(view('failed'))).toBe(labels.NOTICE_NOT_SCORED);
    expect(ps.scoringMessage(view('not_started'))).toBe(labels.NOTICE_UNAVAILABLE);
    expect(ps.scoringMessage(null)).toBe(labels.SAVED);
    expect(labels.NOTICE_RATE_LIMITED).toContain("You've reached the practice limit for this hour. Try again later.");
    expect(labels.NOTICE_TOO_LONG).toMatch(/saved/);
    for (const m of [labels.SAVED, labels.SCORING_RUNNING, labels.NOTICE_PAUSED, labels.NOTICE_RATE_LIMITED, labels.NOTICE_UNAVAILABLE, labels.NOTICE_TOO_LONG, labels.NOTICE_NOT_SCORED, labels.SCORE_UNCONFIRMED, labels.SCORE_REFUSED]) {
      expect(m).not.toMatch(/not (been )?(saved|submitted)|was not submitted|\bpass|\bfail|score:/i);
    }
    expect(ps.retryLabel(view('running'))).toBe(labels.CHECK_AGAIN);
    expect(ps.retryLabel(view('failed', 'unavailable'))).toBe(labels.TRY_SCORING_AGAIN);
    expect(ps.retryLabel(view('failed', 'too_long_to_score'))).toBeNull();
    expect(labels.FAKE_SCORING).toBe('Fake scoring (local test, no model call)');
  });

  it('reads counts only from a succeeded reply; unexpected replies are null', () => {
    expect(ps.readScoringReply(scored)).toEqual({ scoringStatus: 'succeeded', notice: null, counts: scored.coverage, underReviewCount: 1, acuityInversionFlagged: true, fake: false });
    expect(ps.readScoringReply({ ...scored, fake: true })!.fake).toBe(true);
    expect(ps.readScoringReply({ ...scored, scoringStatus: 'failed' })!.counts).toBeNull();
    expect(ps.readScoringReply({ ...scored, coverage: { ...scored.coverage, total: -1 } })!.counts).toBeNull();
    expect(ps.readScoringReply({ ...scored, scoringNotice: 'surprise' })!.notice).toBeNull();
    for (const bad of [null, 'x', {}, { scoringStatus: 'done' }]) expect(ps.readScoringReply(bad)).toBeNull();
  });

  it('reducer: submit → failed view → check → succeeded view; a lost check keeps the view and says the text is saved', () => {
    let s = ps.panelReducer(ps.initialPanelState(A), { type: 'edit', text: 'hand-off' });
    s = ps.panelReducer(s, { type: 'submit' });
    s = ps.panelReducer(s, ps.submitAction({ kind: 'ok', data: { attemptId: A, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'failed' } }));
    expect(s).toMatchObject({ phase: 'submitted', checking: false, view: { scoringStatus: 'failed', notice: 'failed' } });
    s = ps.panelReducer(s, { type: 'check' });
    expect(s.checking).toBe(true);
    expect(ps.panelReducer(s, { type: 'start' })).toBe(s);
    const lost = ps.panelReducer(s, ps.checkAction({ kind: 'network' }));
    expect(lost).toMatchObject({ checking: false, error: labels.SCORE_UNCONFIRMED, view: { scoringStatus: 'failed' } });
    expect(ps.checkAction({ kind: 'http', status: 503, message: 'x' })).toEqual({ type: 'check_unknown' });
    expect(ps.checkAction({ kind: 'http', status: 409, message: 'x' })).toEqual({ type: 'check_refused' });
    expect(ps.checkAction({ kind: 'http', status: 404, message: null })).toEqual({ type: 'check_refused' });
    // A refusal (C27: scenario retired since the submission) says so and closes the retry; the text stays saved.
    const refused = ps.panelReducer(s, ps.checkAction({ kind: 'http', status: 404, message: null }));
    expect(refused).toMatchObject({ checking: false, error: labels.SCORE_REFUSED, view: { scoringStatus: 'failed', closed: true } });
    expect(ps.retryRoute(refused.view!)).toBeNull();
    expect(ps.retryLabel(refused.view)).toBeNull();
    expect(labels.SCORE_REFUSED).toMatch(/saved/);
    const done = ps.panelReducer(s, ps.checkAction({ kind: 'ok', data: scored }));
    expect(done).toMatchObject({ phase: 'submitted', checking: false, view: { scoringStatus: 'succeeded', counts: scored.coverage } });
    expect(ps.panelReducer(done, { type: 'check' }).checking).toBe(false); // nothing to retry
    const tooLong = ps.panelReducer(ps.panelReducer(ps.panelReducer(ps.initialPanelState(A), { type: 'edit', text: 'x' }), { type: 'submit' }),
      ps.submitAction({ kind: 'ok', data: { attemptId: A, status: 'submitted', scoringStatus: 'failed', scoringNotice: 'too_long_to_score' } }));
    expect(ps.panelReducer(tooLong, { type: 'check' }).checking).toBe(false);
    const fresh = ps.panelReducer(done, { type: 'start' });
    expect(ps.panelReducer(fresh, { type: 'started', attemptId: randomUUID(), carry: false })).toMatchObject({ view: null, checking: false, text: '' });
  });

  it('the panel source sends the retry through retryRoute and shows counts, never a single score', () => {
    const panel = read('components/handoff/HandoffPanel.tsx');
    expect(panel).toContain('const route = retryRoute(view);');
    expect(panel).toContain("route === 'rescore'");
    expect(panel).toContain('`/api/attempts/${attemptId}/rescore`');
    expect(panel).not.toMatch(/percent|%\}|score\s*=|\/\s*c\.total/i);
  });
});

describe('hand-off panel: the C27 "Check again" loop (fix of Nov 17)', async () => {
  const ps = await import('@/components/handoff/panel-state');
  const labels = await import('@/components/handoff/labels');
  const scoring = await import('@/lib/scoring');
  const A = randomUUID();
  const reply = (scoringStatus: string, extra: Record<string, unknown> = {}) => ({ attemptId: A, status: 'submitted', scoringStatus, ...extra });
  const T0 = 1_000_000;
  const submittedRunning = () => {
    let s = ps.panelReducer(ps.initialPanelState(A), { type: 'edit', text: 'x' });
    s = ps.panelReducer(s, { type: 'submit' });
    return ps.panelReducer(s, ps.submitAction({ kind: 'ok', data: reply('running') }, T0));
  };
  const checkAt = (s: ReturnType<typeof submittedRunning>, data: unknown, at: number) =>
    ps.panelReducer(ps.panelReducer(s, { type: 'check' }), ps.checkAction({ kind: 'ok', data }, at));

  it('the bound equals the lease plus maxDuration in lib/scoring.ts', () => {
    expect(ps.RUNNING_GIVE_UP_MS).toBe(scoring.SCORING_LEASE_MS + scoring.SCORING_MAX_DURATION_S * 1000);
  });

  it('Check again is offered while running is younger than the bound; the first sighting is kept', () => {
    let s = submittedRunning();
    expect(s.runningSince).toBe(T0);
    s = checkAt(s, reply('running'), T0 + 60_000);
    expect(s).toMatchObject({ runningSince: T0, error: null });
    expect(ps.retryLabel(s.view)).toBe(labels.CHECK_AGAIN);
    s = checkAt(s, reply('running'), T0 + ps.RUNNING_GIVE_UP_MS - 1);
    expect(ps.retryRoute(s.view!)).toBe('submit');
  });

  it('a running reply at or after the bound closes the check with a true message (C27 loop resolved)', () => {
    let s = submittedRunning();
    s = checkAt(s, reply('running'), T0 + ps.RUNNING_GIVE_UP_MS);
    expect(s).toMatchObject({ checking: false, error: null, view: { scoringStatus: 'running', closed: true } });
    expect(ps.retryRoute(s.view!)).toBeNull();
    expect(ps.retryLabel(s.view)).toBeNull();
    expect(ps.panelReducer(s, { type: 'check' })).toBe(s);
    // One status line (a live region), Sim's wording of Nov 18; it no longer invites a check.
    expect(ps.scoringMessage(s.view)).toBe('Your hand-off is saved. This page has stopped checking for a score.');
    expect(labels.SCORE_GAVE_UP).toBe('Your hand-off is saved. This page has stopped checking for a score.');
    expect(labels.SCORE_GAVE_UP).not.toMatch(/\bpass|\bfail|not (been )?(saved|submitted)/i);
    // Starting a new attempt is still possible.
    expect(ps.panelReducer(s, { type: 'start' }).phase).toBe('starting');
  });

  it('a normal outcome before the bound ends the running phase and clears the timer', () => {
    let s = submittedRunning();
    s = checkAt(s, reply('succeeded', { feedbackId: randomUUID(), coverage: { covered: 1, partial: 0, missed: 0, blocked: 0, total: 1, criticalGaps: 0 }, underReviewCount: 0 }), T0 + 150_000);
    expect(s).toMatchObject({ runningSince: null, error: null, view: { scoringStatus: 'succeeded' } });
    // running again later (another reclaim) starts a new timer
    let t = submittedRunning();
    t = checkAt(t, reply('failed', { scoringNotice: 'failed' }), T0 + 10);
    expect(t.runningSince).toBeNull();
    expect(ps.retryRoute(t.view!)).toBe('rescore');
  });

  it('C27 not_started from a check closes the retry; C27 failed is refused on /rescore (404)', () => {
    let s = ps.panelReducer(ps.initialPanelState(A), { type: 'edit', text: 'x' });
    s = ps.panelReducer(s, { type: 'submit' });
    s = ps.panelReducer(s, ps.submitAction({ kind: 'ok', data: reply('not_started', { scoringNotice: 'paused' }) }, T0));
    expect(ps.retryRoute(s.view!)).toBe('submit');
    s = checkAt(s, reply('not_started'), T0 + 5);
    expect(s.view).toMatchObject({ closed: true });
    expect(ps.retryLabel(s.view)).toBeNull();
    expect(ps.scoringMessage(s.view)).toBe(labels.NOTICE_UNAVAILABLE);
  });

  it('the panel passes the reply time to both actions', () => {
    const panel = read('components/handoff/HandoffPanel.tsx');
    expect(panel).toContain('Date.now()));');
    expect(panel).toContain('dispatch(checkAction(o, Date.now()));');
  });
});
