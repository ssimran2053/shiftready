/**
 * Causal rules, context holds and acuity inversion (ticket B3; REQ-FUNC-028,
 * 029, 030, 131). Contract: docs/04_SDD_and_Architecture.md §7.4 and §6.3,
 * docs/05a §2 and §4, KNOWN_ISSUES C13, C15, C16, C28, C29, and Sim's
 * decisions of Nov 16 (CHANGELOG B3).
 * Pure: no database, no model call, no clock, no Node API.
 *
 * WHAT THIS MODULE DOES NOT ESTABLISH. It does not read meaning. A context
 * check that passes says only that none of the listed words was found in the
 * listed places. C28 is PARTIALLY MITIGATED by review holds, with known gaps
 * (below). A hold never changes a verdict and never erases evidence; it sends
 * the item to `priority_review` and keeps it out of credited coverage.
 *
 * ORDER (SDD §7): B1 quote check, span mapping, context check, causal rules,
 * B2 confidence and tier with parents completed before their children, then
 * acuity inversion and coverage counts.
 *
 * 1. MAPPING B1'S TOKEN RANGE TO THE SUBMITTED TEXT (C13).
 * Offsets are UTF-16 indices into the submitted text, start inclusive, end
 * exclusive. A "cut" for token position k is an index c such that the text
 * before c normalizes to exactly tokens[0, k) and the text from c on to
 * exactly tokens[k, end). A span is accepted only when its start is a cut for
 * `tokenStart`, its end is a cut for `tokenEnd`, and the span's own text
 * normalizes to exactly tokens[tokenStart, tokenEnd). Each of the three texts
 * is a substring of the submitted text, normalized once (C15). So the span is
 * B1's selected occurrence by position; equality of the span's text alone is
 * never used, and no other occurrence is ever substituted.
 * - The tightest span is reported: the largest cut for the start, the
 *   smallest for the end.
 * - The search is bounded, not exhaustive: a binary search over word starts
 *   finds the neighbourhood, and only positions next to a character that is
 *   not a letter, digit or combining mark are tried, within
 *   CUT_WINDOW_CHUNKS words on each side. The window is widened while it
 *   holds no cut (at most MAX_WIDENINGS times) and while the run of cuts
 *   reaches its edge, and at most MAX_CUT_CANDIDATES positions are tried for
 *   one cut. A cut never falls inside a surrogate pair.
 * - No cut (a number phrase, a variant, or a word such as "cannot" straddles
 *   the edge; or the neighbourhood search missed) is `mapping_unavailable`.
 *   Cuts that do not form one unbroken run of tried positions are
 *   `mapping_ambiguous`. Either way the item is held.
 *
 * 2. SENTENCES, from the submitted text with its punctuation.
 * - A sentence ends after a run of ".", "!" or "?" (and any closing quotes or
 *   brackets directly after it) when whitespace or the end of the text
 *   follows; and after every line break.
 * - A "." between two digits is followed by a digit, so "3.1" never ends a
 *   sentence.
 * - Two or more dots in a row ("...") are a pause, not an end: "He is not...
 *   stable" stays one sentence, so the marker is seen.
 *   A conservative demo rule (Sim, Nov 16). It causes extra holds: a real
 *   sentence end typed as dots ("No chest pain... Potassium is 3.1") keeps
 *   the marker in scope and holds the item.
 * - KNOWN GAPS, pinned in the tests: "!" or "?" in the middle of a sentence
 *   ("not! stable") and a line break in the middle of a sentence ("is not" /
 *   new line / "stable") end the scope, and a marker before them is missed.
 * - Abbreviations are NOT recognized: "Dr. Patel" ends a sentence after
 *   "Dr.". A marker before the abbreviation is then outside the scope and is
 *   missed (known gap, pinned in the tests).
 * - Text without full stops or line breaks is one sentence.
 * - A match that spans sentences: the preceding scope is the first sentence's
 *   text before the match, the following scope is the last sentence's text
 *   after it, and the "next sentence" is the one after the last.
 *
 * 3. CONTEXT CHECK (Sim, Nov 16), for an item with a verified quote. Words are
 * compared as whole normalized tokens.
 * - `preceding_negation`: one of B1's 15 NEGATION_MARKERS earlier in the same
 *   sentence, outside the match.
 * - `ambiguous_negation` (C16): plain "cant" or "wont" in that preceding
 *   scope or inside the match. This holds the item for a person to read; it
 *   does not decide what the word means. "as is his wont" is held too.
 * - `later_correction`: "actually", "sorry" or "i mean" later in the same
 *   sentence, after the match.
 * - `next_sentence_retraction`: "wrong patient", "wrong chart", "scratch
 *   that", "disregard" or "that was wrong" in the next sentence that has any
 *   word. `later_retraction`: the same phrases later in the same sentence
 *   (an addition by Claude, hold only: a hand-off typed without full stops
 *   has no next sentence).
 * - `repeated_quote_conflict`: for an EXACT match, every other occurrence of
 *   the same tokens is mapped and checked on its own; if any of them is held
 *   or cannot be evaluated, the item is held. The reported span stays B1's
 *   selection. More than MAX_OTHER_OCCURRENCES others is `too_many_repeats`:
 *   held, and no offsets are reported. A FUZZY match exposes only B1's window, so a second, negated
 *   near-copy elsewhere is not seen (known gap, pinned in the tests).
 * - Failing closed: `mapping_unavailable`, `mapping_ambiguous` or
 *   `context_error` leave `context = 'not_checked'` as the diagnostic status
 *   AND force review (`existingHold` to B2). Never `passed`.
 * Expected false holds: an honest item that shares a sentence with an earlier
 * "no" or "not" ("He has no chest pain and potassium is 3.1"); everything
 * after a marker in a hand-off without full stops; "actually" as filler.
 *
 * 4. CAUSAL RULES (SDD §7.4).
 * - A parent that is `missed` or itself blocked makes each child
 *   `blocked_by_unrecognized_cue`. The child's evidence is dropped and it is
 *   tiered on the PARENT'S confidence object (the original object, C29).
 * - A blocked child keeps its own holds: its failed quote, missing keywords,
 *   context hold or unresolved context are OR-ed with the inherited hold.
 * - A parent with `needsReview` passes a hold to every descendant.
 * - `analysisOmitted` (Sim, Nov 16) marks a MODEL-REPORTED omission WITHOUT
 *   A REVIEW HOLD. It is still the model's judgment, not a verified fact: an
 *   `analyze_cues` child the model itself called `missed`, not under review,
 *   under a parent that is `covered` or `partial` and not under review. It is
 *   not set when the child is `missed` only because its quote failed, or
 *   while the child or the parent is held: that result is unresolved, and the
 *   review reasons (`ownHolds`, `inheritedHold`, `tierReasons`) say why.
 *
 * 5. ACUITY INVERSION (REQ-FUNC-030): some `routine` item's span starts
 * before some `urgent` item's span. `intro` items never take part. Only
 * `covered` or `partial` items with a mapped span and context `passed` take
 * part (Claude's reading: a contradicted or unlocated quote is not a
 * reliable position).
 *
 * 6. COVERAGE. Every item is in exactly one category: `underReview` if it
 * needs review, whatever its verdict; else `blocked`; else `covered`,
 * `partial` or `missed`. The five sum to `total`. `criticalGaps` counts items
 * that are critical, `missed` and not under review; blocked and under-review
 * items are never in it.
 */
