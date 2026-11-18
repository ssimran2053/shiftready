// Ticket B4 (REQ-FUNC-025, 026, 027, 129, 131 output check; REQ-NONFUNC-005). Scores a submitted typed hand-off:
// one Sonnet structured-output call with at most one retry, B1-B3 once per response, one stored feedback.
// Contract: the approved plan of Nov 17 (Part A), SDD §5.2, §7, §7.5; KNOWN_ISSUES C22, C24, C27-C30.
//
// Order: authorize → claim (new run id) → both kill switches → bounds → frozen run input → token-count
// preflight (audited, nothing reserved) → reserve → at most two generation calls → B3 once per response →
// store in one transaction guarded by the run id. Every write after the claim is conditional on this run id.
//
// Code alone sets every verdict hold, tier, notice and state. Model text never chooses a notice.
// Never sent: temperature, top_p, top_k, tool_choice, tools, fallbacks, an assistant prefill (CLAUDE.md §6).
// No refusal fallback (Sim, Nov 17).

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { createAnthropicClient, jsonOutputFormat } from '@/lib/ai/anthropic';
import { ApiFailure, type ApiContext, type ApiOptions } from '@/lib/api';
import {
  logPreflight,
  ModelActionError,
  ProviderError,
  runModelAction,
  type ModelActionDeps,
  type RunMetadata,
  type Usage,
} from '@/lib/audit';
import { attemptOwner, isUuid, type Session } from '@/lib/auth';
import type { TransactionSql } from 'postgres';
import type { Sql } from '@/lib/db';

/** A client or a transaction. */
type Db = Sql | TransactionSql;
import { killSwitchOn, LimitError, type ModelBounds } from '@/lib/rate-limit';
import {
  CausalInputError,
  CUT_WINDOW_CHUNKS,
  MAX_CUT_CANDIDATES,
  MAX_OTHER_OCCURRENCES,
  MAX_WIDENINGS,
  resolveHandoffItems,
  splitSentences,
  type CausalKeyItem,
  type Coverage,
  type ResolvedHandoff,
  type UrgencyClass,
} from '@/lib/scoring/causal';

// ---------------------------------------------------------------------------
// Settings. Demo defaults (Sim, Nov 17), not SRS constants; Part B measures them.
// ---------------------------------------------------------------------------

/** Changes with any change to the pinned pipeline files (tests/unit/score-route.test.ts). */
export const SCORING_PIPELINE_VERSION = 'b4.3';
export const SCORING_PROMPT_VERSION = 'handoff-score.v2';
export const SCORING_REQUIRED_MODEL = 'claude-sonnet-5-5';
export const SCORING_EFFORT = 'medium';
/** The installed SDK (package.json pins it exactly; a test checks they agree). */
export const SCORING_SDK_VERSION = '1.7.0';
/** One retry: at most two generation calls, both reserved up front. SDK retries are off. */
export const SCORING_ATTEMPTS = 2;
/** Display comments are stored at no more than this many UTF-16 units (SDD §7.5). */
export const COMMENT_MAX = 200;
/** At most this many mini-CEX comments are stored (SDD §7.5). */
export const CEX_MAX = 3;
export const SCORING_PROVIDER_TIMEOUT_MS = 30_000;
/** Route maxDuration in seconds; the two route files repeat it as a literal (Next needs a static value). */
export const SCORING_MAX_DURATION_S = 90;
/** A run whose claim is older than this may be reclaimed. Expiry only permits a reclaim. */
export const SCORING_LEASE_MS = 120_000;
export const SCORING_FLOW = 'handoff_score';
export const SCORING_PREFLIGHT_FLOW = 'handoff_score_preflight';
const SBAR_ORDER = ['S', 'B', 'A', 'R', 'READBACK'];

// ---------------------------------------------------------------------------
// Structured output (SDD §7.5)
// ---------------------------------------------------------------------------

const VERDICT = z.enum(['covered', 'partial', 'missed']);
const CERTAINTY = z.enum(['high', 'medium', 'low']);
const CEX_DOMAIN = z.enum(['setting', 'organization', 'communication', 'content', 'clinical_judgment', 'professionalism']);

/** The contract (SDD §7.5): sent to the API as the output format, and the final check before B3 and storage. */
export const HandoffScore = z.object({
  items: z.array(
    z.object({
      keyItemId: z.string().uuid(),
      verdict: VERDICT,
      evidence: z.string(),
      comment: z.string().max(COMMENT_MAX),
      certainty: CERTAINTY,
    }),
  ),
  sbarOrderComment: z.string().max(COMMENT_MAX),
  cexComments: z.array(z.object({ domain: CEX_DOMAIN, comment: z.string().max(COMMENT_MAX) })).max(CEX_MAX),
});
export type HandoffScoreOutput = z.infer<typeof HandoffScore>;

/**
 * First check of a provider response (Sim, Nov 18; pipeline b4.3). The API does not enforce string lengths
 * or array sizes (the SDK removes them from the schema it sends), so a response is not failed for a long
 * display comment or a fourth mini-CEX entry. Everything else is as strict as HandoffScore: every item and
 * every mini-CEX entry, including a fourth or later one, must be valid.
 */
const HandoffScoreLenient = z.object({
  items: z.array(z.object({ keyItemId: z.string().uuid(), verdict: VERDICT, evidence: z.string(), comment: z.string(), certainty: CERTAINTY })),
  sbarOrderComment: z.string(),
  cexComments: z.array(z.object({ domain: CEX_DOMAIN, comment: z.string() })),
});

export type ShortenedComment =
  | { field: 'items.comment'; keyItemId: string; originalLength: number }
  | { field: 'sbarOrderComment'; originalLength: number }
  | { field: 'cexComments.comment'; index: number; originalLength: number };
/** What code changed in the provider's display text before storage. The audit row keeps the response as returned. */
export type OutputAdjustments = { shortenedComments: ShortenedComment[]; droppedCexEntries: number };

/** At most COMMENT_MAX UTF-16 units, never ending inside a surrogate pair. */
export function cutComment(s: string): string {
  if (s.length <= COMMENT_MAX) return s;
  const last = s.charCodeAt(COMMENT_MAX - 1);
  return s.slice(0, last >= 0xd800 && last <= 0xdbff ? COMMENT_MAX - 1 : COMMENT_MAX);
}

