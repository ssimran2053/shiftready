/**
 * Confidence and review tiers (ticket B2; REQ-FUNC-033, REQ-FUNC-066).
 * Contract: docs/04_SDD_and_Architecture.md §7.3 and the last paragraph of
 * §7.4, KNOWN_ISSUES C28, and Sim's clarifications of Nov 16 (CHANGELOG B2).
 * Pure: no database, no model call, no Node API.
 *
 * WHAT THE NUMBER IS. C_item is an uncalibrated routing heuristic, not a
 * probability. It decides who looks at an item. It never awards credit.
 *
 * WHAT THIS MODULE DOES NOT ESTABLISH (C28).
 * - A verified quote (B1) is not proof that the model's verdict is right.
 * - A tier from here is provisional until B3's context checks have run.
 *   `context` must be stated on every call. Only `passed` allows
 *   `auto_approved`; `not_checked` never does. B4 must not store a final
 *   `auto_approved` when the context checks are incomplete, failed or
 *   unavailable.
 * - For an item whose quote failed, the number is the rule-based confidence
 *   in the downgraded `missed` result. It is not confidence that the rejected
 *   quote was valid, and a failed quote does not prove the learner omitted
 *   the item. Such an item is `priority_review` whatever the number.
 *
 * Choices the SDD does not settle (Sim, Nov 16):
 * - "Near the quote" means inside B1's token range [tokenStart, tokenEnd) of
 *   the normalized hand-off. A keyword counts only as a whole-token match
 *   (a phrase: its tokens in a row) lying fully inside that range. It is read
 *   from the hand-off tokens, never from the model's quote.
 * - No usable keyword: coverage 0, similarity 0 on the absence basis, and the
 *   item is held for review with the reason `missing_keywords`. An empty list
 *   is never read as "all found" or "all absent".
 * - `partial` capped at `standard_sample` is a ceiling: below CONF_REVIEW it
 *   is still `priority_review`.
 * - Every `priority_review` item has `needsReview = true`.
 *
 * NUMBERS. Nothing is rounded and no tolerance is used. Weights are read from
 * the locked constants as whole thousandths and the certainty proxy as whole
 * tenths, so that for a similarity of exactly 0 or 1 the numerator is an
 * integer and one division gives the result. Tiers come from plain `>=` and
 * `<` on that number. The tests check the exact decimal ties reachable with
 * similarity 0 or 1 and up to 30 keywords; beyond the tested cases, and for a
 * fuzzy similarity (a rounded ratio from B1), ordinary double precision
 * applies: a value within about 1e-15 of a threshold is not resolved.
 *
 * PROVENANCE. `assignTier` accepts only the very object `computeConfidence`
 * returned. That object is frozen and holds only primitive values, so it
 * cannot be changed at runtime, and a copy, with or without changed fields, is
 * rejected. A hold flag therefore cannot be switched off between the two
 * calls. B3 AND B4 MUST KEEP THE ORIGINAL RESULT OBJECT: a result that was
 * spread, rebuilt, serialized (JSON, a database row, a queue) or produced by
 * another loaded copy of this module cannot be passed back to `assignTier`.
 * Compute and tier within one request, then store the outputs.
 *
 * Callers pass original key keywords to `prepareKeywords` and the result of
 * B1's `prepareTranscript`; nothing here normalizes text twice (C15).
 */

import { C } from '@/lib/config/constants';
import { normalize } from '@/lib/normalize';
import type { ModelVerdict, PreparedTranscript, QuoteCheckedItem } from '@/lib/scoring/quotes';

export type Certainty = keyof typeof C.CERTAINTY_MAP;
export type TriageTier = 'auto_approved' | 'standard_sample' | 'priority_review';
/** `blocked_by_unrecognized_cue` is set by code alone (B3). */
export type ItemVerdict = ModelVerdict | 'blocked_by_unrecognized_cue';
/** `not_checked` is the honest value before B3 has run. It is never read as `passed`. */
export type ContextStatus = 'passed' | 'held' | 'not_checked';

export type TierReason =
  | 'quote_failed'
  | 'missing_keywords'
  | 'existing_hold'
  | 'context_hold'
  | 'low_confidence'
  | 'missed_no_quote_cap'
  | 'partial_cap'
  | 'blocked_cap'
  | 'context_not_checked';