import {
  assignTier,
  computeConfidence,
  prepareKeywords,
  type Certainty,
  type ConfidenceResult,
  type ContextStatus,
  type ItemVerdict,
  type TierReason,
  type TriageTier,
} from '@/lib/confidence';
import { normalize } from '@/lib/normalize';
import {
  NEGATION_MARKERS,
  prepareTranscript,
  verifyItemQuotes,
  type ModelVerdict,
  type QuoteCheckedItem,
} from '@/lib/scoring/quotes';

/*
 * WORK BOUNDS, approved by Sim on Nov 16 as documented demo work limits.
 * They are engineering defaults, not specification requirements and not
 * validated linguistic limits. They limit how much searching is done. None is
 * a credit threshold: reaching one never accepts a mapping and never passes a
 * context check. Every exhaustion forces review, returns no offsets, keeps
 * the verdict and the evidence, and leaves the item out of credited coverage
 * and of acuity inversion (tested at each boundary).
 */

/**
 * Purpose: size of the first search window around the position the binary
 * search estimates for a cut.
 * Unit: whitespace-separated words of the submitted text, on each side.
 * Rationale: a cut lies in the gap between two words, so a few words are
 * enough for ordinary text; only number phrases and punctuation runs need more.
 * Exhaustion: none by itself. A window with no cut is widened (MAX_WIDENINGS);
 * a window whose run of cuts touches its edge is extended (MAX_CUT_CANDIDATES).
 */
export const CUT_WINDOW_CHUNKS = 3;

