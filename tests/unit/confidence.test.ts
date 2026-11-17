import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { C } from '@/lib/config/constants';
import {
  InconsistentScoringInputError,
  assignTier,
  computeConfidence,
  confidenceBand,
  prepareKeywords,
  type Certainty,
  type ConfidenceResult,
  type ContextStatus,
  type ItemVerdict,
} from '@/lib/confidence';
import {
  prepareTranscript,
  verifyItemQuotes,
  type ModelVerdict,
  type QuoteCheckedItem,
} from '@/lib/scoring/quotes';

// Ticket B2: REQ-FUNC-033, REQ-FUNC-066. Contract: SDD §7.3, §7.4 (last
// paragraph), KNOWN_ISSUES C28, Sim's clarifications of Nov 16.

const root = path.resolve(import.meta.dirname, '../..');
const source = readFileSync(path.join(root, 'lib/confidence.ts'), 'utf8');
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const CERTAINTIES: Certainty[] = ['high', 'medium', 'low'];

/** The real path: B1's quote check, then B2. */
function score(
  transcript: string,
  keywords: readonly string[],
  verdict: ModelVerdict,
  evidence: string,
  certainty: Certainty,
) {
  const [item] = verifyItemQuotes(transcript, [{ keyItemId: 'item-1', verdict, evidence }]);
  if (!item) throw new Error('no item');
  const result = computeConfidence({
    prepared: prepareTranscript(transcript),
    keywords: prepareKeywords(keywords),
    item,
    certainty,
  });
  return { item, result };
}

/** A B1-shaped verified item with a chosen similarity and range. */
function verifiedItem(
  verdict: 'covered' | 'partial',
  similarity: number,
  tokenStart: number,
  tokenEnd: number,
): QuoteCheckedItem {
  return {
    keyItemId: 'item-1',
    modelVerdict: verdict,
    verdict,
    needsReview: false,
    quoteFailed: false,
    evidence: 'quote',
    check: { verified: true, method: similarity === 1 ? 'exact' : 'fuzzy', similarity, match: { tokenStart, tokenEnd } },
  };
}

const modelMissed: QuoteCheckedItem = {
  keyItemId: 'item-1',
  modelVerdict: 'missed',
  verdict: 'missed',
  needsReview: false,
  quoteFailed: false,
  evidence: null,
  check: null,
};

function tier(result: ConfidenceResult, verdict: ItemVerdict, context: ContextStatus = 'passed', existingHold = false) {
  return assignTier({ result, verdict, existingHold, context });
}

function nextDown(x: number): number {
  const f = new Float64Array([x]);
  const bits = new BigUint64Array(f.buffer);
  bits[0] = bits[0]! - 1n;
  return f[0]!;
}

function expectRejected(fn: () => unknown) {
  expect(fn).toThrow(InconsistentScoringInputError);
}

/** Distinct made-up words that `normalize` leaves alone. */
function word(i: number): string {
  const letters = 'bcdfghjklm';
  return `zq${letters[Math.floor(i / 10)]}${letters[i % 10]}x`;
}

describe('SDD §7.3 example rows', () => {
  it('absent, high certainty: 1.00, capped at standard_sample', () => {
    const { result } = score('He is resting comfortably this evening', ['potassium', 'bmp'], 'missed', '', 'high');
    expect(result).toMatchObject({ similarity: 1, keywordCoverage: 1, modelProxy: 1, basis: 'absence' });
    expect(result.confidence).toBe(1);
    expect(tier(result, 'missed')).toEqual({ tier: 'standard_sample', needsReview: false, reasons: ['missed_no_quote_cap'] });
  });

  it('keyword present, model says missed, medium: 0.29, priority_review', () => {
    const { result } = score('His potassium is low', ['potassium', 'bmp'], 'missed', '', 'medium');
    expect(result).toMatchObject({ similarity: 0, keywordCoverage: 0.5, modelProxy: 0.7 });
    expect(result.confidence).toBeCloseTo(0.29, 12);
    expect(tier(result, 'missed')).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['low_confidence'] });
  });

  it('exact quote, all keywords, medium: 0.94, auto_approved once context has passed', () => {
    const { result, item } = score(
      'Her potassium is 3.1 and the repeat BMP is pending',
      ['potassium', '3.1', 'bmp'],
      'covered',
      'potassium is 3.1 and the repeat BMP is pending',
      'medium',
    );
    expect(item.check).toMatchObject({ verified: true, method: 'exact' });
    expect(result).toMatchObject({ similarity: 1, keywordCoverage: 1, basis: 'quote', quoteVerified: true });
    expect(result.confidence).toBe(0.94);
    expect(tier(result, 'covered')).toEqual({ tier: 'auto_approved', needsReview: false, reasons: [] });
  });

  it('fuzzy quote 0.88, half the keywords, medium: 0.73, standard_sample', () => {
    const result = computeConfidence({
      prepared: prepareTranscript('his potassium is low tonight'),
      keywords: prepareKeywords(['potassium', 'bmp']),
      item: verifiedItem('covered', 0.88, 0, 5),
      certainty: 'medium',
    });
    expect(result.keywordCoverage).toBe(0.5);
    expect(result.confidence).toBeCloseTo(0.73, 12);
    expect(tier(result, 'covered')).toEqual({ tier: 'standard_sample', needsReview: false, reasons: [] });
  });
});

