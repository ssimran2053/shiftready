import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { C } from '@/lib/config/constants';
import {
  NEGATION_MARKERS,
  QUOTE_WINDOW_MAX_RATIO,
  QUOTE_WINDOW_MIN_RATIO,
  checkQuote,
  checkQuoteIn,
  prepareTranscript,
  verifyItemQuotes,
  type QuoteCheck,
} from '@/lib/scoring/quotes';

// Ticket B1: REQ-FUNC-031, REQ-FUNC-032. Contract: SDD §7.2, 05a §5.1, TS-05.

const root = path.resolve(import.meta.dirname, '../..');
const source = readFileSync(path.join(root, 'lib/scoring/quotes.ts'), 'utf8');
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

type SeedAttempts = {
  variants: Record<string, { transcript: string; items: Record<string, { verdict: string; quote: string | null }> }>;
};
const seedAttempts = JSON.parse(
  readFileSync(path.join(root, 'content/scenarios/bed12.seed-attempts.json'), 'utf8'),
) as SeedAttempts;

function expectFailure(result: QuoteCheck, reason: string) {
  expect(result.verified).toBe(false);
  if (result.verified) throw new Error('unreachable');
  expect(result.reason).toBe(reason);
  expect(result.match).toBeNull();
  expect(result.method).toBeNull();
  expect('similarity' in result).toBe(false);
  return result;
}
function expectVerified(result: QuoteCheck, method: 'exact' | 'fuzzy') {
  expect(result.verified).toBe(true);
  if (!result.verified) throw new Error(`not verified: ${result.reason}`);
  expect(result.method).toBe(method);
  expect('bestTextSimilarity' in result).toBe(false);
  expect('reason' in result).toBe(false);
  return result;
}

describe('step 1: exact match on whole tokens', () => {
  it('verifies every seeded quote against its seeded hand-off text', () => {
    let count = 0;
    for (const variant of Object.values(seedAttempts.variants)) {
      for (const item of Object.values(variant.items)) {
        if (item.quote === null) continue;
        const result = expectVerified(checkQuote(variant.transcript, item.quote), 'exact');
        expect(result.similarity).toBe(1);
        count += 1;
      }
    }
    expect(count).toBe(30);
  });

  it('ignores case, punctuation and number wording, through normalize', () => {
    expectVerified(checkQuote('His potassium is three point one this morning.', 'potassium is 3.1 this morning'), 'exact');
    expectVerified(checkQuote("He isn't in pain.", 'he is not in pain'), 'exact');
  });

  it('reports the token range with an exclusive end', () => {
    const result = expectVerified(checkQuote('Bed 12. His potassium is low today.', 'potassium is low'), 'exact');
    expect(result.match).toEqual({ tokenStart: 3, tokenEnd: 6 });
    const tokens = prepareTranscript('Bed 12. His potassium is low today.').tokens;
    expect(tokens.slice(result.match.tokenStart, result.match.tokenEnd)).toEqual(['potassium', 'is', 'low']);
  });

  it('does not find a quote inside a longer word or number (C13)', () => {
    expectFailure(checkQuote('his heart rate is up', 'art'), 'below_threshold');
    // No 3-character window exists beside these tokens.
    expectFailure(checkQuote('potassium 13.1', '3.1'), 'no_window');
    expectFailure(checkQuote('potassium 3.15', '3.1'), 'no_window');
    expectFailure(checkQuote('k 13.1 now', '3.1'), 'below_threshold');
  });

  it('picks the earliest of repeated occurrences', () => {
    const result = expectVerified(
      checkQuote('Potassium is low. Blood pressure is falling. Potassium is low.', 'potassium is low'),
      'exact',
    );
    expect(result.match).toEqual({ tokenStart: 0, tokenEnd: 3 });
  });

  it('verifies a quote whose negation sits just outside the matched span: context is B3 work', () => {
    // The wording occurs, so B1 verifies it. Whether "not" in front of the
    // match reverses its meaning is for B3, which reads the surrounding text.
    const result = expectVerified(
      checkQuote('He is not hemodynamically stable at this time', 'hemodynamically stable at this time'),
      'exact',
    );
    expect(result.match).toEqual({ tokenStart: 3, tokenEnd: 8 });
  });
});