/**
 * Purpose: how often a window that holds no cut is widened.
 * Unit: widenings, each adding CUT_WINDOW_CHUNKS words on each side, so the
 * search reaches 3 + 4 x 3 = 15 words from the estimate.
 * Rationale: a whole number in words is at most five words ("one hundred
 * and twenty three") and becomes one token; only a spoken fraction with many
 * digits ("three point one one one ...") reaches past 15 words.
 * Exhaustion: `mapping_unavailable`; the item is held with `not_checked`.
 */
export const MAX_WIDENINGS = 4;

/**
 * Purpose: cap on the work for one cut.
 * Unit: positions tried for that cut (each costs two normalizations of the
 * hand-off).
 * Rationale: a gap between two words is a handful of positions; hundreds
 * mean a pathological run of punctuation, and a 4,000-character hand-off
 * must stay fast.
 * Exhaustion: `mapping_unavailable`; the item is held with `not_checked`.
 */
export const MAX_CUT_CANDIDATES = 400;

/**
 * Purpose: cap on the separate context checks for a repeated exact quote.
 * Unit: occurrences of the quote's tokens other than B1's selected one.
 * Rationale: each occurrence needs its own mapping; a quote said more than
 * nine times in one hand-off is short and generic, and a person should read it.
 * Exhaustion: `too_many_repeats`; the item is held with context `held` and
 * no offsets.
 */
export const MAX_OTHER_OCCURRENCES = 8;

/** C16: ordinary words that may also be negatives typed without the apostrophe. Hold only. */
export const AMBIGUOUS_NEGATIONS: ReadonlySet<string> = new Set(['cant', 'wont']);
/** SDD §6.3 "Correction", as normalized token sequences. */
export const CORRECTION_PHRASES: readonly (readonly string[])[] = [['actually'], ['sorry'], ['i', 'mean']];
/** SDD §6.3 "Retraction", as normalized token sequences. */
export const RETRACTION_PHRASES: readonly (readonly string[])[] = [
  ['wrong', 'patient'],
  ['wrong', 'chart'],
  ['scratch', 'that'],
  ['disregard'],
  ['that', 'was', 'wrong'],
];

export class CausalInputError extends Error {
  constructor(message: string) {
    super(`Inconsistent causal input: ${message}`);
    this.name = 'CausalInputError';
  }
}

/** Tokens of a piece of the SUBMITTED text. Never call it on normalized text (C15). */
function tokensOfOriginal(original: string): string[] {
  const normalized: string = normalize(original);
  return normalized === '' ? [] : normalized.split(' ');
}

function equalsRange(candidate: readonly string[], tokens: readonly string[], from: number, to: number): boolean {
  if (candidate.length !== to - from) return false;
  for (let i = 0; i < candidate.length; i += 1) if (candidate[i] !== tokens[from + i]) return false;
  return true;
}

function containsPhrase(tokens: readonly string[], phrase: readonly string[]): boolean {
  for (let start = 0; start + phrase.length <= tokens.length; start += 1) {
    if (phrase.every((token, i) => tokens[start + i] === token)) return true;
  }
  return false;
}

const containsAnyPhrase = (tokens: readonly string[], phrases: readonly (readonly string[])[]): boolean =>
  phrases.some((phrase) => containsPhrase(tokens, phrase));

// ---------------------------------------------------------------------------
// 1. Span mapping
// ---------------------------------------------------------------------------

export type SpanMapping =
  | { status: 'mapped'; charStart: number; charEnd: number }
  | { status: 'unavailable' }
  | { status: 'ambiguous' };

type Cuts = { status: 'ok'; min: number; max: number } | { status: 'unavailable' } | { status: 'ambiguous' };

const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;
const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff;

export type SpanMapper = {
  readonly tokens: readonly string[];
  mapSpan(tokenStart: number, tokenEnd: number): SpanMapping;
};

/**
 * `tokens` must be B1's tokens for this very text (`prepareTranscript`). If
 * they are not, every mapping is `unavailable`.
 */