describe('constants and purity', () => {
  it('reads every weight, proxy and threshold from the locked constants', () => {
    expect(code).not.toMatch(/\d\.\d/);
    expect(code).toContain('C.CONF_AUTO');
    expect(code).toContain('C.CONF_REVIEW');
    expect(code).toContain('C.CONF_WEIGHTS.similarity');
    expect(code).toContain('C.CERTAINTY_MAP');
  });

  it('has no rounding, tolerance or clock in the tier path, and never reads bestTextSimilarity', () => {
    expect(code).not.toMatch(/toFixed|toPrecision|EPSILON|Math\.(floor|ceil|trunc)|Date|process\.|await|fetch/);
    expect(code).not.toContain('bestTextSimilarity');
    // The only Math.round reads a locked constant as whole units, at module load.
    expect(code.match(/Math\.round/g)).toHaveLength(1);
    expect(code).toMatch(/Math\.round\(value \* scale\)/);
  });

  it('imports only the constants, normalize and B1 types', () => {
    const imports = [...code.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports).toEqual(['@/lib/config/constants', '@/lib/normalize', '@/lib/scoring/quotes']);
    expect(code).toMatch(/import type \{[^}]*\} from '@\/lib\/scoring\/quotes'/);
  });
});

describe('tier boundaries (no rounding)', () => {
  it('takes the higher band exactly at each threshold', () => {
    expect(confidenceBand(C.CONF_AUTO)).toBe('at_or_above_auto');
    expect(confidenceBand(C.CONF_REVIEW)).toBe('between');
    expect(confidenceBand(1)).toBe('at_or_above_auto');
    expect(confidenceBand(0)).toBe('below_review');
  });

  it('keeps the largest double below each threshold in the lower band', () => {
    expect(nextDown(C.CONF_AUTO)).toBeLessThan(C.CONF_AUTO);
    expect(nextDown(C.CONF_REVIEW)).toBeLessThan(C.CONF_REVIEW);
    expect(confidenceBand(nextDown(C.CONF_AUTO))).toBe('between');
    expect(confidenceBand(nextDown(C.CONF_REVIEW))).toBe('below_review');
  });

  it('does not promote values that six-decimal rounding would promote', () => {
    for (const below of [0.9199996, 0.91999999, 0.919999999999]) expect(confidenceBand(below)).toBe('between');
    for (const below of [0.6999996, 0.69999999, 0.699999999999]) expect(confidenceBand(below)).toBe('below_review');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0.01, 1.01])('rejects confidence %s', (confidence) => {
    expectRejected(() => confidenceBand(confidence));
  });

  it('the tier follows the band on real results at and just around the auto threshold', () => {
    // One keyword, found, high certainty: confidence = 0.5 x similarity + 0.5.
    const at = (similarity: number) => {
      const result = computeConfidence({
        prepared: prepareTranscript('potassium is low'),
        keywords: prepareKeywords(['potassium']),
        item: verifiedItem('covered', similarity, 0, 3),
        certainty: 'high',
      });
      return { result, tier: tier(result, 'covered').tier };
    };
    for (const similarity of [0.84, 0.84 - 1e-9, 0.84 + 1e-9, 0.4, 0.4 - 1e-9, 0.39]) {
      const { result, tier: got } = at(similarity);
      const band = confidenceBand(result.confidence);
      expect(got).toBe(band === 'at_or_above_auto' ? 'auto_approved' : band === 'between' ? 'standard_sample' : 'priority_review');
    }
    expect(at(0.84 - 1e-9).tier).toBe('standard_sample');
    expect(at(0.84 + 1e-9).tier).toBe('auto_approved');
    expect(at(0.4 - 1e-9).tier).toBe('priority_review');
    expect(at(0.4 + 1e-9).tier).toBe('standard_sample');
  });

  it('gives the exact tier side for every case with similarity 0 or 1 and up to 30 keywords', () => {
    const wS = Math.round(C.CONF_WEIGHTS.similarity * 1000);
    const wK = Math.round(C.CONF_WEIGHTS.keywordCoverage * 1000);
    const wP = Math.round(C.CONF_WEIGHTS.modelProxy * 1000);
    const auto = Math.round(C.CONF_AUTO * 100);
    const review = Math.round(C.CONF_REVIEW * 100);
    let cases = 0;
    let autoTies = 0;
    let reviewTies = 0;

    const check = (confidence: number, similarity: 0 | 1, k: number, n: number, certainty: Certainty) => {
      // Exact value as a ratio of integers: numerator / denominator.
      const proxyTenths = Math.round(C.CERTAINTY_MAP[certainty] * 10);
      const numerator = wS * 10 * n * similarity + wK * 10 * k + wP * proxyTenths * n;
      const denominator = 10000 * n;
      for (const [threshold, hundredths] of [[C.CONF_AUTO, auto], [C.CONF_REVIEW, review]] as const) {
        const side = Math.sign(numerator * 100 - hundredths * denominator);
        expect(Math.sign(confidence - threshold), `${similarity} ${k}/${n} ${certainty} vs ${threshold}`).toBe(side);
        if (side === 0) {
          expect(confidence).toBe(threshold);
          if (threshold === C.CONF_AUTO) autoTies += 1;
          else reviewTies += 1;
        }
      }
      cases += 1;
    };

    for (let n = 1; n <= 30; n += 1) {
      const names = Array.from({ length: n }, (_, i) => word(i));
      const keywords = prepareKeywords(names);
      expect(keywords.phrases).toHaveLength(n);
      for (let k = 0; k <= n; k += 1) {
        for (const certainty of CERTAINTIES) {
          // Quote basis, similarity 1: k of n keywords inside the match.
          const inside = prepareTranscript([...names.slice(0, k), 'filler'].join(' '));
          const quote = computeConfidence({ prepared: inside, keywords, item: verifiedItem('covered', 1, 0, k + 1), certainty });
          expect(quote.keywordsCounted).toBe(k);
          check(quote.confidence, 1, k, n, certainty);
          // Absence basis: k of n keywords absent; similarity 1 only when all are.
          const present = prepareTranscript([...names.slice(k), 'filler'].join(' '));
          const absence = computeConfidence({ prepared: present, keywords, item: modelMissed, certainty });
          expect(absence.keywordsCounted).toBe(k);
          expect(absence.similarity).toBe(k === n ? 1 : 0);
          check(absence.confidence, k === n ? 1 : 0, k, n, certainty);
        }
      }
    }
    expect(cases).toBe(2 * 3 * ((30 * 31) / 2 + 30));
    expect(autoTies).toBeGreaterThan(0);
    expect(reviewTies).toBeGreaterThan(0);
  });

  it('a fuzzy similarity of 0.96 with 1 to 8 keywords: observed to equal the threshold; a hair below stays below', () => {
    // 0.5 x 0.96 + 0.3 x 1 + 0.2 x 0.7 = 0.92. An observation for these eight cases, not a
    // general guarantee: a fuzzy similarity is a rounded ratio (see the file header).
    for (let n = 1; n <= 8; n += 1) {
      const names = Array.from({ length: n }, (_, i) => word(i));
      const input = { prepared: prepareTranscript(names.join(' ')), keywords: prepareKeywords(names), certainty: 'medium' as const };
      const tie = computeConfidence({ ...input, item: verifiedItem('covered', 0.96, 0, n) });
      expect(tie.confidence, `tie with ${n} keywords`).toBe(C.CONF_AUTO);
      expect(tier(tie, 'covered').tier).toBe('auto_approved');
      const below = computeConfidence({ ...input, item: verifiedItem('covered', 0.96 - 1e-9, 0, n) });
      expect(below.confidence).toBeLessThan(C.CONF_AUTO);
      expect(tier(below, 'covered').tier).toBe('standard_sample');
    }
  });
});