export class InconsistentScoringInputError extends Error {
  constructor(message: string) {
    super(`Inconsistent scoring input: ${message}`);
    this.name = 'InconsistentScoringInputError';
  }
}

function reject(message: string): never {
  throw new InconsistentScoringInputError(message);
}

/** Key keywords, each normalized once from its original string and split into tokens. */
export type PreparedKeywords = {
  readonly phrases: readonly (readonly string[])[];
  /** True when no usable keyword is left. Derived here; the functions below re-derive it from `phrases`. */
  readonly missing: boolean;
};

export function prepareKeywords(keywords: readonly string[]): PreparedKeywords {
  const seen = new Set<string>();
  const phrases: (readonly string[])[] = [];
  for (const keyword of keywords) {
    const normalized: string = normalize(keyword);
    if (normalized === '' || seen.has(normalized)) continue;
    seen.add(normalized);
    phrases.push(Object.freeze(normalized.split(' ')));
  }
  return Object.freeze({ phrases: Object.freeze(phrases), missing: phrases.length === 0 });
}

/** Whether `phrase` occurs as whole tokens in a row, fully inside [from, to). */
function occursWithin(tokens: readonly string[], phrase: readonly string[], from: number, to: number): boolean {
  for (let start = from; start + phrase.length <= to; start += 1) {
    if (phrase.every((token, i) => tokens[start + i] === token)) return true;
  }
  return false;
}

// The locked constants, read as whole units so the sum below is integer
// arithmetic wherever the similarity is 0 or 1. Not copies: a constant that is
// not a whole number of units stops the module from loading.
const WEIGHT_SCALE = 1000;
const PROXY_SCALE = 10;

function wholeUnits(value: number, scale: number, name: string): number {
  const units = Math.round(value * scale);
  if (!Number.isFinite(value) || units / scale !== value) {
    throw new Error(`${name} is not a whole number of 1/${scale} units`);
  }
  return units;
}

const WEIGHT_UNITS = Object.freeze({
  similarity: wholeUnits(C.CONF_WEIGHTS.similarity, WEIGHT_SCALE, 'CONF_WEIGHTS.similarity'),
  keywordCoverage: wholeUnits(C.CONF_WEIGHTS.keywordCoverage, WEIGHT_SCALE, 'CONF_WEIGHTS.keywordCoverage'),
  modelProxy: wholeUnits(C.CONF_WEIGHTS.modelProxy, WEIGHT_SCALE, 'CONF_WEIGHTS.modelProxy'),
});
const PROXY_UNITS = Object.freeze({
  high: wholeUnits(C.CERTAINTY_MAP.high, PROXY_SCALE, 'CERTAINTY_MAP.high'),
  medium: wholeUnits(C.CERTAINTY_MAP.medium, PROXY_SCALE, 'CERTAINTY_MAP.medium'),
  low: wholeUnits(C.CERTAINTY_MAP.low, PROXY_SCALE, 'CERTAINTY_MAP.low'),
});

function isCertainty(value: unknown): value is Certainty {
  return typeof value === 'string' && Object.hasOwn(PROXY_UNITS, value);
}

/**
 * C_item = wS·similarity + wK·(counted / total) + wP·proxy (SDD §7.3).
 * With no usable keyword the coverage term is 0 and nothing is divided by the
 * keyword count.
 */
function combine(similarity: number, counted: number, total: number, certainty: Certainty): number {
  const proxyUnits = PROXY_UNITS[certainty];
  if (total === 0) {
    return (
      (WEIGHT_UNITS.similarity * PROXY_SCALE * similarity + WEIGHT_UNITS.modelProxy * proxyUnits) /
      (WEIGHT_SCALE * PROXY_SCALE)
    );
  }
  return (
    (WEIGHT_UNITS.similarity * PROXY_SCALE * total * similarity +
      WEIGHT_UNITS.keywordCoverage * PROXY_SCALE * counted +
      WEIGHT_UNITS.modelProxy * proxyUnits * total) /
    (WEIGHT_SCALE * PROXY_SCALE * total)
  );
}

const isUnitInterval = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