export function createSpanMapper(text: string, tokens: readonly string[]): SpanMapper {
  const n = text.length;
  const consistent = equalsRange(tokensOfOriginal(text), tokens, 0, tokens.length);

  // Word starts, with 0 and the end: where the binary search probes.
  const boundarySet = new Set<number>([0, n]);
  for (const match of text.matchAll(/\S+/g)) boundarySet.add(match.index);
  const boundaries = [...boundarySet].sort((a, b) => a - b);
  const last = boundaries.length - 1;

  const countCache = new Map<number, number>();
  const prefixCount = (i: number): number => {
    let count = countCache.get(i);
    if (count === undefined) {
      count = tokensOfOriginal(text.slice(0, boundaries[i]!)).length;
      countCache.set(i, count);
    }
    return count;
  };

  const isCandidate = (c: number): boolean => {
    if (c === 0 || c === n) return true;
    const before = text.charCodeAt(c - 1);
    const after = text.charCodeAt(c);
    if (isHighSurrogate(before) && isLowSurrogate(after)) return false;
    return !WORD_CHAR.test(text[c - 1]!) || !WORD_CHAR.test(text[c]!);
  };

  const cutCache = new Map<number, Cuts>();
  const cutsFor = (k: number): Cuts => {
    const cached = cutCache.get(k);
    if (cached) return cached;
    // Smallest word start whose prefix already holds k tokens. Token counts
    // are close to monotonic (a number phrase can dip by one); the window
    // absorbs that, and a miss is `unavailable`, which holds the item.
    let lo = 0;
    let hi = last;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (prefixCount(mid) >= k) hi = mid;
      else lo = mid + 1;
    }
    const validity = new Map<number, boolean>();
    const isValid = (c: number): boolean => {
      let valid = validity.get(c);
      if (valid === undefined) {
        valid =
          equalsRange(tokensOfOriginal(text.slice(0, c)), tokens, 0, k) &&
          equalsRange(tokensOfOriginal(text.slice(c)), tokens, k, tokens.length);
        validity.set(c, valid);
      }
      return valid;
    };
    const finish = (result: Cuts): Cuts => {
      cutCache.set(k, result);
      return result;
    };

    let iLo = Math.max(0, lo - CUT_WINDOW_CHUNKS);
    let iHi = Math.min(last, lo + CUT_WINDOW_CHUNKS);
    let widenings = 0;
    for (;;) {
      let min = -1;
      let max = -1;
      let runEnded = false;
      let broken = false;
      let firstValid: boolean | null = null;
      let lastValid = false;
      for (let c = boundaries[iLo]!; c <= boundaries[iHi]!; c += 1) {
        if (!isCandidate(c)) continue;
        if (!validity.has(c) && validity.size >= MAX_CUT_CANDIDATES) return finish({ status: 'unavailable' });
        const valid = isValid(c);
        if (firstValid === null) firstValid = valid;
        lastValid = valid;
        if (valid) {
          if (runEnded) broken = true;
          if (min < 0) min = c;
          max = c;
        } else if (min >= 0) {
          runEnded = true;
        }
      }
      const atStart = iLo === 0;
      const atEnd = iHi === last;
      if (min < 0) {
        // Nothing here: a long number phrase can put the cut further away.
        if (widenings >= MAX_WIDENINGS || (atStart && atEnd)) return finish({ status: 'unavailable' });
        widenings += 1;
        iLo = Math.max(0, iLo - CUT_WINDOW_CHUNKS);
        iHi = Math.min(last, iHi + CUT_WINDOW_CHUNKS);
        continue;
      }
      // The run of cuts must end inside the window, or the tightest span is not known yet.
      const growLeft = firstValid === true && !atStart;
      const growRight = lastValid && !atEnd;
      if (!growLeft && !growRight) return finish(broken ? { status: 'ambiguous' } : { status: 'ok', min, max });
      if (growLeft) iLo = Math.max(0, iLo - CUT_WINDOW_CHUNKS);
      if (growRight) iHi = Math.min(last, iHi + CUT_WINDOW_CHUNKS);
    }
  };

  const mapSpan = (tokenStart: number, tokenEnd: number): SpanMapping => {
    if (
      !consistent ||
      !Number.isInteger(tokenStart) ||
      !Number.isInteger(tokenEnd) ||
      !(0 <= tokenStart && tokenStart < tokenEnd && tokenEnd <= tokens.length)
    ) {
      return { status: 'unavailable' };
    }
    const start = cutsFor(tokenStart);
    const end = cutsFor(tokenEnd);
    if (start.status === 'unavailable' || end.status === 'unavailable') return { status: 'unavailable' };
    if (start.status === 'ambiguous' || end.status === 'ambiguous') return { status: 'ambiguous' };
    const charStart = start.max;
    const charEnd = end.min;
    if (charStart >= charEnd) return { status: 'unavailable' };
    if (!equalsRange(tokensOfOriginal(text.slice(charStart, charEnd)), tokens, tokenStart, tokenEnd)) {
      return { status: 'unavailable' };
    }
    return { status: 'mapped', charStart, charEnd };
  };

  return { tokens, mapSpan };
}