describe('step 2: thresholds (SDD §15 boundaries)', () => {
  const a = (n: number) => 'a'.repeat(n);
  const b = (n: number) => 'b'.repeat(n);

  it('passes at exactly 0.86 without a number', () => {
    const result = expectVerified(checkQuote(a(43) + b(7), a(50)), 'fuzzy');
    expect(result.similarity).toBe(C.TAU_FUZZY_DEFAULT);
    expect(result.match).toEqual({ tokenStart: 0, tokenEnd: 1 });
  });

  it('fails at 0.8599', () => {
    const result = expectFailure(checkQuote(a(8599) + b(1401), a(10000)), 'below_threshold');
    expect(result.bestTextSimilarity).toBe(0.8599);
  });

  it('fails at 0.84', () => {
    expect(expectFailure(checkQuote(a(42) + b(8), a(50)), 'below_threshold').bestTextSimilarity).toBe(0.84);
  });

  it('with a number: passes at exactly 0.90, fails at 0.88', () => {
    const quote = `${a(48)} 7`;
    const pass = expectVerified(checkQuote(`${a(43)}${b(5)} 7`, quote), 'fuzzy');
    expect(pass.similarity).toBe(C.TAU_FUZZY_NUMERIC);
    expect(pass.match).toEqual({ tokenStart: 0, tokenEnd: 2 });
    expect(expectFailure(checkQuote(`${a(42)}${b(6)} 7`, quote), 'below_threshold').bestTextSimilarity).toBe(0.88);
  });

  it('the same 0.88 passes when the quote has no number', () => {
    expect(expectVerified(checkQuote(`${a(42)}${b(6)} z`, `${a(48)} z`), 'fuzzy').similarity).toBe(0.88);
  });

  it('a token that only contains a digit still makes the quote numeric', () => {
    expectFailure(checkQuote(`${a(42)}${b(6)} q12h`, `${a(48)} q12h`), 'below_threshold');
  });
});

describe('step 2: window range', () => {
  it('uses windows from 0.8 to 1.2 times the quote length, in characters', () => {
    const quote = 'abcdefghij';
    expect(expectFailure(checkQuote('abcdefgh', quote), 'below_threshold').bestTextSimilarity).toBe(0.8);
    expectFailure(checkQuote('abcdefg', quote), 'no_window');
    expect(expectFailure(checkQuote('abcdefghijkl', quote), 'below_threshold').bestTextSimilarity).toBeCloseTo(10 / 12, 10);
    expectFailure(checkQuote('abcdefghijklm', quote), 'no_window');
  });

  it('rounds the range inward without float error (0.8 x 15 = 12)', () => {
    expect(expectFailure(checkQuote('abcdefghijkl', 'abcdefghijklmno'), 'below_threshold').bestTextSimilarity).toBe(0.8);
    expectFailure(checkQuote('abcdefghijk', 'abcdefghijklmno'), 'no_window');
  });

  it('pins the ratios, which are local to quotes.ts by decision', () => {
    expect(QUOTE_WINDOW_MIN_RATIO).toBe(0.8);
    expect(QUOTE_WINDOW_MAX_RATIO).toBe(1.2);
  });

  it('finds a quote with a typo inside a longer hand-off', () => {
    const transcript = 'This is Bed 12. Telemetry shows sinus tachycardia with new PVCs. He is resting.';
    const result = expectVerified(checkQuote(transcript, 'Telemetry shows sinus tachycarida with new PVCs'), 'fuzzy');
    expect(result.match).toEqual({ tokenStart: 4, tokenEnd: 11 });
    expect(result.similarity).toBeGreaterThan(0.9);
    expect(result.similarity).toBeLessThan(1);
  });
});