describe('"near the quote" is inside the matched token range', () => {
  // Tokens: alpha0 bravo1 potassium2 is3 low4 charlie5 blood6 pressure7 delta8
  const transcript = 'alpha bravo potassium is low charlie blood pressure delta';
  const quote = 'potassium is low';

  it('counts a keyword inside, and not one immediately outside or elsewhere', () => {
    const count = (keyword: string) => score(transcript, [keyword], 'covered', quote, 'high').result.keywordsCounted;
    const { item } = score(transcript, ['potassium'], 'covered', quote, 'high');
    expect(item.check).toMatchObject({ verified: true, match: { tokenStart: 2, tokenEnd: 5 } });
    expect(count('potassium')).toBe(1);
    expect(count('low')).toBe(1);
    expect(count('is low')).toBe(1);
    expect(count('potassium is low')).toBe(1);
    expect(count('bravo')).toBe(0); // token directly before tokenStart
    expect(count('charlie')).toBe(0); // token at tokenEnd
    expect(count('delta')).toBe(0); // elsewhere in the hand-off
    expect(count('blood pressure')).toBe(0);
  });

  it('does not count a phrase that crosses either end of the range', () => {
    const { result } = score(transcript, ['bravo potassium', 'low charlie', 'bravo potassium is low charlie'], 'covered', quote, 'high');
    expect(result.keywordsCounted).toBe(0);
    expect(result.keywordsTotal).toBe(3);
  });

  it('gives the share over all keywords', () => {
    const { result } = score(transcript, ['potassium', 'is low', 'bravo', 'charlie', 'delta', 'low charlie', 'bmp', 'k'], 'covered', quote, 'high');
    expect(result.keywordsCounted).toBe(2);
    expect(result.keywordCoverage).toBe(0.25);
  });

  it('matches whole tokens only', () => {
    const text = 'kcl was 13.1 today';
    const { result } = score(text, ['k', '3.1', 'day'], 'covered', text, 'high');
    expect(result.keywordsCounted).toBe(0);
    const absent = score(text, ['k', '3.1', 'day'], 'missed', '', 'high').result;
    expect(absent).toMatchObject({ keywordsCounted: 3, similarity: 1 });
  });

  it('normalizes keywords the way the hand-off is normalized', () => {
    const text = 'Her K+ is three point one and BP is low';
    const { result } = score(text, ['K', '3.1', 'B.P.', 'Blood Pressure'], 'covered', text, 'high');
    expect(result.keywordsCounted).toBe(2); // k, 3.1; "b p" and "blood pressure" are not there
  });

  it('reads the hand-off window, not the wording of the quote', () => {
    const handoff = 'his potassium level is low today again okay';
    const { item, result } = score(handoff, ['potassium', 'potasium'], 'covered', 'his potasium level is low today again okay', 'high');
    expect(item.check).toMatchObject({ verified: true, method: 'fuzzy' });
    expect(result.keywordsCounted).toBe(1);
    const only = (keyword: string) => score(handoff, [keyword], 'covered', 'his potasium level is low today again okay', 'high').result.keywordsCounted;
    expect(only('potassium')).toBe(1);
    expect(only('potasium')).toBe(0);
  });

  it('drops duplicate and empty keywords before counting', () => {
    const prepared = prepareKeywords(['Potassium', 'potassium', ' POTASSIUM ', '', '?!', 'bmp']);
    expect(prepared.phrases).toEqual([['potassium'], ['bmp']]);
    expect(prepared.missing).toBe(false);
  });
});