// ---------------------------------------------------------------------------
// 2. Sentences
// ---------------------------------------------------------------------------

export type SentenceRange = { start: number; end: number };

const STOPS = new Set(['.', '!', '?']);
const LINE_BREAKS = new Set(['\n', '\r', '\v', '\f', String.fromCodePoint(0x85), String.fromCodePoint(0x2028), String.fromCodePoint(0x2029)]);
/** Closing quotes and brackets that may sit between a stop and the space after it. */
const CLOSERS = new Set(['"', "'", ')', ']', '}', String.fromCodePoint(0x201d), String.fromCodePoint(0x2019)]);

/** Ranges that cover the whole text, in order, with no gap and no overlap. */
export function splitSentences(text: string): SentenceRange[] {
  const sentences: SentenceRange[] = [];
  const n = text.length;
  let start = 0;
  let i = 0;
  const close = (end: number): void => {
    if (end > start) sentences.push({ start, end });
    start = end;
  };
  while (i < n) {
    const ch = text[i]!;
    if (LINE_BREAKS.has(ch)) {
      i += 1;
      close(i);
    } else if (STOPS.has(ch)) {
      let j = i + 1;
      let onlyDots = ch === '.';
      while (j < n && STOPS.has(text[j]!)) {
        if (text[j] !== '.') onlyDots = false;
        j += 1;
      }
      const ellipsis = onlyDots && j - i >= 2;
      while (j < n && CLOSERS.has(text[j]!)) j += 1;
      if (!ellipsis && (j === n || /\s/.test(text[j]!))) close(j);
      i = j;
    } else {
      i += 1;
    }
  }
  close(n);
  return sentences;
}

// ---------------------------------------------------------------------------
// 3. Context check
// ---------------------------------------------------------------------------

export type ContextReason =
  | 'preceding_negation'
  | 'ambiguous_negation'
  | 'later_correction'
  | 'later_retraction'
  | 'next_sentence_retraction'
  | 'repeated_quote_conflict'
  | 'too_many_repeats'
  | 'mapping_unavailable'
  | 'mapping_ambiguous'
  | 'context_error';

const UNRESOLVED: ReadonlySet<ContextReason> = new Set(['mapping_unavailable', 'mapping_ambiguous', 'context_error']);

export type ContextCheck = {
  /** B2's status. `not_checked` is diagnostic: with `forceReview` it still holds the item. */
  readonly context: ContextStatus;
  readonly reasons: readonly ContextReason[];
  /** True when a verified quote could not be mapped or evaluated. Passed to B2 as `existingHold`. */
  readonly forceReview: boolean;
  /** B1's selected occurrence in the submitted text, or null. */
  readonly charStart: number | null;
  readonly charEnd: number | null;
};

type Occurrence = { mapping: SpanMapping; reasons: ContextReason[] };

export type ContextChecker = {
  /** `method` and the token range come from B1's verified check. */
  check(method: 'exact' | 'fuzzy', tokenStart: number, tokenEnd: number): ContextCheck;
};