describe('step 2: numeric tokens must match exactly', () => {
  const quote = 'potassium is 3.1 this morning';

  it.each([
    ['13.1', 'the potassium is 13.1 this morning'],
    ['3.15', 'the potassium is 3.15 this morning'],
    ['3.2', 'the potassium is 3.2 this morning'],
    ['3.10', 'the potassium is 3.10 this morning'],
  ])('rejects %s for 3.1 although the text is close', (_label, transcript) => {
    const result = expectFailure(checkQuote(transcript, quote), 'number_mismatch');
    expect(result.bestTextSimilarity).toBeGreaterThanOrEqual(C.TAU_FUZZY_NUMERIC);
  });

  it('rejects an extra number in the window', () => {
    expectFailure(checkQuote('potassium is 3.1 4 this morning', quote), 'number_mismatch');
  });

  it('rejects a missing number in the window', () => {
    expectFailure(
      checkQuote('bp 84 over and falling since noon today', 'bp 84 over 50 and falling since noon'),
      'number_mismatch',
    );
  });

  it('accepts the same numbers with a typo elsewhere', () => {
    const result = expectVerified(checkQuote('the potasium is 3.1 this morning', quote), 'fuzzy');
    expect(result.match).toEqual({ tokenStart: 1, tokenEnd: 6 });
  });

  it('"84/50" against "84 over 50": the numbers agree, so only the text distance decides', () => {
    const transcript = 'BP 84 over 50 and falling since noon despite the fluid bolus given earlier';
    // Short quote: 5 of 36 characters differ, under 0.90.
    expectFailure(checkQuote(transcript, 'BP 84/50 and falling since noon'), 'below_threshold');
    // Longer quote: the same 5 characters are a smaller share.
    expectVerified(
      checkQuote(transcript, 'BP 84/50 and falling since noon despite the fluid bolus given earlier'),
      'fuzzy',
    );
  });
});

describe('step 2: negation consistency', () => {
  const withNot = 'The patient is not complaining of any chest pain or shortness of breath at this time';
  const without = 'The patient is complaining of any chest pain or shortness of breath at this time';

  it('rejects a long quote that drops "not", although similarity alone would pass', () => {
    const result = expectFailure(checkQuote(withNot, without), 'negation_mismatch');
    expect(result.bestTextSimilarity).toBeGreaterThan(0.95);
  });

  it('rejects a quote that adds "not"', () => {
    const result = expectFailure(checkQuote(without, withNot), 'negation_mismatch');
    expect(result.bestTextSimilarity).toBeGreaterThan(0.95);
  });

  it('rejects a changed marker ("no" for "not")', () => {
    expectFailure(
      checkQuote(
        'The patient has no chest pain or shortness of breath at this time today',
        'The patient has not chest pain or shortness of breath at this time today',
      ),
      'negation_mismatch',
    );
  });

  it('rejects a dropped contraction: "isn\'t" carries "not" after normalization', () => {
    expectFailure(
      checkQuote(
        "The patient isn't complaining of any chest pain or shortness of breath at this time",
        'The patient is complaining of any chest pain or shortness of breath at this tme',
      ),
      'negation_mismatch',
    );
  });

  it('plain "wont" and "cant" are not markers: their ambiguity stays with C16', () => {
    // Three and two characters of distance, nothing else. Downstream handling (C16), not B1.
    expectVerified(
      checkQuote(
        'after dinner tonight he wont take his evening medications and refuses the morning dose',
        'after dinner tonight he will take his evening medications and refuses the morning dose',
      ),
      'fuzzy',
    );
    expectVerified(
      checkQuote(
        'since this morning she cant keep down any of her oral medications or fluids',
        'since this morning she can keep down any of her oral medications or fluids',
      ),
      'fuzzy',
    );
    // With the apostrophe, normalize gives "will not" and the marker is compared.
    expectFailure(
      checkQuote(
        "after dinner tonight he won't take his evening medications and refuses the morning dose",
        'after dinner tonight he will take his evening medications and refuses the morning dose',
      ),
      'negation_mismatch',
    );
  });

  it('accepts the same markers with a typo elsewhere', () => {
    const result = expectVerified(
      checkQuote(
        'Earlier today. The patient is not complaining of any chest pain or shortness of breath',
        'The patient is not complaining of any chest pian or shortness of breath',
      ),
      'fuzzy',
    );
    expect(result.match).toEqual({ tokenStart: 2, tokenEnd: 15 });
  });

  it('pins the initial marker set', () => {
    expect([...NEGATION_MARKERS].sort()).toEqual(
      [
        // SDD §6.3
        'not', 'no', 'never', 'denies', 'unsure', 'unknown', 'without',
        // extension approved by Sim, Nov 16
        'none', 'neither', 'nor', 'denied', 'deny', 'denying', 'negative', 'unable',
      ].sort(),
    );
    expect(NEGATION_MARKERS.has('cant')).toBe(false);
    expect(NEGATION_MARKERS.has('wont')).toBe(false);
  });

  it.each([...NEGATION_MARKERS])('recognizes "%s": a quote that drops it is rejected', (marker) => {
    const tail = 'reports chest pain or shortness of breath at this time today';
    expectFailure(checkQuote(`the patient ${marker} ${tail}`, `the patient ${tail}`), 'negation_mismatch');
  });

  it('LIMIT: words outside the list are not markers', () => {
    // "unstable" for "stable" is one prefix, two characters. Not caught.
    expectVerified(
      checkQuote(
        'he remains hemodynamically unstable on the current dose of furosemide tonight',
        'he remains hemodynamically stable on the current dose of furosemide tonight',
      ),
      'fuzzy',
    );
  });

});

