/**
 * Two-step quote check (ticket B1; REQ-FUNC-031, REQ-FUNC-032, and the
 * "one result per item, a failed quote is held" part of REQ-FUNC-131).
 * Contract: docs/04_SDD_and_Architecture.md §7.2, docs/05a §5.1, TS-05.
 * Pure: no database, no model call, no Node API.
 *
 * WHAT A VERIFIED QUOTE MEANS (KNOWN_ISSUES C28).
 * - `exact`: the quote's normalized tokens occur in the hand-off, in a row.
 * - `fuzzy`: some stretch of the hand-off is similar enough to the quote
 *   under the matching rules below. It does NOT establish that the quoted
 *   wording occurs: up to 14% of the characters (10% with a number) may
 *   differ, and they may be whole words.
 * Neither proves that the model's verdict is right. Agreement of numbers and
 * negation markers INSIDE the matched window does not establish agreement
 * with the context: "not" directly in front of the match, a later "scratch
 * that". B3 must address the surrounding negation, correction and retraction
 * context before B4 can award credit.
 *
 * Choices the SDD does not settle (approved by Sim, Nov 16; CHANGELOG B1):
 * - Step 1 matches whole tokens, not raw characters, so "3.1" is not found
 *   inside "13.1" and "art" is not found inside "heart" (KNOWN_ISSUES C13).
 * - Step 2 windows start and end on token boundaries. Their length is counted
 *   in characters of normalized text, from ceil(0.8 x L) to floor(1.2 x L).
 * - A window is ELIGIBLE only if its digit-bearing tokens and its negation
 *   markers equal the quote's: same tokens, same order, none extra, none
 *   missing, compared as text ("3.10" is not "3.1"). Eligibility is decided
 *   per window before selection, so an ineligible high scorer never hides a
 *   valid lower-scoring window.
 * - Selection: the highest-scoring eligible window at or above the threshold;
 *   ties go to the earliest start, then the shorter window. For an exact
 *   match, the earliest occurrence. This is B1's selection only. B3 must
 *   handle repeated quotes and the surrounding correction, retraction and
 *   negation context before it assigns causal meaning or a position in the
 *   original text.
 *
 * NEGATION MARKERS are a short, conservative list, not a semantic checker.
 * Not covered: prefixes (un-, non-, a-), phrases ("free of", "rule out",
 * "absent", "held"), misspelled markers, double negatives, scope, and
 * negation outside the matched span.
 *
 * KNOWN LIMIT, pinned in the test file. A fuzzy window can begin just after a
 * marker. A long quote that says "he will take ..." scores above the
 * threshold against the window that begins after "he wont", because the few
 * characters it loses fit inside the allowed distance; that window holds no
 * marker. The marker is then directly outside the matched span, which is the
 * same position as "not" in front of an exact match: the surrounding context
 * is B3 work, and "is stable ..." against "is not stable ..." is a required
 * regression case for B3 and B4 (C28). An edge rule was tried during B1 and removed (CHANGELOG B1): it
 * needed an invented reach and still had a hole.
 *
 * NORMALIZE ONCE (KNOWN_ISSUES C15). `normalize` runs on the transcript and on
 * the quote exactly as they were written, once each. Tokens are compared from
 * then on; nothing here is passed back to `normalize`.
 *
 * Token positions are positions in the normalized transcript. They are not
 * character offsets in the submitted text (C13).
 */
import { C } from '@/lib/config/constants';
import { normalize } from '@/lib/normalize';

/** REQ-FUNC-031: "window 0.8-1.2 of quote length". Local by decision; not in the locked constants file. */
export const QUOTE_WINDOW_MIN_RATIO = 0.8;
export const QUOTE_WINDOW_MAX_RATIO = 1.2;

/**
 * Initial marker set, as normalized tokens: the seven words of SDD §6.3
 * (not, no, never, denies, unsure, unknown, without), and a documented
 * extension of eight approved by Sim on Nov 16: none, neither, nor, denied,
 * deny, denying, negative, unable. Plain "cant" and "wont" are NOT markers
 * (Sim, Nov 16): both are ordinary words, `normalize` keeps them as typed,
 * and their ambiguity stays with C16 for downstream handling. Contractions
 * ("isn't", "can't") already carry a separate "not" after normalization.
 */
export const NEGATION_MARKERS: ReadonlySet<string> = new Set([
  'not', 'no', 'never', 'none', 'neither', 'nor', 'without',
  'denies', 'denied', 'deny', 'denying', 'negative',
  'unsure', 'unknown', 'unable',
]);