export function createContextChecker(text: string, tokens: readonly string[]): ContextChecker {
  const mapper = createSpanMapper(text, tokens);
  const sentences = splitSentences(text);
  const sentenceTokens = new Map<number, string[]>();
  const tokensOfSentence = (index: number): string[] => {
    let cached = sentenceTokens.get(index);
    if (!cached) {
      const s = sentences[index]!;
      cached = tokensOfOriginal(text.slice(s.start, s.end));
      sentenceTokens.set(index, cached);
    }
    return cached;
  };
  const sentenceAt = (position: number): number => {
    let lo = 0;
    let hi = sentences.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sentences[mid]!.end > position) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };

  const evaluate = (tokenStart: number, tokenEnd: number): Occurrence => {
    const reasons: ContextReason[] = [];
    // Inside the match needs no mapping.
    let ambiguous = false;
    for (let i = tokenStart; i < tokenEnd; i += 1) if (AMBIGUOUS_NEGATIONS.has(tokens[i]!)) ambiguous = true;

    const mapping = mapper.mapSpan(tokenStart, tokenEnd);
    if (mapping.status !== 'mapped') {
      if (ambiguous) reasons.push('ambiguous_negation');
      reasons.push(mapping.status === 'ambiguous' ? 'mapping_ambiguous' : 'mapping_unavailable');
      return { mapping, reasons };
    }
    const first = sentenceAt(mapping.charStart);
    const lastIndex = sentenceAt(mapping.charEnd - 1);
    const before = tokensOfOriginal(text.slice(sentences[first]!.start, mapping.charStart));
    const after = tokensOfOriginal(text.slice(mapping.charEnd, sentences[lastIndex]!.end));

    if (before.some((token) => NEGATION_MARKERS.has(token))) reasons.push('preceding_negation');
    if (ambiguous || before.some((token) => AMBIGUOUS_NEGATIONS.has(token))) reasons.push('ambiguous_negation');
    if (containsAnyPhrase(after, CORRECTION_PHRASES)) reasons.push('later_correction');
    if (containsAnyPhrase(after, RETRACTION_PHRASES)) reasons.push('later_retraction');
    for (let next = lastIndex + 1; next < sentences.length; next += 1) {
      const nextTokens = tokensOfSentence(next);
      if (nextTokens.length === 0) continue;
      if (containsAnyPhrase(nextTokens, RETRACTION_PHRASES)) reasons.push('next_sentence_retraction');
      break;
    }
    return { mapping, reasons };
  };

  const check = (method: 'exact' | 'fuzzy', tokenStart: number, tokenEnd: number): ContextCheck => {
    let selected: Occurrence;
    const reasons: ContextReason[] = [];
    try {
      selected = evaluate(tokenStart, tokenEnd);
      reasons.push(...selected.reasons);
      if (method === 'exact') {
        const length = tokenEnd - tokenStart;
        const others: number[] = [];
        for (let start = 0; start + length <= tokens.length; start += 1) {
          if (start === tokenStart) continue;
          let k = 0;
          while (k < length && tokens[start + k] === tokens[tokenStart + k]) k += 1;
          if (k === length) others.push(start);
        }
        if (others.length > MAX_OTHER_OCCURRENCES) {
          reasons.push('too_many_repeats');
        } else if (others.some((start) => evaluate(start, start + length).reasons.length > 0)) {
          reasons.push('repeated_quote_conflict');
        }
      }
    } catch {
      return Object.freeze({
        context: 'not_checked',
        reasons: Object.freeze<ContextReason[]>(['context_error']),
        forceReview: true,
        charStart: null,
        charEnd: null,
      });
    }
    const unresolved = reasons.some((reason) => UNRESOLVED.has(reason));
    const triggered = reasons.some((reason) => !UNRESOLVED.has(reason));
    // A work bound was reached: no offsets are reported, as for an unmapped span.
    const exhausted = reasons.includes('too_many_repeats');
    const mapped = selected.mapping.status === 'mapped' && !exhausted ? selected.mapping : null;
    return Object.freeze({
      context: triggered ? 'held' : unresolved ? 'not_checked' : 'passed',
      reasons: Object.freeze(reasons),
      forceReview: unresolved,
      charStart: mapped ? mapped.charStart : null,
      charEnd: mapped ? mapped.charEnd : null,
    });
  };

  return { check };
}

// ---------------------------------------------------------------------------
// 4. Causal rules, with B2 confidence and tier
// ---------------------------------------------------------------------------

export type UrgencyClass = 'intro' | 'routine' | 'urgent';

/** The `scoring_key_items` columns this module reads. Keywords as stored, not normalized. */
export type CausalKeyItem = {
  id: string;
  parentId: string | null;
  urgencyClass: UrgencyClass;
  ncjmmStep: string;
  critical: boolean;
  keywords: readonly string[];
};

/** One model result (SDD §7.5), exactly as the model wrote it. */
export type CausalModelItem = { keyItemId: string; verdict: ModelVerdict; evidence: string; certainty: Certainty };

export type OwnHold = 'quote_failed' | 'missing_keywords' | 'context_hold' | 'context_unresolved';

export type ResolvedItem = {
  readonly keyItemId: string;
  readonly modelVerdict: ModelVerdict;
  /** Final verdict. A hold never changes it. */
  readonly verdict: ItemVerdict;
  /** The model's quote as written, when verified and not blocked. Kept under a hold. */
  readonly evidence: string | null;
  /** UTF-16 offsets of B1's selected occurrence in the submitted text; null when unmapped or blocked. */
  readonly evidenceCharStart: number | null;
  readonly evidenceCharEnd: number | null;
  /** C_item, unrounded. For a blocked item, the confidence of the item named in `confidenceFromKeyItemId`. */
  readonly confidence: number;
  readonly confidenceFromKeyItemId: string;
  readonly tier: TriageTier;
  readonly needsReview: boolean;
  readonly tierReasons: readonly TierReason[];
  readonly analysisOmitted: boolean;
  /** The item's own context status, also when it is blocked. */
  readonly context: ContextStatus;
  readonly contextReasons: readonly ContextReason[];
  readonly ownHolds: readonly OwnHold[];
  readonly inheritedHold: boolean;
};