describe('holds and context status', () => {
  const exact = score('potassium is 3.1 and bmp is pending', ['potassium', '3.1', 'bmp'], 'covered', 'potassium is 3.1 and bmp is pending', 'high').result;
  const fuzzy = computeConfidence({
    prepared: prepareTranscript('potassium is low and bmp is pending'),
    keywords: prepareKeywords(['potassium', 'bmp']),
    item: verifiedItem('covered', 0.9, 0, 7),
    certainty: 'high',
  });

  it('both are well above the auto threshold', () => {
    expect(exact.confidence).toBe(1);
    expect(fuzzy.confidence).toBeCloseTo(0.95, 12);
  });

  it.each([['exact', exact], ['fuzzy', fuzzy]] as const)('%s: auto_approved only when context has passed and nothing holds', (_name, result) => {
    expect(tier(result, 'covered', 'passed')).toEqual({ tier: 'auto_approved', needsReview: false, reasons: [] });
    expect(tier(result, 'covered', 'not_checked')).toEqual({ tier: 'standard_sample', needsReview: false, reasons: ['context_not_checked'] });
    expect(tier(result, 'covered', 'held')).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['context_hold'] });
    expect(tier(result, 'covered', 'passed', true)).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['existing_hold'] });
    expect(tier(result, 'covered', 'held', true)).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['existing_hold', 'context_hold'] });
    expect(tier(result, 'covered', 'not_checked', true).tier).toBe('priority_review');
  });

  it('never clears an existing hold, at any confidence or context', () => {
    const seen = new Set<string>();
    for (const similarity of [0.1, 0.5, 0.86, 0.9, 1]) {
      for (const certainty of CERTAINTIES) {
        const result = computeConfidence({
          prepared: prepareTranscript('potassium is low and bmp is pending'),
          keywords: prepareKeywords(['potassium', 'bmp']),
          item: verifiedItem('covered', similarity, 0, 7),
          certainty,
        });
        seen.add(confidenceBand(result.confidence));
        for (const context of ['passed', 'held', 'not_checked'] as const) {
          const out = tier(result, 'covered', context, true);
          expect(out.tier).toBe('priority_review');
          expect(out.needsReview).toBe(true);
          expect(out.reasons).toContain('existing_hold');
        }
        const plain = tier(result, 'covered');
        expect(plain.needsReview).toBe(plain.tier === 'priority_review');
      }
    }
    expect(seen.size).toBe(3); // all three bands were exercised
  });

  it('never returns auto_approved without context passed', () => {
    for (const context of ['held', 'not_checked'] as const) {
      for (const hold of [true, false]) {
        expect(tier(exact, 'covered', context, hold).tier).not.toBe('auto_approved');
      }
    }
  });

  it('requires context and existingHold to be stated', () => {
    // @ts-expect-error context is required
    expectRejected(() => assignTier({ result: exact, verdict: 'covered', existingHold: false }));
    // @ts-expect-error existingHold is required
    expectRejected(() => assignTier({ result: exact, verdict: 'covered', context: 'passed' }));
    // @ts-expect-error not a context status
    expectRejected(() => assignTier({ result: exact, verdict: 'covered', existingHold: false, context: 'ok' }));
  });

});