/** A token range in the normalized transcript: `tokenStart` inclusive, `tokenEnd` exclusive. */
export type QuoteMatch = { tokenStart: number; tokenEnd: number };

export type QuoteFailureReason =
  /** The quote normalizes to no tokens. */
  | 'empty_quote'
  /** No token-aligned window has a length in range (includes an empty transcript). */
  | 'no_window'
  /** No window, eligible or not, reaches the threshold on text alone. */
  | 'below_threshold'
  /** The best window at or above the threshold holds different numbers. */
  | 'number_mismatch'
  /**
   * The best window at or above the threshold holds the same numbers, but its
   * negation markers differ from the quote's.
   */
  | 'negation_mismatch';

/**
 * Discriminated on `verified`. Only a verified result has `similarity` and a
 * `match`. A failure has `bestTextSimilarity`: text distance only, over every
 * window, eligible or not. It can be high for a rejected quote and must never
 * be read as evidence (B2).
 */
export type QuoteCheck =
  | { verified: true; method: 'exact' | 'fuzzy'; similarity: number; match: QuoteMatch }
  | { verified: false; method: null; match: null; bestTextSimilarity: number; reason: QuoteFailureReason };

/** A transcript normalized once, for checking several quotes against it. */
export type PreparedTranscript = { readonly tokens: readonly string[] };

const toTokens = (normalized: string): string[] => (normalized === '' ? [] : normalized.split(' '));
const hasDigit = (token: string): boolean => /\p{N}/u.test(token);
const codePoints = (s: string): number[] => Array.from(s, (ch) => ch.codePointAt(0)!);

function sameSequence(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((token, i) => token === b[i]);
}

/** Pass the hand-off text exactly as the learner submitted it. */
export function prepareTranscript(transcript: string): PreparedTranscript {
  return { tokens: toTokens(normalize(transcript)) };
}

function findExact(haystack: readonly string[], needle: readonly string[]): number {
  for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    let k = 0;
    while (k < needle.length && haystack[start + k] === needle[k]) k += 1;
    if (k === needle.length) return start;
  }
  return -1;
}

type Candidate = { similarity: number; tokenStart: number; tokenEnd: number };
type PassingWindow = Candidate & { numbersMatch: boolean; negationsMatch: boolean };


/** Higher similarity wins. Windows are visited by start, then by length, so the first seen wins a tie. */
const better = (candidate: Candidate, best: Candidate | null): boolean =>
  best === null || candidate.similarity > best.similarity;