export type Coverage = {
  readonly covered: number;
  readonly partial: number;
  readonly missed: number;
  readonly blocked: number;
  readonly underReview: number;
  readonly total: number;
  readonly criticalGaps: number;
};

export type ResolvedHandoff = {
  /** One per key item, in key order. */
  readonly items: readonly ResolvedItem[];
  readonly acuityInversionFlagged: boolean;
  readonly coverage: Coverage;
};

export function summarizeCoverage(
  items: readonly Pick<ResolvedItem, 'keyItemId' | 'verdict' | 'needsReview'>[],
  keyItems: readonly Pick<CausalKeyItem, 'id' | 'critical'>[],
): Coverage {
  const critical = new Map(keyItems.map((key) => [key.id, key.critical]));
  const counts = { covered: 0, partial: 0, missed: 0, blocked: 0, underReview: 0, total: items.length, criticalGaps: 0 };
  for (const item of items) {
    if (item.needsReview) counts.underReview += 1;
    else if (item.verdict === 'blocked_by_unrecognized_cue') counts.blocked += 1;
    else {
      counts[item.verdict] += 1;
      if (item.verdict === 'missed' && critical.get(item.keyItemId) === true) counts.criticalGaps += 1;
    }
  }
  return Object.freeze(counts);
}

export function flagAcuityInversion(
  items: readonly Pick<ResolvedItem, 'keyItemId' | 'verdict' | 'evidenceCharStart' | 'context'>[],
  keyItems: readonly Pick<CausalKeyItem, 'id' | 'urgencyClass'>[],
): boolean {
  const urgency = new Map(keyItems.map((key) => [key.id, key.urgencyClass]));
  let earliestRoutine = Infinity;
  let latestUrgent = -Infinity;
  for (const item of items) {
    if (item.verdict !== 'covered' && item.verdict !== 'partial') continue;
    if (item.evidenceCharStart === null || item.context !== 'passed') continue;
    const urgencyClass = urgency.get(item.keyItemId);
    if (urgencyClass === 'routine') earliestRoutine = Math.min(earliestRoutine, item.evidenceCharStart);
    else if (urgencyClass === 'urgent') latestUrgent = Math.max(latestUrgent, item.evidenceCharStart);
  }
  return earliestRoutine < latestUrgent;
}

function validateStructure(keyItems: readonly CausalKeyItem[], modelItems: readonly CausalModelItem[]): void {
  const keys = new Map<string, CausalKeyItem>();
  for (const key of keyItems) {
    if (keys.has(key.id)) throw new CausalInputError(`duplicate key item ${key.id}`);
    if (key.urgencyClass !== 'intro' && key.urgencyClass !== 'routine' && key.urgencyClass !== 'urgent') {
      throw new CausalInputError(`unknown urgency class on ${key.id}`);
    }
    keys.set(key.id, key);
  }
  for (const key of keyItems) {
    if (key.parentId !== null && !keys.has(key.parentId)) throw new CausalInputError(`unknown parent of ${key.id}`);
    const seen = new Set<string>([key.id]);
    for (let parent = key.parentId; parent !== null; parent = keys.get(parent)!.parentId) {
      if (seen.has(parent)) throw new CausalInputError(`parent cycle at ${key.id}`);
      seen.add(parent);
    }
  }
  const results = new Set<string>();
  for (const item of modelItems) {
    if (!keys.has(item.keyItemId)) throw new CausalInputError(`result for unknown key item ${item.keyItemId}`);
    if (results.has(item.keyItemId)) throw new CausalInputError(`duplicate result for ${item.keyItemId}`);
    results.add(item.keyItemId);
  }
  if (results.size !== keys.size) throw new CausalInputError('not exactly one result per key item');
}

type Working = {
  key: CausalKeyItem;
  checked: QuoteCheckedItem;
  /** The original object from `computeConfidence`. Never copied (C29). */
  own: ConfidenceResult;
  context: ContextCheck;
  ownHolds: OwnHold[];
};

type Done = { item: ResolvedItem; source: ConfidenceResult; sourceId: string };