export type ConfidenceResult = {
  /** C_item, unrounded. The number the tiers are chosen from. */
  readonly confidence: number;
  readonly similarity: number;
  /** `keywordsCounted / keywordsTotal`, or 0 when there is no usable keyword. */
  readonly keywordCoverage: number;
  /** Quote basis: keywords found inside the match. Absence basis: keywords absent from the hand-off. */
  readonly keywordsCounted: number;
  readonly keywordsTotal: number;
  readonly certainty: Certainty;
  readonly modelProxy: number;
  /** `quote`: a verified quote. `absence`: a `missed` item, by the model or by B1's downgrade. */
  readonly basis: 'quote' | 'absence';
  /** Derived from the prepared keywords. Never supplied by a caller. */
  readonly missingKeywords: boolean;
  readonly quoteVerified: boolean;
  readonly quoteFailed: boolean;
  /** True for B1's failed-quote hold and for missing keywords. Never cleared downstream. */
  readonly needsReview: boolean;
};

/** Results made by `computeConfidence` in this module instance. */
const genuineResults = new WeakSet<object>();

export type ConfidenceBand = 'at_or_above_auto' | 'between' | 'below_review';

/**
 * Where a confidence number falls against the two locked thresholds. Plain
 * comparisons on the number as given: no rounding, no tolerance.
 */
export function confidenceBand(confidence: number): ConfidenceBand {
  if (!isUnitInterval(confidence)) reject('confidence is not a finite number in [0, 1]');
  if (confidence >= C.CONF_AUTO) return 'at_or_above_auto';
  return confidence < C.CONF_REVIEW ? 'below_review' : 'between';
}

export type ConfidenceInput = {
  /** The hand-off, from B1's `prepareTranscript`. */
  prepared: PreparedTranscript;
  keywords: PreparedKeywords;
  /** One result of B1's `verifyItemQuotes`. */
  item: QuoteCheckedItem;
  certainty: Certainty;
};

/**
 * Accepts only the three shapes B1 produces. Anything else throws
 * `InconsistentScoringInputError`: a covered or partial item without a
 * verified quote is never scored by the absence formula unless it carries
 * B1's downgrade (`missed`, `quoteFailed`, `needsReview`).
 */
export function computeConfidence(input: ConfidenceInput): ConfidenceResult {
  const { prepared, keywords, item, certainty } = input;
  if (!isCertainty(certainty)) reject('unknown certainty');
  const tokens = prepared.tokens;
  const phrases = keywords.phrases;
  if (!Array.isArray(phrases) || phrases.some((phrase) => !Array.isArray(phrase) || phrase.length === 0)) {
    reject('keywords were not prepared by prepareKeywords');
  }
  const total = phrases.length;
  const missingKeywords = total === 0;
  const check = item.check;

  let basis: 'quote' | 'absence';
  let similarity: number;
  let counted: number;

  if (item.verdict === 'covered' || item.verdict === 'partial') {
    if (check === null || check.verified !== true) reject(`${item.verdict} without a verified quote`);
    if (item.quoteFailed) reject(`${item.verdict} with quoteFailed`);
    if (item.needsReview) reject(`${item.verdict} from the quote check with needsReview`);
    if (item.modelVerdict !== item.verdict) reject('verdict differs from the model verdict without a downgrade');
    if (!isUnitInterval(check.similarity)) reject('similarity is not a finite number in [0, 1]');
    const { tokenStart, tokenEnd } = check.match;
    if (
      !Number.isInteger(tokenStart) ||
      !Number.isInteger(tokenEnd) ||
      !(0 <= tokenStart && tokenStart < tokenEnd && tokenEnd <= tokens.length)
    ) {
      reject('match range is not 0 <= tokenStart < tokenEnd <= token count');
    }
    basis = 'quote';
    similarity = check.similarity;
    counted = phrases.filter((phrase) => occursWithin(tokens, phrase, tokenStart, tokenEnd)).length;
  } else if (item.verdict === 'missed') {
    if (check === null) {
      if (item.modelVerdict !== 'missed') reject('missed without a quote check, but the model did not say missed');
      if (item.quoteFailed) reject('quoteFailed without a quote check');
      if (item.needsReview) reject('needsReview on an item the quote check did not hold');
    } else {
      if (check.verified !== false) reject('missed with a verified quote');
      if (item.modelVerdict === 'missed') reject('a quote check on an item the model called missed');
      if (!item.quoteFailed || !item.needsReview) reject('failed quote without the quoteFailed and needsReview hold');
    }
    basis = 'absence';
    // The failed branch of the check is not read past `verified`:
    // `bestTextSimilarity` is not evidence (C28).
    counted = phrases.filter((phrase) => !occursWithin(tokens, phrase, 0, tokens.length)).length;
    similarity = !missingKeywords && counted === total ? 1 : 0;
  } else {
    reject('unknown verdict');
  }

  const result: ConfidenceResult = Object.freeze({
    confidence: combine(similarity, counted, total, certainty),
    similarity,
    keywordCoverage: missingKeywords ? 0 : counted / total,
    keywordsCounted: counted,
    keywordsTotal: total,
    certainty,
    modelProxy: C.CERTAINTY_MAP[certainty],
    basis,
    missingKeywords,
    quoteVerified: basis === 'quote',
    quoteFailed: item.quoteFailed,
    needsReview: item.needsReview || missingKeywords,
  });
  genuineResults.add(result);
  return result;
}