/** Shortens display comments and keeps the first CEX_MAX mini-CEX entries. Verdicts, evidence and ids are untouched. */
export function shortenDisplayText(o: z.infer<typeof HandoffScoreLenient>): { output: z.infer<typeof HandoffScoreLenient>; adjustments: OutputAdjustments } {
  const shortenedComments: ShortenedComment[] = [];
  const items = o.items.map((i) => {
    if (i.comment.length <= COMMENT_MAX) return i;
    shortenedComments.push({ field: 'items.comment', keyItemId: i.keyItemId, originalLength: i.comment.length });
    return { ...i, comment: cutComment(i.comment) };
  });
  if (o.sbarOrderComment.length > COMMENT_MAX) shortenedComments.push({ field: 'sbarOrderComment', originalLength: o.sbarOrderComment.length });
  const cexComments = o.cexComments.slice(0, CEX_MAX).map((c, index) => {
    if (c.comment.length <= COMMENT_MAX) return c;
    shortenedComments.push({ field: 'cexComments.comment', index, originalLength: c.comment.length });
    return { ...c, comment: cutComment(c.comment) };
  });
  return {
    output: { items, sbarOrderComment: cutComment(o.sbarOrderComment), cexComments },
    adjustments: { shortenedComments, droppedCexEntries: Math.max(0, o.cexComments.length - CEX_MAX) },
  };
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export class ScoringConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScoringConfigError';
  }
}

export type ProviderMode = 'real' | 'fake_ok' | 'fake_fail';

const isSet = (v: string | undefined) => v !== undefined;

/**
 * `SCORING_FAKE_PROVIDER=ok|fail` (Sim, Nov 17): local Part A checks only. Refused in production and in any
 * Vercel environment, and an unknown value is refused. Never falls back to the real provider.
 */
export function scoringProviderMode(env: Record<string, string | undefined> = process.env): ProviderMode {
  const v = env.SCORING_FAKE_PROVIDER;
  if (v === undefined || v === '') return 'real';
  if (env.NODE_ENV === 'production' || isSet(env.VERCEL) || isSet(env.VERCEL_ENV)) {
    throw new ScoringConfigError('SCORING_FAKE_PROVIDER is set in a production or Vercel environment. Remove it; scoring refuses to run.');
  }
  if (v === 'ok') return 'fake_ok';
  if (v === 'fail') return 'fake_fail';
  throw new ScoringConfigError('SCORING_FAKE_PROVIDER must be "ok" or "fail" (local checks only). Scoring refuses to run.');
}

/**
 * `SCORING_CALIBRATION_ATTEMPTS=1` (Sim, Nov 18): local calibration only. One generation call and no retry,
 * so a stop rule can be read before a second paid call. Unset means SCORING_ATTEMPTS. Set to anything in
 * production or a Vercel environment, it is refused. Any other value is null (bounds unset: `unavailable`).
 */
export function scoringAttempts(env: Record<string, string | undefined> = process.env): number | null {
  const v = env.SCORING_CALIBRATION_ATTEMPTS;
  if (v === undefined) return SCORING_ATTEMPTS;
  if (env.NODE_ENV === 'production' || isSet(env.VERCEL) || isSet(env.VERCEL_ENV)) {
    throw new ScoringConfigError('SCORING_CALIBRATION_ATTEMPTS is set in a production or Vercel environment. Remove it; scoring refuses to run.');
  }
  return v === '1' ? 1 : null;
}

/** Called when a scoring route module loads, so a misconfigured server refuses to start the route. */
export function assertScoringConfig(env: Record<string, string | undefined> = process.env): void {
  scoringProviderMode(env);
  scoringAttempts(env);
}

/** `marginPpm`: the input margin in parts per million, so the planned input is exact integer arithmetic. */
export type ScoringBounds = ModelBounds & { marginPpm: number };

const positiveInt = (v: string | undefined): number | null => {
  if (v === undefined || !/^[1-9][0-9]*$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
};

/** "0.10" → 100000. A decimal from 0 to 1 with at most six places; anything else is null. */
export function marginPpm(v: string | undefined): number | null {
  if (v === undefined) return null;
  const m = /^(0|1)(?:\.([0-9]{1,6}))?$/.exec(v);
  if (!m) return null;
  const ppm = Number(m[1]) * 1_000_000 + Number((m[2] ?? '').padEnd(6, '0'));
  return ppm <= 1_000_000 ? ppm : null;
}

/** Bounds from the environment, or null when any is unset or malformed (reply `unavailable`). */
export function readScoringBounds(env: Record<string, string | undefined> = process.env): ScoringBounds | null {
  if (env.SCORING_MODEL !== SCORING_REQUIRED_MODEL) return null;
  const maxInputTokens = positiveInt(env.SCORING_MAX_INPUT_TOKENS);
  const maxOutputTokens = positiveInt(env.SCORING_MAX_OUTPUT_TOKENS);
  const ppm = marginPpm(env.SCORING_INPUT_MARGIN);
  const attempts = scoringAttempts(env);
  if (maxInputTokens === null || maxOutputTokens === null || ppm === null || attempts === null) return null;
  return { model: SCORING_REQUIRED_MODEL, maxInputTokens, maxOutputTokens, attempts, marginPpm: ppm };
}

/** Planned reservation input: ceil(count × (1 + margin)), exact. */
export function plannedInputTokens(count: number, ppm: number): number {
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(ppm) || ppm < 0 || ppm > 1_000_000) throw new LimitError('invalid_amount');
  const scaled = BigInt(count) * BigInt(1_000_000 + ppm);
  return Number((scaled + 999_999n) / 1_000_000n);
}

// ---------------------------------------------------------------------------
// Frozen run input
// ---------------------------------------------------------------------------

export type KeySnapshotItem = {
  id: string;
  parentId: string | null;
  urgencyClass: UrgencyClass;
  ncjmmStep: string;
  critical: boolean;
  keywords: string[];
  label: string;
  sbarSection: string;
  chartLineId: string | null;
  chartLine: string | null;
};