describe('failed quotes use the absence formula and stay held', () => {
  const invented = 'potassium was critically low at 3.1 this morning';

  it('keywords absent: 1.00, still priority_review', () => {
    const { item, result } = score('He is resting comfortably this evening', ['potassium', 'bmp'], 'covered', invented, 'high');
    expect(item).toMatchObject({ verdict: 'missed', modelVerdict: 'covered', quoteFailed: true, needsReview: true, evidence: null });
    expect(result).toMatchObject({ basis: 'absence', similarity: 1, keywordCoverage: 1, quoteVerified: false, quoteFailed: true, needsReview: true });
    expect(result.confidence).toBe(1);
    for (const context of ['passed', 'held', 'not_checked'] as const) {
      const out = tier(result, 'missed', context);
      expect(out.tier).toBe('priority_review');
      expect(out.needsReview).toBe(true);
      expect(out.reasons).toContain('quote_failed');
    }
  });

  it('keywords present: similarity 0', () => {
    const { result } = score('His potassium and BMP were discussed with the family at length today', ['potassium', 'bmp'], 'partial', invented, 'high');
    expect(result).toMatchObject({ basis: 'absence', similarity: 0, keywordCoverage: 0, quoteFailed: true });
    expect(result.confidence).toBeCloseTo(0.2, 12);
    expect(tier(result, 'missed')).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['quote_failed', 'low_confidence'] });
  });

  it('keywords partly present: similarity 0, coverage is the absent share', () => {
    const { result } = score('The BMP was discussed with the family at length earlier today', ['potassium', 'bmp'], 'covered', invented, 'medium');
    expect(result).toMatchObject({ similarity: 0, keywordCoverage: 0.5, quoteFailed: true });
    expect(result.confidence).toBeCloseTo(0.29, 12);
    expect(tier(result, 'missed').tier).toBe('priority_review');
  });

  it('a high bestTextSimilarity changes nothing', () => {
    const { item } = score('He is resting comfortably this evening', ['potassium'], 'covered', invented, 'high');
    if (item.check === null || item.check.verified) throw new Error('expected a failed check');
    const run = (bestTextSimilarity: number) =>
      computeConfidence({
        prepared: prepareTranscript('He is resting comfortably this evening'),
        keywords: prepareKeywords(['potassium']),
        item: { ...item, check: { ...item.check!, bestTextSimilarity } as QuoteCheckedItem['check'] },
        certainty: 'high',
      });
    expect(run(0.99)).toEqual(run(0));
  });

  it('a copy with the hold flags switched off is rejected (review finding)', () => {
    const { result } = score('He is resting comfortably this evening', ['potassium', 'bmp'], 'covered', invented, 'high');
    expectRejected(() => tier({ ...result, quoteFailed: false, needsReview: false }, 'missed'));
    expectRejected(() => tier({ ...result, needsReview: false }, 'missed'));
    expectRejected(() => tier({ ...result }, 'missed'));
    expect(tier(result, 'missed').tier).toBe('priority_review');
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('the original result cannot have its hold flags changed (frozen at runtime)', () => {
    const { result } = score('He is resting comfortably this evening', ['potassium', 'bmp'], 'covered', invented, 'high');
    const writable = result as { -readonly [K in keyof ConfidenceResult]: ConfidenceResult[K] };
    expect(Object.isFrozen(result)).toBe(true);
    // Every field is a primitive, so a frozen object has nothing left to change.
    for (const value of Object.values(result)) expect(typeof value).not.toBe('object');
    expect(() => { writable.quoteFailed = false; }).toThrow(TypeError);
    expect(() => { writable.needsReview = false; }).toThrow(TypeError);
    expect(() => { writable.missingKeywords = false; }).toThrow(TypeError);
    expect(() => { writable.confidence = 0; }).toThrow(TypeError);
    expect(() => { writable.basis = 'quote'; }).toThrow(TypeError);
    expect(() => Object.defineProperty(result, 'needsReview', { value: false })).toThrow(TypeError);
    expect(() => Object.assign(result, { quoteFailed: false, needsReview: false })).toThrow(TypeError);
    expect(Reflect.set(result, 'quoteFailed', false)).toBe(false);
    expect(Reflect.deleteProperty(result, 'needsReview')).toBe(false);
    expect(result).toMatchObject({ quoteFailed: true, needsReview: true, confidence: 1, basis: 'absence' });
    expect(tier(result, 'missed')).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['quote_failed'] });

    // The same for a missing-keyword hold on a verified item.
    const held = computeConfidence({ prepared: prepareTranscript('potassium is low'), keywords: prepareKeywords([]), item: verifiedItem('covered', 1, 0, 3), certainty: 'high' });
    const heldWritable = held as { -readonly [K in keyof ConfidenceResult]: ConfidenceResult[K] };
    expect(() => { heldWritable.missingKeywords = false; }).toThrow(TypeError);
    expect(() => { heldWritable.needsReview = false; }).toThrow(TypeError);
    expect(() => { heldWritable.keywordsTotal = 1; }).toThrow(TypeError);
    expect(() => { heldWritable.confidence = 1; }).toThrow(TypeError);
    expect(tier(held, 'covered').tier).toBe('priority_review');

    // A tier result is frozen too.
    const out = tier(result, 'missed');
    expect(Object.isFrozen(out)).toBe(true);
    expect(Object.isFrozen(out.reasons)).toBe(true);
  });

  it('the downgraded item cannot be tiered as covered or partial', () => {
    const { result } = score('He is resting comfortably this evening', ['potassium'], 'covered', invented, 'high');
    expectRejected(() => tier(result, 'covered'));
    expectRejected(() => tier(result, 'partial'));
  });
});