export type TierInput = {
  /** From `computeConfidence`. For a blocked child, the parent's result (SDD §7.4). */
  result: ConfidenceResult;
  verdict: ItemVerdict;
  /** A hold already on the item from elsewhere, for example inherited from a parent in B3. */
  existingHold: boolean;
  /** No default. Leaving B3's checks out is `not_checked`, not `passed`. */
  context: ContextStatus;
};

export type TierResult = {
  readonly tier: TriageTier;
  readonly needsReview: boolean;
  /** Every forced hold or cap that applied. Empty for a plain result. */
  readonly reasons: readonly TierReason[];
};

function validateTierInput(input: TierInput): void {
  const { result, verdict, existingHold, context } = input;
  if (typeof result !== 'object' || result === null || !genuineResults.has(result)) {
    reject('result did not come from computeConfidence (a copy is not accepted)');
  }
  if (typeof existingHold !== 'boolean') reject('existingHold must be stated');
  if (context !== 'passed' && context !== 'held' && context !== 'not_checked') reject('context must be stated');
  if (verdict === 'covered' || verdict === 'partial') {
    if (!result.quoteVerified) reject(`${verdict} without a verified quote`);
  } else if (verdict === 'missed') {
    if (result.basis !== 'absence') reject('missed on a quote-basis result');
  } else if (verdict !== 'blocked_by_unrecognized_cue') {
    reject('unknown verdict');
  }
}

/**
 * REQ-FUNC-066 and SDD §7.4. A hold always wins over the number: a failed
 * quote, missing keywords, an existing hold or a context hold gives
 * `priority_review` at any confidence, and `needsReview` is never cleared.
 */
export function assignTier(input: TierInput): TierResult {
  validateTierInput(input);
  const { result, verdict, existingHold, context } = input;
  const band = confidenceBand(result.confidence);

  const reasons: TierReason[] = [];
  if (result.quoteFailed) reasons.push('quote_failed');
  if (result.missingKeywords) reasons.push('missing_keywords');
  if (existingHold) reasons.push('existing_hold');
  if (context === 'held') reasons.push('context_hold');
  if (band === 'below_review') reasons.push('low_confidence');
  if (reasons.length > 0 || result.needsReview) {
    return Object.freeze({ tier: 'priority_review', needsReview: true, reasons: Object.freeze(reasons) });
  }

  if (band === 'at_or_above_auto') {
    if (verdict === 'covered' && result.quoteVerified && context === 'passed') {
      return Object.freeze({ tier: 'auto_approved', needsReview: false, reasons: Object.freeze([]) });
    }
    if (verdict === 'missed') reasons.push('missed_no_quote_cap');
    if (verdict === 'partial') reasons.push('partial_cap');
    if (verdict === 'blocked_by_unrecognized_cue') reasons.push('blocked_cap');
    if (context !== 'passed') reasons.push('context_not_checked');
  }
  return Object.freeze({ tier: 'standard_sample', needsReview: false, reasons: Object.freeze(reasons) });
}