export type FrozenRun = {
  runId: string;
  keyId: string;
  keyVersion: string;
  keySnapshot: readonly KeySnapshotItem[];
  keyHash: string;
  promptText: string;
  promptHash: string;
  configHash: string;
  bounds: ScoringBounds;
  buildId: string;
  fake: boolean;
};

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

let promptCache: string | null = null;
export function loadPromptText(): string {
  if (promptCache === null) promptCache = readFileSync(new URL('../prompts/handoff-score.v2.md', import.meta.url), 'utf8');
  return promptCache;
}

/** Everything the request depends on except the transcript and the key. Hashed into configHash. */
export function scoringConfig(bounds: ScoringBounds) {
  return {
    pipelineVersion: SCORING_PIPELINE_VERSION,
    model: bounds.model,
    effort: SCORING_EFFORT,
    thinking: 'adaptive',
    maxOutputTokens: bounds.maxOutputTokens,
    maxInputTokens: bounds.maxInputTokens,
    attempts: bounds.attempts,
    marginPpm: bounds.marginPpm,
    timeoutMs: SCORING_PROVIDER_TIMEOUT_MS,
    leaseMs: SCORING_LEASE_MS,
    b3: { CUT_WINDOW_CHUNKS, MAX_WIDENINGS, MAX_CUT_CANDIDATES, MAX_OTHER_OCCURRENCES },
  };
}

async function loadKey(sql: Sql, scenarioId: string): Promise<{ keyId: string; keyVersion: string; items: KeySnapshotItem[] } | null> {
  const keys = await sql<{ id: string; version: string }[]>`
    select id, version from scoring_keys where scenario_id = ${scenarioId} and purpose = 'handoff' and status = 'approved'`;
  if (keys.length !== 1) return null;
  const key = keys[0]!;
  const rows = await sql<
    { id: string; parent_cue_item_id: string | null; urgency_class: UrgencyClass; ncjmm_step: string; critical: boolean; keywords: string[];
      label: string; sbar_section: string; chart_line_id: string | null; line_no: number | null; line_label: string | null; line_value: string | null }[]
  >`
    select i.id, i.parent_cue_item_id, i.urgency_class, i.ncjmm_step, i.critical, i.keywords, i.label, i.sbar_section, i.chart_line_id,
           c.line_no, c.label as line_label, c.value as line_value
      from scoring_key_items i left join chart_lines c on c.id = i.chart_line_id
     where i.key_id = ${key.id}
     order by array_position(${SBAR_ORDER}::text[], i.sbar_section), c.line_no nulls last, i.id`;
  if (rows.length === 0) return null;
  return {
    keyId: key.id,
    keyVersion: key.version,
    items: rows.map((r) => ({
      id: r.id,
      parentId: r.parent_cue_item_id,
      urgencyClass: r.urgency_class,
      ncjmmStep: r.ncjmm_step,
      critical: r.critical,
      keywords: [...r.keywords],
      label: r.label,
      sbarSection: r.sbar_section,
      chartLineId: r.chart_line_id,
      chartLine: r.line_no === null ? null : `#${r.line_no} ${r.line_label}: ${r.line_value}`,
    })),
  };
}

export function freezeRun(p: {
  runId: string;
  keyId: string;
  keyVersion: string;
  items: KeySnapshotItem[];
  promptText: string;
  bounds: ScoringBounds;
  env: Record<string, string | undefined>;
  fake: boolean;
}): FrozenRun {
  const keySnapshot = Object.freeze(p.items.map((i) => Object.freeze({ ...i, keywords: Object.freeze([...i.keywords]) as unknown as string[] })));
  return Object.freeze({
    runId: p.runId,
    keyId: p.keyId,
    keyVersion: p.keyVersion,
    keySnapshot,
    keyHash: sha256(JSON.stringify(keySnapshot)),
    promptText: p.promptText,
    promptHash: sha256(p.promptText),
    configHash: sha256(JSON.stringify(scoringConfig(p.bounds))),
    bounds: p.bounds,
    buildId: p.env.VERCEL_GIT_COMMIT_SHA || 'local',
    fake: p.fake,
  });
}

export const causalKeyItems = (frozen: FrozenRun): CausalKeyItem[] =>
  frozen.keySnapshot.map((i) => ({
    id: i.id,
    parentId: i.parentId,
    urgencyClass: i.urgencyClass,
    ncjmmStep: i.ncjmmStep,
    critical: i.critical,
    keywords: i.keywords,
  }));

// ---------------------------------------------------------------------------
// Request builder
// ---------------------------------------------------------------------------

/** The key items as the model sees them. Keywords, criticality and urgency stay with code. */
export function keyItemsForModel(frozen: FrozenRun) {
  return frozen.keySnapshot.map((i) => ({
    id: i.id,
    label: i.label,
    sbarSection: i.sbarSection,
    ncjmmStep: i.ncjmmStep,
    parentId: i.parentId,
    chartLine: i.chartLine,
  }));
}

export function userContent(frozen: FrozenRun, transcript: string): string {
  return `<key_items>\n${JSON.stringify(keyItemsForModel(frozen), null, 2)}\n</key_items>\n\n<transcript>\n${transcript}\n</transcript>`;
}

export function buildScoringRequest(frozen: FrozenRun, transcript: string) {
  return {
    model: frozen.bounds.model,
    max_tokens: frozen.bounds.maxOutputTokens,
    system: frozen.promptText,
    messages: [{ role: 'user' as const, content: userContent(frozen, transcript) }],
    output_config: { effort: SCORING_EFFORT as 'medium', format: jsonOutputFormat(HandoffScore) },
  };
}
export type ScoringRequest = ReturnType<typeof buildScoringRequest>;

/** The same body without max_tokens, for messages.countTokens. */
export function buildCountRequest(frozen: FrozenRun, transcript: string) {
  const { max_tokens: _omit, ...rest } = buildScoringRequest(frozen, transcript);
  return rest;
}
export type CountRequest = ReturnType<typeof buildCountRequest>;