describe('no usable keywords', () => {
  const none = [prepareKeywords([]), prepareKeywords(['', '   ', '?!', '...'])];

  it('reports missing from the prepared list', () => {
    for (const keywords of none) expect(keywords).toEqual({ phrases: [], missing: true });
    expect(prepareKeywords(['bmp']).missing).toBe(false);
  });

  it.each(['covered', 'partial'] as const)('%s with an exact quote and high certainty is held, not auto_approved', (verdict) => {
    for (const keywords of none) {
      const result = computeConfidence({ prepared: prepareTranscript('potassium is low'), keywords, item: verifiedItem(verdict, 1, 0, 3), certainty: 'high' });
      expect(result).toMatchObject({ missingKeywords: true, needsReview: true, keywordCoverage: 0, keywordsTotal: 0, similarity: 1 });
      expect(result.confidence).toBe(C.CONF_REVIEW); // 0.5 + 0 + 0.2: the number alone would say standard_sample
      for (const context of ['passed', 'held', 'not_checked'] as const) {
        const out = tier(result, verdict, context);
        expect(out.tier).toBe('priority_review');
        expect(out.needsReview).toBe(true);
        expect(out.reasons).toContain('missing_keywords');
      }
    }
  });

  it('missed with high certainty: similarity 0, not "all absent"', () => {
    for (const keywords of none) {
      const result = computeConfidence({ prepared: prepareTranscript('he is resting'), keywords, item: modelMissed, certainty: 'high' });
      expect(result).toMatchObject({ missingKeywords: true, needsReview: true, keywordCoverage: 0, similarity: 0 });
      expect(result.confidence).toBeCloseTo(0.2, 12);
      expect(Number.isFinite(result.confidence)).toBe(true);
      expect(tier(result, 'missed')).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['missing_keywords', 'low_confidence'] });
    }
  });

  it('a caller cannot switch the flag off', () => {
    const result = computeConfidence({ prepared: prepareTranscript('potassium is low'), keywords: none[0]!, item: verifiedItem('covered', 1, 0, 3), certainty: 'high' });
    expectRejected(() => tier({ ...result, missingKeywords: false, confidence: 1 }, 'covered'));
    expectRejected(() => tier({ ...result, missingKeywords: false, keywordsTotal: 1, needsReview: false, confidence: 1 }, 'covered'));
    expect(tier(result, 'covered').tier).toBe('priority_review');
    // A hand-made keyword object that claims "not missing" is not believed either.
    const forged = computeConfidence({ prepared: prepareTranscript('potassium is low'), keywords: { phrases: [], missing: false }, item: verifiedItem('covered', 1, 0, 3), certainty: 'high' });
    expect(forged.missingKeywords).toBe(true);
    expectRejected(() => computeConfidence({ prepared: prepareTranscript('potassium is low'), keywords: { phrases: [[]], missing: false }, item: verifiedItem('covered', 1, 0, 3), certainty: 'high' }));
    expect(tier(forged, 'covered').tier).toBe('priority_review');
  });
});

describe('caps', () => {
  it('missed with no quote never exceeds standard_sample', () => {
    const { result } = score('He is resting', ['potassium'], 'missed', '', 'high');
    expect(result.confidence).toBe(1);
    for (const context of ['passed', 'not_checked'] as const) {
      expect(tier(result, 'missed', context).tier).toBe('standard_sample');
    }
    expect(tier(result, 'missed', 'not_checked').reasons).toEqual(['missed_no_quote_cap', 'context_not_checked']);
  });

  it('ignores evidence text on an item the model called missed', () => {
    const { item, result } = score('He is resting', ['potassium'], 'missed', 'He is resting', 'high');
    expect(item.check).toBeNull();
    expect(result.basis).toBe('absence');
  });

  it('partial is capped at standard_sample, and falls to priority_review below the review threshold', () => {
    const high = score('potassium is low', ['potassium'], 'partial', 'potassium is low', 'high').result;
    expect(high.confidence).toBe(1);
    expect(tier(high, 'partial')).toEqual({ tier: 'standard_sample', needsReview: false, reasons: ['partial_cap'] });
    const low = computeConfidence({
      prepared: prepareTranscript('he seems a little off tonight'),
      keywords: prepareKeywords(['potassium', 'bmp']),
      item: verifiedItem('partial', 0.86, 0, 6),
      certainty: 'low',
    });
    expect(low.confidence).toBeCloseTo(0.51, 12);
    expect(tier(low, 'partial')).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['low_confidence'] });
  });

  it('a blocked child takes the parent result and is never auto_approved', () => {
    const parent = score('He is resting', ['potassium'], 'missed', '', 'high').result;
    expect(tier(parent, 'blocked_by_unrecognized_cue')).toEqual({ tier: 'standard_sample', needsReview: false, reasons: ['blocked_cap'] });
    expect(tier(parent, 'blocked_by_unrecognized_cue', 'passed', true).tier).toBe('priority_review');
    const covered = score('potassium is low', ['potassium'], 'covered', 'potassium is low', 'high').result;
    expect(tier(covered, 'blocked_by_unrecognized_cue').tier).toBe('standard_sample');
  });
});