/** Pass the transcript from `prepareTranscript` and the quote exactly as the model wrote it. */
export function checkQuoteIn(prepared: PreparedTranscript, quote: string): QuoteCheck {
  const tokens = prepared.tokens;
  const quoteTokens = toTokens(normalize(quote));
  const fail = (reason: QuoteFailureReason, bestTextSimilarity: number): QuoteCheck => ({
    verified: false,
    method: null,
    match: null,
    bestTextSimilarity,
    reason,
  });
  if (quoteTokens.length === 0) return fail('empty_quote', 0);

  // Step 1: the same tokens, in a row. Earliest occurrence.
  const exactAt = findExact(tokens, quoteTokens);
  if (exactAt >= 0) {
    return {
      verified: true,
      method: 'exact',
      similarity: 1,
      match: { tokenStart: exactAt, tokenEnd: exactAt + quoteTokens.length },
    };
  }

  // Step 2: sliding window, normalized Levenshtein similarity.
  const quoteChars = codePoints(quoteTokens.join(' '));
  const L = quoteChars.length;
  // The small epsilon keeps a product such as 0.8 x 15 from rounding the wrong way.
  const minLen = Math.ceil(L * QUOTE_WINDOW_MIN_RATIO - 1e-9);
  const maxLen = Math.floor(L * QUOTE_WINDOW_MAX_RATIO + 1e-9);
  const quoteNumbers = quoteTokens.filter(hasDigit);
  const quoteNegations = quoteTokens.filter((t) => NEGATION_MARKERS.has(t));
  const threshold = quoteNumbers.length > 0 ? C.TAU_FUZZY_NUMERIC : C.TAU_FUZZY_DEFAULT;

  let sawWindow = false;
  let bestText = 0;
  /** Every window at or above the threshold on text, in visiting order: by start, then by length. */
  const passing: PassingWindow[] = [];

  let previous = new Uint32Array(L + 1);
  let current = new Uint32Array(L + 1);

  for (let start = 0; start < tokens.length; start += 1) {
    // One table per start: row k is the distance from the window's first k
    // characters to the whole quote, so every window length is read from it.
    for (let j = 0; j <= L; j += 1) previous[j] = j;
    const windowNumbers: string[] = [];
    const windowNegations: string[] = [];
    let length = 0;

    for (let end = start; end < tokens.length; end += 1) {
      const token = tokens[end]!;
      const chars = codePoints(end === start ? token : ` ${token}`);
      if (length + chars.length > maxLen) break;
      for (const ch of chars) {
        length += 1;
        current[0] = length;
        for (let j = 1; j <= L; j += 1) {
          const substitute = previous[j - 1]! + (quoteChars[j - 1] === ch ? 0 : 1);
          const remove = previous[j]! + 1;
          const insert = current[j - 1]! + 1;
          current[j] = Math.min(substitute, remove, insert);
        }
        [previous, current] = [current, previous];
      }
      if (hasDigit(token)) windowNumbers.push(token);
      if (NEGATION_MARKERS.has(token)) windowNegations.push(token);
      if (length < minLen) continue;

      sawWindow = true;
      // (longer - distance) / longer, not 1 - distance / longer: one division,
      // so 43 of 50 is exactly the double 0.86 and meets the threshold.
      const longer = Math.max(L, length);
      const similarity = (longer - previous[L]!) / longer;
      if (similarity > bestText) bestText = similarity;
      if (similarity < threshold) continue;

      passing.push({
        similarity,
        tokenStart: start,
        tokenEnd: end + 1,
        numbersMatch: sameSequence(windowNumbers, quoteNumbers),
        negationsMatch: sameSequence(windowNegations, quoteNegations),
      });
    }
  }

  // Eligibility is settled for every window before one is chosen.
  let bestEligible: Candidate | null = null;
  let bestPassing: PassingWindow | null = null;
  for (const w of passing) {
    if (better(w, bestPassing)) bestPassing = w;
    if (w.numbersMatch && w.negationsMatch && better(w, bestEligible)) bestEligible = w;
  }

  if (bestEligible) {
    return {
      verified: true,
      method: 'fuzzy',
      similarity: bestEligible.similarity,
      match: { tokenStart: bestEligible.tokenStart, tokenEnd: bestEligible.tokenEnd },
    };
  }
  if (!sawWindow) return fail('no_window', 0);
  if (!bestPassing) return fail('below_threshold', bestText);
  return fail(bestPassing.numbersMatch ? 'negation_mismatch' : 'number_mismatch', bestText);
}

/** Pass both texts exactly as written: the submitted hand-off and the model's quote. */
export function checkQuote(transcript: string, quote: string): QuoteCheck {
  return checkQuoteIn(prepareTranscript(transcript), quote);
}

/** The verdicts a model may return. Code alone sets `blocked_by_unrecognized_cue` (B3). */
export type ModelVerdict = 'covered' | 'partial' | 'missed';

export type QuoteInputItem = { keyItemId: string; verdict: ModelVerdict; evidence: string };

export type QuoteCheckedItem = {
  keyItemId: string;
  /** What the model said, kept for the audit trail. */
  modelVerdict: ModelVerdict;
  /** After the quote check: a failed quote makes the item `missed` (REQ-FUNC-032). */
  verdict: ModelVerdict;
  needsReview: boolean;
  /** True only when a `covered` or `partial` quote failed. B2 forces `priority_review` on it. */
  quoteFailed: boolean;
  /** The model's quote as written, only when it was verified. Otherwise null: unverified text is not passed on. */
  evidence: string | null;
  /** Null for an item the model called `missed`: no quote is needed and none is checked (05a §5.1). */
  check: QuoteCheck | null;
};

/**
 * 05a §5.1 and REQ-FUNC-032, one result per input item, in the same order.
 * It does not check that the items are the expected key items (B4, SDD §7.5)
 * and does not pass a hold to dependent items (B3, SDD §7.4).
 */
export function verifyItemQuotes(transcript: string, items: readonly QuoteInputItem[]): QuoteCheckedItem[] {
  const prepared = prepareTranscript(transcript);
  return items.map((item) => {
    const base = { keyItemId: item.keyItemId, modelVerdict: item.verdict };
    if (item.verdict === 'missed') {
      return { ...base, verdict: 'missed', needsReview: false, quoteFailed: false, evidence: null, check: null };
    }
    const check = checkQuoteIn(prepared, item.evidence);
    return check.verified
      ? { ...base, verdict: item.verdict, needsReview: false, quoteFailed: false, evidence: item.evidence, check }
      : { ...base, verdict: 'missed', needsReview: true, quoteFailed: true, evidence: null, check };
  });
}