describe('LIMIT: a marker or number just outside a fuzzy window is not seen (context is B3 work)', () => {
  const resting = 'stable and he is resting comfortably in bed with family at the bedside this evening';

  it('REGRESSION CASE for B3 and B4 (C28): a long quote verifies against the window that begins just after "not"', () => {
    // A fuzzy result means "similar enough", not "this wording occurs". B3
    // must read the context before B4 can award credit for this item.
    // The quote says "is stable"; the hand-off says "is not stable". The
    // window from "stable" on holds no marker and is 3 characters short: 83
    // of 86. B1 reports where the wording was found; "not" is the token
    // directly before tokenStart, for B3 to read.
    const transcript = `His pressure is not ${resting}`;
    const result = expectVerified(checkQuote(transcript, `is ${resting}`), 'fuzzy');
    expect(result.match).toEqual({ tokenStart: 4, tokenEnd: 19 });
    expect(result.similarity).toBeCloseTo(83 / 86, 10);
    expect(prepareTranscript(transcript).tokens[result.match.tokenStart - 1]).toBe('not');
  });

  it('a marker hidden behind a repeated word', () => {
    const result = expectVerified(
      checkQuote('patient is not the patient stablx and resting', 'patient is stable and resting'),
      'fuzzy',
    );
    expect(result.match).toEqual({ tokenStart: 4, tokenEnd: 8 });
  });

  it('a short quote cannot do this: the lost characters are too large a share', () => {
    expectFailure(checkQuote('pressure is not stable tonight', 'pressure is stable tonight'), 'negation_mismatch');
  });

  it('a number just outside the window is not compared', () => {
    const result = expectVerified(
      checkQuote(
        'bp 84 over 50 and falling since noon despte the fluid bolus given earlier 500',
        'bp 84 over 50 and falling since noon despite the fluid bolus given earlir',
      ),
      'fuzzy',
    );
    expect(result.match).toEqual({ tokenStart: 0, tokenEnd: 14 });
  });
});

describe('step 2: the best eligible window is chosen', () => {
  it('a closer window with the wrong number does not hide a valid one', () => {
    const result = expectVerified(
      checkQuote(
        'His potassium level is 3.2 this morning. Later his potassium level is 3.1 this mornn',
        'his potassium level is 3.1 this morning',
      ),
      'fuzzy',
    );
    expect(result.match).toEqual({ tokenStart: 8, tokenEnd: 15 });
    expect(result.similarity).toBeCloseTo(37 / 39, 10);
  });

  it('a closer window with a different negation marker does not hide a valid one', () => {
    const result = expectVerified(
      checkQuote(
        'She is no tolerating oral intake and remains nauseated today. Earlier she is not tolerating oral intake and remains nauzeatd today',
        'she is not tolerating oral intake and remains nauseated today',
      ),
      'fuzzy',
    );
    expect(result.match).toEqual({ tokenStart: 11, tokenEnd: 21 });
    expect(result.similarity).toBeGreaterThanOrEqual(C.TAU_FUZZY_DEFAULT);
    expect(result.similarity).toBeLessThan(60 / 61);
  });

  it('an eligible window under the threshold does not verify', () => {
    // The only window with 3.1 is far from the quote; the close one has 3.2.
    expectFailure(
      checkQuote(
        'His potassium level is 3.2 this morning. Sodium 3.1 xx yy zz',
        'his potassium level is 3.1 this morning',
      ),
      'number_mismatch',
    );
  });

  it('equal fuzzy scores: the earliest occurrence', () => {
    const result = expectVerified(
      checkQuote(
        'Potasium is low and trending down. Potasium is low and trending down.',
        'potassium is low and trending down',
      ),
      'fuzzy',
    );
    expect(result.match).toEqual({ tokenStart: 0, tokenEnd: 6 });
  });
});