export function runMetadata(frozen: FrozenRun): RunMetadata & Record<string, unknown> {
  return {
    schema: 1,
    model: frozen.bounds.model,
    sdkVersion: SCORING_SDK_VERSION,
    effort: SCORING_EFFORT,
    thinking: 'adaptive',
    maxTokens: frozen.bounds.maxOutputTokens,
    promptVersion: SCORING_PROMPT_VERSION,
    promptHash: frozen.promptHash,
    pipelineVersion: SCORING_PIPELINE_VERSION,
    buildId: frozen.buildId,
    keyHash: frozen.keyHash,
    configHash: frozen.configHash,
    ...(frozen.fake ? { fake: true } : {}),
  };
}

// ---------------------------------------------------------------------------
// Provider clients
// ---------------------------------------------------------------------------

/** The response fields B4 reads. */
export type RawResponse = {
  stop_reason: string | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
  usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };
};

export type ScoringClient = {
  readonly fake: boolean;
  countTokens(body: CountRequest): Promise<number>;
  generate(body: ScoringRequest): Promise<RawResponse>;
};

export type SdkLike = {
  messages: {
    countTokens(body: CountRequest): Promise<{ input_tokens: number }>;
    create(body: ScoringRequest): Promise<RawResponse>;
  };
};

/** The only place the SDK client is constructed. SDK retries off; one timeout per call. */
export function createSdkClient(apiKey: string): SdkLike {
  const client = createAnthropicClient(apiKey, SCORING_PROVIDER_TIMEOUT_MS);
  return {
    messages: {
      countTokens: (body) => client.messages.countTokens(body),
      create: (body) => client.messages.create(body) as Promise<RawResponse>,
    },
  };
}

export function realClient(sdk: SdkLike): ScoringClient {
  return {
    fake: false,
    countTokens: async (body) => (await sdk.messages.countTokens(body)).input_tokens,
    generate: (body) => sdk.messages.create(body),
  };
}

export const FAKE_COMMENT = 'Fake scoring (local test, no model call).';

/**
 * Deterministic local stand-in for both token counting and generation. `ok`: each key item is `covered`
 * with the first sentence of the hand-off that contains one of its keywords, copied exactly, else `missed`.
 * `fail`: an output that fails validation on every attempt. No network, no key.
 */