const NO_CONTEXT: ContextCheck = Object.freeze({
  context: 'not_checked',
  reasons: Object.freeze<ContextReason[]>([]),
  forceReview: false,
  charStart: null,
  charEnd: null,
});

/**
 * Pass the hand-off exactly as submitted and the model items exactly as
 * returned. Throws `CausalInputError` unless there is exactly one result per
 * key item and the parent links form a forest.
 */
export function resolveHandoffItems(input: {
  transcript: string;
  keyItems: readonly CausalKeyItem[];
  modelItems: readonly CausalModelItem[];
}): ResolvedHandoff {
  const { transcript, keyItems, modelItems } = input;
  validateStructure(keyItems, modelItems);

  const prepared = prepareTranscript(transcript);
  const checker = createContextChecker(transcript, prepared.tokens);
  const modelById = new Map(modelItems.map((item) => [item.keyItemId, item]));
  const ordered = keyItems.map((key) => modelById.get(key.id)!);
  const checkedItems = verifyItemQuotes(
    transcript,
    ordered.map(({ keyItemId, verdict, evidence }) => ({ keyItemId, verdict, evidence })),
  );

  const working = new Map<string, Working>();
  keyItems.forEach((key, index) => {
    const checked = checkedItems[index]!;
    const own = computeConfidence({
      prepared,
      keywords: prepareKeywords(key.keywords),
      item: checked,
      certainty: ordered[index]!.certainty,
    });
    const check = checked.check;
    const context =
      check !== null && check.verified
        ? checker.check(check.method, check.match.tokenStart, check.match.tokenEnd)
        : NO_CONTEXT;
    const ownHolds: OwnHold[] = [];
    if (own.quoteFailed) ownHolds.push('quote_failed');
    if (own.missingKeywords) ownHolds.push('missing_keywords');
    if (context.context === 'held') ownHolds.push('context_hold');
    if (context.forceReview) ownHolds.push('context_unresolved');
    working.set(key.id, { key, checked, own, context, ownHolds });
  });

  // Parents first: a parent's confidence and tier are complete before any
  // hold or blocked status is passed to its children.
  const done = new Map<string, Done>();
  const resolve = (id: string): Done => {
    const finished = done.get(id);
    if (finished) return finished;
    const { key, checked, own, context, ownHolds } = working.get(id)!;
    const parent = key.parentId === null ? null : resolve(key.parentId);
    const inheritedHold = parent !== null && parent.item.needsReview;
    const blocked =
      parent !== null && (parent.item.verdict === 'missed' || parent.item.verdict === 'blocked_by_unrecognized_cue');

    const verdict: ItemVerdict = blocked ? 'blocked_by_unrecognized_cue' : checked.verdict;
    const source = blocked ? parent.source : own;
    const sourceId = blocked ? parent.sourceId : id;
    const tier = blocked
      ? assignTier({
          result: source,
          verdict,
          existingHold: inheritedHold || ownHolds.length > 0,
          context: 'not_checked',
        })
      : assignTier({
          result: source,
          verdict,
          existingHold: inheritedHold || context.forceReview,
          context: context.context,
        });

    const item: ResolvedItem = Object.freeze({
      keyItemId: id,
      modelVerdict: checked.modelVerdict,
      verdict,
      evidence: blocked ? null : checked.evidence,
      evidenceCharStart: blocked ? null : context.charStart,
      evidenceCharEnd: blocked ? null : context.charEnd,
      confidence: source.confidence,
      confidenceFromKeyItemId: sourceId,
      tier: tier.tier,
      needsReview: tier.needsReview,
      tierReasons: tier.reasons,
      // A model-reported omission without a review hold: the model itself said `missed`, and neither
      // this item nor its parent is under review (`tier.needsReview` includes
      // the inherited hold).
      analysisOmitted:
        !blocked &&
        verdict === 'missed' &&
        checked.modelVerdict === 'missed' &&
        !tier.needsReview &&
        key.ncjmmStep === 'analyze_cues' &&
        parent !== null &&
        (parent.item.verdict === 'covered' || parent.item.verdict === 'partial'),
      context: context.context,
      contextReasons: context.reasons,
      ownHolds: Object.freeze([...ownHolds]),
      inheritedHold,
    });
    const result = { item, source, sourceId };
    done.set(id, result);
    return result;
  };

  const items = Object.freeze(keyItems.map((key) => resolve(key.id).item));
  return Object.freeze({
    items,
    acuityInversionFlagged: flagAcuityInversion(items, keyItems),
    coverage: summarizeCoverage(items, keyItems),
  });
}