describe('failure reasons are deterministic', () => {
  it.each([[''], ['   '], ['...'], ['—'], ['"?!"']])('empty_quote for %j', (quote) => {
    expect(expectFailure(checkQuote('Bed 12, potassium is low', quote), 'empty_quote').bestTextSimilarity).toBe(0);
  });

  it('no_window for an empty transcript or a quote far longer than the transcript', () => {
    expect(expectFailure(checkQuote('', 'potassium is low'), 'no_window').bestTextSimilarity).toBe(0);
    expectFailure(checkQuote('...', 'potassium is low'), 'no_window');
    expectFailure(checkQuote('potassium', 'potassium is low and the repeat is pending'), 'no_window');
  });

  it('below_threshold for an invented quote', () => {
    const result = expectFailure(
      checkQuote(seedAttempts.variants.h4_missed!.transcript, 'His potassium is 3.1 and the repeat BMP is still pending'),
      'below_threshold',
    );
    expect(result.bestTextSimilarity).toBeLessThan(C.TAU_FUZZY_NUMERIC);
  });

  it('number_mismatch comes before negation_mismatch when both differ', () => {
    expectFailure(
      checkQuote(
        'bp is not 84 over 50 after the second fluid bolus this afternoon',
        'bp is 84 over 51 after the second fluid bolus this afternoon',
      ),
      'number_mismatch',
    );
  });

  it('gives the same result on a second call', () => {
    const args = ['The potassium is 13.1 this morning', 'potassium is 3.1 this morning'] as const;
    expect(checkQuote(...args)).toEqual(checkQuote(...args));
  });
});