describe('inconsistent input is rejected', () => {
  const prepared = prepareTranscript('potassium is low tonight');
  const keywords = prepareKeywords(['potassium']);
  const run = (item: QuoteCheckedItem, certainty: Certainty = 'high') => computeConfidence({ prepared, keywords, item, certainty });
  const failed: QuoteCheckedItem = {
    keyItemId: 'item-1',
    modelVerdict: 'covered',
    verdict: 'missed',
    needsReview: true,
    quoteFailed: true,
    evidence: null,
    check: { verified: false, method: null, match: null, bestTextSimilarity: 0.5, reason: 'below_threshold' },
  };

  it('accepts the three shapes B1 produces', () => {
    expect(run(verifiedItem('covered', 1, 0, 3)).basis).toBe('quote');
    expect(run(modelMissed).basis).toBe('absence');
    expect(run(failed)).toMatchObject({ basis: 'absence', quoteFailed: true, needsReview: true });
  });

  it.each(['covered', 'partial'] as const)('%s without a verified quote', (verdict) => {
    expectRejected(() => run({ ...modelMissed, modelVerdict: verdict, verdict }));
    expectRejected(() => run({ ...failed, modelVerdict: verdict, verdict }));
    expectRejected(() => run({ ...failed, modelVerdict: verdict, verdict, quoteFailed: false, needsReview: false }));
  });

  it('a failed quote without B1\'s hold', () => {
    expectRejected(() => run({ ...failed, quoteFailed: false }));
    expectRejected(() => run({ ...failed, needsReview: false }));
    expectRejected(() => run({ ...failed, quoteFailed: false, needsReview: false }));
    expectRejected(() => run({ ...failed, modelVerdict: 'missed' }));
  });

  it('missed with a verified quote, or covered by the model with no check', () => {
    expectRejected(() => run({ ...verifiedItem('covered', 1, 0, 3), verdict: 'missed' }));
    expectRejected(() => run({ ...modelMissed, modelVerdict: 'covered' }));
    expectRejected(() => run({ ...modelMissed, quoteFailed: true, needsReview: true }));
    expectRejected(() => run({ ...modelMissed, needsReview: true }));
  });

  it('a verified item that carries a failure flag or a changed verdict', () => {
    expectRejected(() => run({ ...verifiedItem('covered', 1, 0, 3), quoteFailed: true }));
    expectRejected(() => run({ ...verifiedItem('covered', 1, 0, 3), needsReview: true }));
    expectRejected(() => run({ ...verifiedItem('covered', 1, 0, 3), modelVerdict: 'partial' }));
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0.1, 1.1])('similarity %s', (similarity) => {
    expectRejected(() => run(verifiedItem('covered', similarity, 0, 3)));
  });

  it.each([
    [0, 0], [2, 2], [3, 1], [-1, 2], [0, 5], [4, 5], [0.5, 2], [0, 2.5],
    [Number.NaN, 2], [0, Number.NaN], [0, Number.POSITIVE_INFINITY], [Number.NEGATIVE_INFINITY, 2],
  ])('match range [%s, %s) against 4 tokens', (tokenStart, tokenEnd) => {
    expect(prepared.tokens).toHaveLength(4);
    expectRejected(() => run(verifiedItem('covered', 1, tokenStart, tokenEnd)));
  });

  it('accepts the full range and a one-token range', () => {
    expect(run(verifiedItem('covered', 1, 0, 4)).keywordsCounted).toBe(1);
    expect(run(verifiedItem('covered', 1, 3, 4)).keywordsCounted).toBe(0);
  });

  it('an unknown certainty or verdict', () => {
    expectRejected(() => run(modelMissed, 'certain' as Certainty));
    expectRejected(() => run(modelMissed, 'toString' as Certainty));
    expectRejected(() => run({ ...modelMissed, verdict: 'blocked_by_unrecognized_cue' as ModelVerdict }));
  });

  describe('assignTier', () => {
    const good = run(verifiedItem('covered', 1, 0, 3));
    const absent = run(modelMissed);

    it.each([Number.NaN, Number.POSITIVE_INFINITY, -0.01, 1.01, 0.5, 1])('a copy with confidence %s is rejected', (confidence) => {
      expectRejected(() => tier({ ...good, confidence }, 'covered'));
      expectRejected(() => tier({ ...absent, confidence }, 'missed'));
      expectRejected(() => tier({ ...absent, confidence }, 'blocked_by_unrecognized_cue', 'held', true));
    });

    it('anything that is not the object computeConfidence returned is rejected', () => {
      expectRejected(() => tier({ ...good }, 'covered'));
      expectRejected(() => tier(JSON.parse(JSON.stringify(good)) as ConfidenceResult, 'covered'));
      expectRejected(() => tier(null as unknown as ConfidenceResult, 'covered'));
      expectRejected(() => tier({ ...good, quoteFailed: undefined as unknown as boolean }, 'covered'));
      expect(tier(good, 'covered').tier).toBe('auto_approved');
    });

    it('a verdict that does not fit the result', () => {
      expectRejected(() => tier(absent, 'covered'));
      expectRejected(() => tier(absent, 'partial'));
      expectRejected(() => tier(good, 'missed'));
      expectRejected(() => tier(good, 'approved' as ItemVerdict));
    });
  });
});