export function fakeClient(mode: 'fake_ok' | 'fake_fail', frozen: FrozenRun, transcript: string): ScoringClient {
  const estimate = (v: unknown) => Math.max(1, Math.ceil(JSON.stringify(v).length / 4));
  return {
    fake: true,
    countTokens: async (body) => estimate(body),
    generate: async (body) => {
      let text: string;
      if (mode === 'fake_fail') {
        text = JSON.stringify({ fake: true, invalid: 'fake provider failure' });
      } else {
        const sentences = splitSentences(transcript).map((r) => transcript.slice(r.start, r.end).trim()).filter((s) => s !== '');
        const output: HandoffScoreOutput = {
          items: frozen.keySnapshot.map((k) => {
            const words = k.keywords.map((w) => w.toLowerCase()).filter((w) => w !== '');
            const hit = sentences.find((s) => words.some((w) => s.toLowerCase().includes(w)));
            return hit
              ? { keyItemId: k.id, verdict: 'covered' as const, evidence: hit, comment: FAKE_COMMENT, certainty: 'medium' as const }
              : { keyItemId: k.id, verdict: 'missed' as const, evidence: '', comment: FAKE_COMMENT, certainty: 'medium' as const };
          }),
          sbarOrderComment: FAKE_COMMENT,
          cexComments: [],
        };
        text = JSON.stringify(output);
      }
      return {
        stop_reason: 'end_turn',
        content: [{ type: 'text', text }],
        usage: { input_tokens: estimate(body), output_tokens: Math.max(1, Math.ceil(text.length / 4)) },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Response handling: B3 exactly once per provider response
// ---------------------------------------------------------------------------

export class RunSupersededError extends ProviderError {
  constructor() {
    super('run_superseded', undefined, true);
    this.name = 'RunSupersededError';
  }
}

export function usageOf(r: RawResponse): Usage {
  const u = r.usage;
  // Conservative: every billed input category counts as input.
  const input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  return { inputTokens: input, outputTokens: u.output_tokens };
}

/** `raw`: the provider's JSON as returned (for the audit row). `output`: after shortening, valid against HandoffScore. */
export type ParsedResponse = { output: HandoffScoreOutput; resolved: ResolvedHandoff; raw: unknown; adjustments: OutputAdjustments };

/**
 * Validates one response and runs B3 on it once. Throws ProviderError (with usage) on a refusal, a
 * max_tokens stop, unparseable JSON, a schema failure or CausalInputError, so runModelAction retries once.
 * Schema check in two steps: lenient (no display-length or count limits), shorten, then the original
 * HandoffScore as the final check. Only that validated object reaches B3 and storage.
 */
export function handleResponse(
  r: RawResponse,
  transcript: string,
  keyItems: readonly CausalKeyItem[],
  resolve: typeof resolveHandoffItems = resolveHandoffItems,
): ParsedResponse {
  const usage = usageOf(r);
  if (r.stop_reason === 'refusal') throw new ProviderError('refusal', usage);
  if (r.stop_reason === 'max_tokens') throw new ProviderError('max_tokens', usage);
  if (r.stop_reason !== 'end_turn') throw new ProviderError(`stop_reason_${String(r.stop_reason)}`, usage);
  const text = r.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError('invalid_json', usage);
  }
  const lenient = HandoffScoreLenient.safeParse(json);
  if (!lenient.success) throw new ProviderError('schema_failure', usage);
  const { output: shortened, adjustments } = shortenDisplayText(lenient.data);
  const parsed = HandoffScore.safeParse(shortened);
  if (!parsed.success) throw new ProviderError('schema_failure', usage);
  let resolved: ResolvedHandoff;
  try {
    resolved = resolve({
      transcript,
      keyItems,
      modelItems: parsed.data.items.map(({ keyItemId, verdict, evidence, certainty }) => ({ keyItemId, verdict, evidence, certainty })),
    });
  } catch (err) {
    if (err instanceof CausalInputError) throw new ProviderError('causal_input', usage);
    throw err;
  }
  return { output: parsed.data, resolved, raw: json, adjustments };
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

export type ScoringStatus = 'not_started' | 'pending' | 'running' | 'succeeded' | 'failed';
export type ScoringNotice = 'paused' | 'rate_limited' | 'unavailable' | 'too_long_to_score' | 'failed';
/** SDD §5.2 coverage. Under-review items are in none of the four verdict counts. */
export type SddCoverage = { covered: number; partial: number; missed: number; blocked: number; total: number; criticalGaps: number };

export type MinimalReply = { attemptId: string; status: 'submitted'; scoringStatus: ScoringStatus; scoringNotice?: ScoringNotice };
/** SDD §5.2 SubmitRes plus the attempt id, the run state and `underReviewCount` (Sim, Nov 17). */
export type ScoredReply = {
  attemptId: string;
  feedbackId: string;
  status: 'submitted';
  scoringStatus: 'succeeded';
  coverage: SddCoverage;
  acuityInversionFlagged: boolean;
  underReviewCount: number;
  /** Only on fake-provider results (local checks). */
  fake?: true;
};
export type ScoringReply = MinimalReply | ScoredReply;

export const sddCoverage = (c: Coverage): SddCoverage => ({
  covered: c.covered,
  partial: c.partial,
  missed: c.missed,
  blocked: c.blocked,
  total: c.total,
  criticalGaps: c.criticalGaps,
});

const minimal = (attemptId: string, scoringStatus: ScoringStatus, scoringNotice?: ScoringNotice): MinimalReply =>
  scoringNotice ? { attemptId, status: 'submitted', scoringStatus, scoringNotice } : { attemptId, status: 'submitted', scoringStatus };

/** The stored result for the reply. Never selects scoring_json or hold_json (server-only). */
async function readStoredReply(sql: Db, attemptId: string): Promise<ScoredReply | null> {
  const [f] = await sql<{ id: string; coverage_json: SddCoverage; acuity_inversion_flagged: boolean; fake: boolean; under_review: number }[]>`
    select f.id, f.coverage_json, f.acuity_inversion_flagged, coalesce((f.run_metadata->>'fake')::boolean, false) as fake,
           (select count(*)::int from feedback_items i where i.feedback_id = f.id and i.needs_review) as under_review
      from feedback f where f.attempt_id = ${attemptId}`;
  if (!f) return null;
  const c = f.coverage_json;
  const reply: ScoredReply = {
    attemptId,
    feedbackId: f.id,
    status: 'submitted',
    scoringStatus: 'succeeded',
    coverage: { covered: c.covered, partial: c.partial, missed: c.missed, blocked: c.blocked, total: c.total, criticalGaps: c.criticalGaps },
    acuityInversionFlagged: f.acuity_inversion_flagged,
    underReviewCount: f.under_review,
  };
  if (f.fake) reply.fake = true;
  return reply;
}

// ---------------------------------------------------------------------------
// A0. One authorization check for every scoring path
// ---------------------------------------------------------------------------

export type AuthorizedAttempt = {
  id: string;
  scenarioId: string;
  status: string;
  scoringStatus: ScoringStatus;
  transcript: string | null;
  runId: string | null;
  leaseStale: boolean;
};

/**
 * Inside the transaction that locks the attempt row. A learner session with the current notice accepted,
 * the caller's own non-seed hand-off attempt, on an approved hand-off scenario of the caller's unit now.
 * Anything else is null (not_found). The C27 exact-text exception never calls this.
 */
export async function authorizeScoring(tx: Db, session: Session, attemptId: string): Promise<AuthorizedAttempt | null> {
  if (session.role !== 'learner' || !session.noticeAccepted || !session.unitId || !isUuid(attemptId)) return null;
  if (session.expiresAt !== null && session.expiresAt.getTime() <= Date.now()) return null;
  const [a] = await tx<
    { id: string; scenario_id: string; status: string; scoring_status: ScoringStatus; transcript: string | null; scoring_run_id: string | null; stale: boolean }[]
  >`
    select a.id, a.scenario_id, a.status, a.scoring_status, a.transcript, a.scoring_run_id,
           (a.scoring_claimed_at is null or a.scoring_claimed_at < now() - make_interval(secs => ${SCORING_LEASE_MS / 1000})) as stale
      from attempts a
      join scenarios s on s.id = a.scenario_id
     where a.id = ${attemptId} and a.learner_id = ${session.profileId}
       and a.kind = 'handoff' and a.is_synthetic_seed = false
       and s.unit_id = ${session.unitId} and s.status = 'approved' and s.type = 'handoff'
       for update of a`;
  if (!a) return null;
  return {
    id: a.id,
    scenarioId: a.scenario_id,
    status: a.status,
    scoringStatus: a.scoring_status,
    transcript: a.transcript,
    runId: a.scoring_run_id,
    leaseStale: a.stale,
  };
}

// ---------------------------------------------------------------------------
// A4. Claim, recovery, restoration, store
// ---------------------------------------------------------------------------

export type Trigger = 'submit' | 'rescore';
export type ClaimFrom = 'not_started' | 'failed' | 'running';

type ClaimResult =
  | { kind: 'not_found' }
  | { kind: 'conflict' }
  | { kind: 'reply'; reply: ScoringReply }
  | { kind: 'claimed'; runId: string; from: ClaimFrom; scenarioId: string; transcript: string };

async function claim(sql: Sql, session: Session, attemptId: string, trigger: Trigger): Promise<ClaimResult> {
  const out = await sql.begin(async (tx): Promise<ClaimResult> => {
    const a = await authorizeScoring(tx, session, attemptId);
    if (!a) return { kind: 'not_found' };
    if (a.status !== 'submitted' || a.transcript === null) return trigger === 'rescore' ? { kind: 'conflict' } : { kind: 'not_found' };
    let from: ClaimFrom;
    switch (a.scoringStatus) {
      case 'succeeded': {
        const stored = await readStoredReply(tx, attemptId);
        return stored ? { kind: 'reply', reply: stored } : { kind: 'reply', reply: minimal(attemptId, 'succeeded') };
      }
      case 'running':
        if (!a.leaseStale) return { kind: 'reply', reply: minimal(attemptId, 'running') };
        from = 'running';
        break;
      case 'not_started':
        if (trigger === 'rescore') return { kind: 'conflict' };
        from = 'not_started';
        break;
      case 'failed':
        if (trigger === 'submit') return { kind: 'reply', reply: minimal(attemptId, 'failed') };
        from = 'failed';
        break;
      default:
        return { kind: 'conflict' };
    }
    const runId = randomUUID();
    const rows = await tx`
      update attempts set scoring_status = 'running', scoring_run_id = ${runId}, scoring_claimed_at = now()
       where id = ${attemptId} and scoring_status = ${a.scoringStatus} and scoring_run_id is not distinct from ${a.runId}
      returning id`;
    if (rows.length !== 1) return { kind: 'reply', reply: minimal(attemptId, a.scoringStatus) };
    return { kind: 'claimed', runId, from, scenarioId: a.scenarioId, transcript: a.transcript };
  });
  return out as ClaimResult;
}

/** `not_started` → `not_started`, `failed` → `failed`, a reclaimed stale `running` → `failed`. */
export const restoreTarget = (from: ClaimFrom): 'not_started' | 'failed' => (from === 'not_started' ? 'not_started' : 'failed');

async function setStatus(sql: Sql, attemptId: string, runId: string, to: 'not_started' | 'failed'): Promise<boolean> {
  const rows = await sql`
    update attempts set scoring_status = ${to}
     where id = ${attemptId} and scoring_run_id = ${runId} and scoring_status = 'running'
    returning id`;
  return rows.length === 1;
}

export class StoreValidationError extends Error {}

export type HoldJson = {
  schema: 1;
  modelVerdict: string;
  context: string;
  contextReasons: readonly string[];
  ownHolds: readonly string[];
  inheritedHold: boolean;
  tierReasons: readonly string[];
  confidenceFromKeyItemId: string;
};

export function validateOffsets(start: number | null, end: number | null, transcript: string): void {
  if (start === null && end === null) return;
  if (start === null || end === null || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end || end > transcript.length) {
    throw new StoreValidationError('evidence offsets out of bounds');
  }
}

type StoreInput = {
  attemptId: string;
  frozen: FrozenRun;
  transcript: string;
  output: HandoffScoreOutput;
  adjustments: OutputAdjustments;
  resolved: ResolvedHandoff;
  actionId: string;
  preflight: { auditId: string; inputTokens: number; plannedInputTokens: number };
  attemptsUsed: number;
};

/** One transaction: running → succeeded for this run id, the feedback row, one item row per resolved item. */
async function store(sql: Sql, s: StoreInput): Promise<'stored' | 'superseded'> {
  const { frozen, resolved } = s;
  for (const item of resolved.items) validateOffsets(item.evidenceCharStart, item.evidenceCharEnd, s.transcript);
  const comments = new Map(s.output.items.map((i) => [i.keyItemId, i.comment]));
  const chartLine = new Map(frozen.keySnapshot.map((k) => [k.id, k.chartLineId]));
  const meta = runMetadata(frozen);
  const scoringJson = {
    schema: 1,
    runId: frozen.runId,
    actionId: s.actionId,
    preflightAuditId: s.preflight.auditId,
    keyId: frozen.keyId,
    keyVersion: frozen.keyVersion,
    keyHash: frozen.keyHash,
    promptVersion: SCORING_PROMPT_VERSION,
    promptHash: frozen.promptHash,
    configHash: frozen.configHash,
    pipelineVersion: SCORING_PIPELINE_VERSION,
    buildId: frozen.buildId,
    preflightInputTokens: s.preflight.inputTokens,
    plannedInputTokens: s.preflight.plannedInputTokens,
    attemptsUsed: s.attemptsUsed,
    sbarOrderComment: s.output.sbarOrderComment,
    shortenedComments: s.adjustments.shortenedComments,
    droppedCexEntries: s.adjustments.droppedCexEntries,
    coverage: { ...resolved.coverage },
    fake: frozen.fake,
    inputs: { keySnapshot: frozen.keySnapshot, promptText: frozen.promptText },
  };
  class Superseded extends Error {}
  try {
    await sql.begin(async (tx) => {
      const won = await tx`
        update attempts set scoring_status = 'succeeded'
         where id = ${s.attemptId} and scoring_run_id = ${frozen.runId} and scoring_status = 'running'
        returning id`;
      if (won.length !== 1) throw new Superseded();
      const [f] = await tx<{ id: string }[]>`
        insert into feedback (attempt_id, model, prompt_version, key_version, coverage_json, run_metadata, cex_comments_json,
                              acuity_inversion_flagged, scoring_run_id, scoring_json)
        values (${s.attemptId}, ${frozen.bounds.model}, ${SCORING_PROMPT_VERSION}, ${frozen.keyVersion},
                ${tx.json(sddCoverage(resolved.coverage))}, ${tx.json(JSON.parse(JSON.stringify(meta)))},
                ${tx.json(JSON.parse(JSON.stringify(s.output.cexComments)))}, ${resolved.acuityInversionFlagged},
                ${frozen.runId}, ${tx.json(JSON.parse(JSON.stringify(scoringJson)))})
        returning id`;
      for (const item of resolved.items) {
        const hold: HoldJson = {
          schema: 1,
          modelVerdict: item.modelVerdict,
          context: item.context,
          contextReasons: [...item.contextReasons],
          ownHolds: [...item.ownHolds],
          inheritedHold: item.inheritedHold,
          tierReasons: [...item.tierReasons],
          confidenceFromKeyItemId: item.confidenceFromKeyItemId,
        };
        await tx`
          insert into feedback_items (feedback_id, key_item_id, verdict, evidence, evidence_char_start, evidence_char_end, chart_line_id,
                                      comment, confidence, triage_tier, analysis_omitted, needs_review, hold_json)
          values (${f!.id}, ${item.keyItemId}, ${item.verdict}, ${item.evidence}, ${item.evidenceCharStart}, ${item.evidenceCharEnd},
                  ${chartLine.get(item.keyItemId) ?? null}, ${comments.get(item.keyItemId) ?? null}, ${String(item.confidence)}::numeric,
                  ${item.tier}, ${item.analysisOmitted}, ${item.needsReview}, ${tx.json(hold)})`;
      }
    });
  } catch (err) {
    if (err instanceof Superseded) return 'superseded';
    throw err;
  }
  return 'stored';
}

// ---------------------------------------------------------------------------
// The scoring run
// ---------------------------------------------------------------------------

export type ScoringDeps = {
  env: Record<string, string | undefined>;
  /** Builds the real SDK client. Never called in fake mode. */
  createSdk: (apiKey: string) => SdkLike;
  /** Test seam: replaces the client choice (fake or real) for one run. */
  client?: (frozen: FrozenRun, transcript: string) => ScoringClient;
  resolve: typeof resolveHandoffItems;
  logPreflight: typeof logPreflight;
  modelAction: Partial<ModelActionDeps>;
  log: (message: string, detail?: unknown) => void;
  hooks: {
    /** After the run-ownership check, before the generation request. */
    beforeGeneration?: (attempt: number) => Promise<void>;
    /** After an accepted output, before the store transaction. */
    beforeStore?: () => Promise<void>;
  };
};

export const defaultScoringDeps = (): ScoringDeps => ({
  env: process.env,
  createSdk: createSdkClient,
  resolve: resolveHandoffItems,
  logPreflight,
  modelAction: {},
  log: (message, detail) => console.error(`[scoring] ${message}`, detail ?? ''),
  hooks: {},
});

export type ScoreOutcome = { kind: 'reply'; reply: ScoringReply } | { kind: 'not_found' } | { kind: 'conflict' };

/** Re-reads the current state through authorizeScoring, for a request whose own run was superseded. */
async function currentReply(sql: Sql, session: Session, attemptId: string): Promise<ScoreOutcome> {
  const out = await sql.begin(async (tx): Promise<ScoreOutcome> => {
    const a = await authorizeScoring(tx, session, attemptId);
    if (!a) return { kind: 'not_found' };
    if (a.scoringStatus === 'succeeded') {
      const stored = await readStoredReply(tx, attemptId);
      if (stored) return { kind: 'reply', reply: stored };
    }
    return { kind: 'reply', reply: minimal(attemptId, a.scoringStatus) };
  });
  return out as ScoreOutcome;
}

async function dbKillSwitch(sql: Sql): Promise<boolean> {
  const [row] = await sql<{ kill_switch: boolean }[]>`select kill_switch from access_limits`;
  return !row || row.kill_switch;
}

/**
 * Scores a submitted attempt for `trigger`. The caller has saved the transcript (submit) or it is a rescore.
 * Returns the reply chosen by code from the outcome.
 */
export async function scoreAttempt(sql: Sql, session: Session, attemptId: string, trigger: Trigger, overrides: Partial<ScoringDeps> = {}): Promise<ScoreOutcome> {
  const d: ScoringDeps = { ...defaultScoringDeps(), ...overrides, hooks: { ...(overrides.hooks ?? {}) } };
  const mode = scoringProviderMode(d.env);
  scoringAttempts(d.env);

  const c = await claim(sql, session, attemptId, trigger);
  if (c.kind !== 'claimed') return c;
  const { runId, from, transcript, scenarioId } = c;
  const restore = async (notice: ScoringNotice): Promise<ScoreOutcome> => {
    const to = restoreTarget(from);
    if (!(await setStatus(sql, attemptId, runId, to))) return currentReply(sql, session, attemptId);
    return { kind: 'reply', reply: minimal(attemptId, to, notice) };
  };
  const fail = async (notice: ScoringNotice): Promise<ScoreOutcome> => {
    let moved = false;
    try {
      moved = await setStatus(sql, attemptId, runId, 'failed');
    } catch (err) {
      d.log('could not mark the run failed; the lease will recover it', { attemptId, runId, err });
      // Never report this run's own outcome over a newer run's state: re-read when the database allows.
      try {
        return await currentReply(sql, session, attemptId);
      } catch {
        return { kind: 'reply', reply: minimal(attemptId, 'failed', notice) };
      }
    }
    if (!moved) return currentReply(sql, session, attemptId);
    return { kind: 'reply', reply: minimal(attemptId, 'failed', notice) };
  };

  /** Set before the first provider request (the token count); a later unexpected error then fails the run. */
  let providerContacted = false;
  /** Set when runModelAction first calls the provider function; before that, no generation request was sent. */
  let generationStarted = false;

  try {
    return await runClaimed();
  } catch (err) {
    // Review finding (Nov 17): an unexpected error after the claim must not leave the attempt in `running`
    // until the lease expires. With no provider request sent, the starting state is restored.
    d.log('unexpected scoring error after the claim', { attemptId, runId, err });
    const to = providerContacted ? 'failed' : restoreTarget(from);
    const notice: ScoringNotice = providerContacted ? 'failed' : 'unavailable';
    try {
      if (!(await setStatus(sql, attemptId, runId, to))) return await currentReply(sql, session, attemptId);
    } catch (again) {
      d.log('could not restore the run; the lease will recover it', { attemptId, runId, again });
    }
    return { kind: 'reply', reply: minimal(attemptId, to, notice) };
  }

  async function runClaimed(): Promise<ScoreOutcome> {
  // Both kill switches before any provider request.
  if (killSwitchOn(d.env) || (await dbKillSwitch(sql))) return restore('paused');

  const bounds = readScoringBounds(d.env);
  if (!bounds) return restore('unavailable');
  const key = await loadKey(sql, scenarioId);
  if (!key) return restore('unavailable');
  let promptText: string;
  try {
    promptText = loadPromptText();
  } catch (err) {
    d.log('prompt file unreadable', err);
    return restore('unavailable');
  }
  const frozen = freezeRun({ runId, keyId: key.keyId, keyVersion: key.keyVersion, items: key.items, promptText, bounds, env: d.env, fake: mode !== 'real' });

  let client: ScoringClient;
  if (d.client) {
    client = d.client(frozen, transcript);
  } else if (mode === 'real') {
    const apiKey = d.env.ANTHROPIC_API_KEY;
    if (!apiKey) return restore('unavailable');
    client = realClient(d.createSdk(apiKey));
  } else {
    client = fakeClient(mode, frozen, transcript);
  }

  const keyItems = causalKeyItems(frozen);
  const meta = runMetadata(frozen);
  const inputRef = `attempt:${attemptId}:run:${runId}`;
  const fakeExtra = frozen.fake ? { fake: true } : {};

  // Preflight: count tokens on the complete request (an estimate), audited, nothing reserved.
  let count: number;
  const t0 = Date.now();
  providerContacted = true;
  try {
    count = await client.countTokens(buildCountRequest(frozen, transcript));
    if (!Number.isSafeInteger(count) || count <= 0) throw new Error('invalid token count');
  } catch (err) {
    d.log('token count failed; nothing reserved', { attemptId, err });
    return restore('unavailable');
  }
  let preflightAuditId: string;
  try {
    preflightAuditId = (
      await d.logPreflight(sql, {
        actorId: session.profileId,
        flow: SCORING_PREFLIGHT_FLOW,
        model: bounds.model,
        runMetadata: meta,
        keyVersion: frozen.keyVersion,
        inputRef,
        inputTokens: count,
        latencyMs: Date.now() - t0,
        outputExtra: fakeExtra,
      })
    ).id;
  } catch (err) {
    // A provider request went unaudited: the run fails. No reservation exists yet.
    d.log('preflight audit failed', { attemptId, err });
    return fail('failed');
  }
  const planned = plannedInputTokens(count, bounds.marginPpm);
  if (planned > bounds.maxInputTokens) return fail('too_long_to_score');

  // Generation: at most two calls; B3 once per response; the object kept by attempt number.
  const byAttempt = new Map<number, ParsedResponse>();
  let superseded = false;
  const body = buildScoringRequest(frozen, transcript);
  const provider = async (attempt: number) => {
    generationStarted = true;
    const [own] = await sql<{ scoring_run_id: string | null; scoring_status: string }[]>`
      select scoring_run_id, scoring_status from attempts where id = ${attemptId}`;
    if (!own || own.scoring_run_id !== runId || own.scoring_status !== 'running') {
      superseded = true;
      throw new RunSupersededError();
    }
    if (d.hooks.beforeGeneration) await d.hooks.beforeGeneration(attempt);
    const raw = await client.generate(body);
    const parsed = handleResponse(raw, transcript, keyItems, d.resolve);
    byAttempt.set(attempt, parsed);
    // The audit row keeps the response as the provider returned it, before any shortening.
    return { output: frozen.fake ? { fake: true, response: parsed.raw } : parsed.raw, usage: usageOf(raw) };
  };

  let result: { actionId: string; attempts: number };
  try {
    result = await runModelAction(
      sql,
      {
        actorId: session.profileId,
        flow: SCORING_FLOW,
        bounds: { model: bounds.model, maxInputTokens: bounds.maxInputTokens, maxOutputTokens: bounds.maxOutputTokens, attempts: bounds.attempts },
        inputTokens: planned,
        runMetadata: meta,
        keyVersion: frozen.keyVersion,
        inputRef,
        verificationMethod: 'quote_check',
      },
      provider,
      { env: d.env, ...d.modelAction },
    );
  } catch (err) {
    if (err instanceof LimitError) {
      if (err.code === 'model_paused' || err.code === 'budget_exhausted') return restore('paused');
      if (err.code === 'rate_limited') return restore('rate_limited');
      return restore('unavailable');
    }
    if (superseded) return currentReply(sql, session, attemptId);
    // Review finding (Nov 17): nothing was sent for generation (a database error at reservation, or the
    // first attempt marker), so the starting state is restored, as for a refused reservation.
    if (!generationStarted) {
      d.log('no generation request was sent; state restored', { attemptId, err });
      return restore('unavailable');
    }
    if (!(err instanceof ModelActionError)) d.log('unexpected scoring error', { attemptId, err });
    return fail('failed');
  }

  const accepted = byAttempt.get(result.attempts);
  if (!accepted) return fail('failed');
  try {
    if (d.hooks.beforeStore) await d.hooks.beforeStore();
    const stored = await store(sql, {
      attemptId,
      frozen,
      transcript,
      output: accepted.output,
      adjustments: accepted.adjustments,
      resolved: accepted.resolved,
      actionId: result.actionId,
      preflight: { auditId: preflightAuditId, inputTokens: count, plannedInputTokens: planned },
      attemptsUsed: result.attempts,
    });
    if (stored === 'superseded') return currentReply(sql, session, attemptId);
  } catch (err) {
    d.log('store failed; result withheld', { attemptId, err });
    return fail('failed');
  }
  const reply = await readStoredReply(sql, attemptId);
  return reply ? { kind: 'reply', reply } : currentReply(sql, session, attemptId);
  }
}

// ---------------------------------------------------------------------------
// POST /api/attempts/:id/rescore (SDD §5.2: allowed from `failed`)
// ---------------------------------------------------------------------------

const uuid = z.string().refine(isUuid);
export const rescoreInput = z.strictObject({ id: uuid });
type RescoreInput = z.infer<typeof rescoreInput>;

export const RESCORE_CONFLICT = 'This attempt has not been submitted for scoring yet.';

export const rescoreOptions = {
  role: 'learner',
  input: rescoreInput,
  guestMutation: 'target',
  owner: (input: RescoreInput, sql: Sql) => attemptOwner(sql, input.id),
} as const satisfies ApiOptions<RescoreInput, 'learner'>;

export function createRescoreHandler(overrides: Partial<ScoringDeps> = {}) {
  return async function rescoreHandler(ctx: ApiContext<RescoreInput, 'learner'>): Promise<ScoringReply> {
    if (!ctx.session.unitId) throw new ApiFailure('forbidden');
    const r = await scoreAttempt(ctx.sql, ctx.session, ctx.input.id, 'rescore', overrides);
    if (r.kind === 'not_found') throw new ApiFailure('not_found');
    if (r.kind === 'conflict') throw new ApiFailure('conflict', RESCORE_CONFLICT);
    return r.reply;
  };
}
export const rescoreHandler = createRescoreHandler();