describe('normalize once (C15)', () => {
  it('calls normalize exactly twice in the source: the transcript and the quote', () => {
    expect(code.match(/\bnormalize\(/g)).toHaveLength(2);
    expect(code).toMatch(/normalize\(transcript\)/);
    expect(code).toMatch(/normalize\(quote\)/);
  });

  it('keeps the single-pass result where a second pass would join a decimal', () => {
    const transcript = 'K was 3, point 1 today';
    expect(prepareTranscript(transcript).tokens).toEqual(['k', 'was', '3', 'point', '1', 'today']);
    // A second pass would give "k was 3.1 today" and verify this quote.
    expect(checkQuote(transcript, '3.1').verified).toBe(false);
    expect(expectVerified(checkQuote(transcript, '3, point 1'), 'exact').match).toEqual({ tokenStart: 2, tokenEnd: 5 });
  });

  it('checkQuoteIn with a prepared transcript equals checkQuote', () => {
    const transcript = seedAttempts.variants.h4_covered!.transcript;
    const prepared = prepareTranscript(transcript);
    for (const quote of ['His potassium is 3.1', 'his potasium is 3.1 and the repeat BMP is still pending', 'nope']) {
      expect(checkQuoteIn(prepared, quote)).toEqual(checkQuote(transcript, quote));
    }
  });
});

describe('locked thresholds', () => {
  it('reads both thresholds from constants and holds no literal copy', () => {
    expect(code).toContain('C.TAU_FUZZY_DEFAULT');
    expect(code).toContain('C.TAU_FUZZY_NUMERIC');
    expect(code).not.toMatch(/0\.86|0\.9\b|0\.90/);
  });

  it('imports only constants and normalize', () => {
    const imports = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
    expect(imports).toEqual(['@/lib/config/constants', '@/lib/normalize']);
  });
});

describe('verifyItemQuotes (05a §5.1, REQ-FUNC-032, TS-05)', () => {
  const transcript = seedAttempts.variants.h4_partial!.transcript;

  it('keeps a covered or partial verdict whose quote is verified', () => {
    const [h1, h4] = verifyItemQuotes(transcript, [
      { keyItemId: 'H1', verdict: 'covered', evidence: 'Bed 12, a 72-year-old man' },
      { keyItemId: 'H4', verdict: 'partial', evidence: 'His potassium is low' },
    ]);
    expect(h1).toMatchObject({
      keyItemId: 'H1', modelVerdict: 'covered', verdict: 'covered', needsReview: false, quoteFailed: false,
      evidence: 'Bed 12, a 72-year-old man',
    });
    expect(h1!.check?.verified).toBe(true);
    expect(h4).toMatchObject({ verdict: 'partial', needsReview: false, quoteFailed: false, evidence: 'His potassium is low' });
  });

  it.each(['covered', 'partial'] as const)('TS-05: %s with evidence not in the transcript becomes missed and held', (verdict) => {
    const [item] = verifyItemQuotes(transcript, [
      { keyItemId: 'H4', verdict, evidence: 'His potassium is 3.1 and the repeat BMP is still pending' },
    ]);
    expect(item).toMatchObject({
      keyItemId: 'H4', modelVerdict: verdict, verdict: 'missed', needsReview: true, quoteFailed: true, evidence: null,
    });
    expect(item!.check).toMatchObject({ verified: false, match: null });
  });

  it.each([[''], ['  '], ['...']])('covered with the empty quote %j becomes missed and held', (evidence) => {
    const [item] = verifyItemQuotes(transcript, [{ keyItemId: 'H2', verdict: 'covered', evidence }]);
    expect(item).toMatchObject({ verdict: 'missed', needsReview: true, quoteFailed: true, evidence: null });
    expect(item!.check).toMatchObject({ verified: false, reason: 'empty_quote' });
  });

  it('does not check a missed item and drops any evidence it carries', () => {
    const results = verifyItemQuotes(transcript, [
      { keyItemId: 'H4', verdict: 'missed', evidence: '' },
      { keyItemId: 'H5', verdict: 'missed', evidence: 'His potassium is low' },
      { keyItemId: 'H6', verdict: 'missed', evidence: 'text that is not in the hand-off' },
    ]);
    for (const item of results) {
      expect(item).toMatchObject({
        modelVerdict: 'missed', verdict: 'missed', needsReview: false, quoteFailed: false, evidence: null, check: null,
      });
    }
  });

  it('returns one result per input item, in the same order, and nothing for an empty list', () => {
    const ids = ['H3', 'H1', 'H3', 'H2'];
    const results = verifyItemQuotes(transcript, ids.map((keyItemId) => ({ keyItemId, verdict: 'missed', evidence: '' })));
    expect(results.map((r) => r.keyItemId)).toEqual(ids);
    expect(verifyItemQuotes(transcript, [])).toEqual([]);
  });

  it('an empty transcript fails every quoted item', () => {
    const [item] = verifyItemQuotes('', [{ keyItemId: 'H1', verdict: 'covered', evidence: 'Bed 12' }]);
    expect(item).toMatchObject({ verdict: 'missed', needsReview: true, quoteFailed: true });
  });
});

describe('cost on the largest hand-off', () => {
  it('checks 11 long fuzzy quotes against a 4,000-character hand-off (time reported)', () => {
    const words = ['pressure', 'falling', 'telemetry', 'potassium', 'pending', 'hospitalist', 'recheck', 'within', 'hour', 'low'];
    let transcript = '';
    for (let i = 0; transcript.length < 3990; i += 1) transcript += `${words[(i * 7 + (i % 3)) % words.length]} `;
    transcript = transcript.slice(0, 4000);
    const all = transcript.trim().split(' ');
    const items = Array.from({ length: 11 }, (_, k) => {
      const slice = all.slice(k * 20, k * 20 + 25);
      slice[3] = `${slice[3]!.slice(0, 2)}x${slice[3]!.slice(3)}`; // one typo in a letter, so step 1 fails
      return { keyItemId: `H${k + 1}`, verdict: 'covered' as const, evidence: slice.join(' ') };
    });
    const started = performance.now();
    const results = verifyItemQuotes(transcript, items);
    const ms = performance.now() - started;
    console.log(`B1 timing: 11 fuzzy quotes of about ${items[0]!.evidence.length} characters, 4,000-character hand-off: ${ms.toFixed(0)} ms`);
    expect(results.every((r) => r.check?.verified && r.check.method === 'fuzzy')).toBe(true);
    expect(ms).toBeLessThan(10_000);
  });
});