describe('C28 window-trimming strings, through B1 then B2', () => {
  // B2 alone does not see the "not" before the match. The end-to-end rule
  // (this item must not earn credit) belongs to B3 and B4; this test pins what
  // B2 guarantees until then.
  const handoff = 'His pressure is not stable and he is resting comfortably in bed with family at the bedside this evening';
  const quote = 'is stable and he is resting comfortably in bed with family at the bedside this evening';

  it('is not auto_approved unless context is reported as passed, and is held when context holds', () => {
    const { item, result } = score(handoff, ['stable'], 'covered', quote, 'high');
    expect(item.check).toMatchObject({ verified: true, method: 'fuzzy', match: { tokenStart: 4, tokenEnd: 19 } });
    expect(prepareTranscript(handoff).tokens[3]).toBe('not');
    expect(result.confidence).toBeGreaterThanOrEqual(C.CONF_AUTO);
    expect(tier(result, 'covered', 'not_checked')).toEqual({ tier: 'standard_sample', needsReview: false, reasons: ['context_not_checked'] });
    expect(tier(result, 'covered', 'held')).toEqual({ tier: 'priority_review', needsReview: true, reasons: ['context_hold'] });
    // What B3 must prevent: with context wrongly reported as passed, the number alone approves it.
    expect(tier(result, 'covered', 'passed').tier).toBe('auto_approved');
  });
});

describe('seeded Bed 12 quotes (measured, nothing tuned)', () => {
  type Scenario = { key: { items: { code: string; keywords: string[] }[] } };
  type SeedAttempts = {
    variants: Record<string, { transcript: string; items: Record<string, { verdict: string; quote: string | null }> }>;
  };
  const scenario = JSON.parse(readFileSync(path.join(root, 'content/scenarios/bed12.scenario.json'), 'utf8')) as Scenario;
  const seed = JSON.parse(readFileSync(path.join(root, 'content/scenarios/bed12.seed-attempts.json'), 'utf8')) as SeedAttempts;
  const keywordsByCode = new Map(scenario.key.items.map((i) => [i.code, i.keywords]));

  it('every key item has usable keywords', () => {
    expect(keywordsByCode.size).toBe(11);
    for (const keywords of keywordsByCode.values()) expect(prepareKeywords(keywords).missing).toBe(false);
  });

  it('scores every seeded item the model could have returned, at each certainty', () => {
    const lines: string[] = [];
    const totals: Record<string, Record<string, number>> = {};
    let scored = 0;
    for (const [name, variant] of Object.entries(seed.variants)) {
      for (const [codeName, seeded] of Object.entries(variant.items)) {
        if (seeded.verdict === 'blocked_by_unrecognized_cue') continue; // set by code in B3
        const verdict = seeded.verdict as ModelVerdict;
        const perCertainty: string[] = [];
        for (const certainty of CERTAINTIES) {
          const { item, result } = score(variant.transcript, keywordsByCode.get(codeName)!, verdict, seeded.quote ?? '', certainty);
          expect(item.verdict).toBe(verdict);
          expect(result.confidence).toBeGreaterThanOrEqual(0);
          expect(result.confidence).toBeLessThanOrEqual(1);
          const out = tier(result, verdict, 'passed');
          const bucket = (totals[certainty] ??= {});
          bucket[out.tier] = (bucket[out.tier] ?? 0) + 1;
          perCertainty.push(`${certainty} ${result.confidence.toFixed(3)} ${out.tier}`);
          if (certainty === 'high') {
            lines.push(`${name} ${codeName} ${verdict} kw ${result.keywordsCounted}/${result.keywordsTotal}`);
          }
        }
        lines[lines.length - 1] += ` | ${perCertainty.join(' | ')}`;
        scored += 1;
      }
    }
    expect(scored).toBe(31);
    console.log(['B2 seeded distribution (context passed):', JSON.stringify(totals), ...lines].join('\n'));
  });
});
