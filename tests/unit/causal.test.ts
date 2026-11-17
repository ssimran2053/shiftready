import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Certainty } from '@/lib/confidence';
import {
  AMBIGUOUS_NEGATIONS,
  CORRECTION_PHRASES,
  CUT_WINDOW_CHUNKS,
  CausalInputError,
  MAX_CUT_CANDIDATES,
  MAX_OTHER_OCCURRENCES,
  MAX_WIDENINGS,
  RETRACTION_PHRASES,
  createSpanMapper,
  flagAcuityInversion,
  resolveHandoffItems,
  splitSentences,
  summarizeCoverage,
  type CausalKeyItem,
  type CausalModelItem,
  type ResolvedHandoff,
  type ResolvedItem,
} from '@/lib/scoring/causal';
import { checkQuote, prepareTranscript, verifyItemQuotes, type ModelVerdict } from '@/lib/scoring/quotes';

// Ticket B3: REQ-FUNC-028, 029, 030, 131. Contract: SDD §7.4, §6.3, 05a §2
// and §4, KNOWN_ISSUES C13, C16, C28, C29, Sim's decisions of Nov 16.

const root = path.resolve(import.meta.dirname, '../..');
const source = readFileSync(path.join(root, 'lib/scoring/causal.ts'), 'utf8');
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

type ScenarioKeyItem = {
  code: string;
  critical: boolean;
  urgency: 'intro' | 'routine' | 'urgent';
  ncjmm: string;
  parent: string | null;
  keywords: string[];
};
type SeedAttempts = {
  variants: Record<string, { transcript: string; items: Record<string, { verdict: string; quote: string | null }> }>;
};
const scenario = JSON.parse(readFileSync(path.join(root, 'content/scenarios/bed12.scenario.json'), 'utf8')) as {
  key: { items: ScenarioKeyItem[] };
};
const seed = JSON.parse(
  readFileSync(path.join(root, 'content/scenarios/bed12.seed-attempts.json'), 'utf8'),
) as SeedAttempts;

/** The Bed 12 key, with the item code as its id. */
const BED12: CausalKeyItem[] = scenario.key.items.map((item) => ({
  id: item.code,
  parentId: item.parent,
  urgencyClass: item.urgency,
  ncjmmStep: item.ncjmm,
  critical: item.critical,
  keywords: item.keywords,
}));

/** REQ: categories are mutually exclusive and sum to the total. Checked on every fixture in this file. */
function checkCoverage(out: ResolvedHandoff): ResolvedHandoff {
  const c = out.coverage;
  expect(c.covered + c.partial + c.missed + c.blocked + c.underReview).toBe(c.total);
  expect(c.total).toBe(out.items.length);
  expect(c.underReview).toBe(out.items.filter((item) => item.needsReview).length);
  for (const item of out.items) {
    expect(item.needsReview).toBe(item.tier === 'priority_review');
    expect(item.confidence).toBeGreaterThanOrEqual(0);
    expect(item.confidence).toBeLessThanOrEqual(1);
  }
  return out;
}

function key(id: string, over: Partial<CausalKeyItem> = {}): CausalKeyItem {
  return { id, parentId: null, urgencyClass: 'urgent', ncjmmStep: 'recognize_cues', critical: true, keywords: ['potassium'], ...over };
}

/** One key item through B1, B3 and B2. */
function one(
  transcript: string,
  evidence: string,
  keywords: readonly string[] = ['potassium'],
  verdict: ModelVerdict = 'covered',
  certainty: Certainty = 'high',
): ResolvedItem {
  const out = checkCoverage(
    resolveHandoffItems({
      transcript,
      keyItems: [key('K', { keywords })],
      modelItems: [{ keyItemId: 'K', verdict, evidence, certainty }],
    }),
  );
  return out.items[0]!;
}

type Said = Record<string, { verdict: ModelVerdict; evidence?: string; certainty?: Certainty }>;

function run(transcript: string, keyItems: readonly CausalKeyItem[], said: Said): ResolvedHandoff {
  const modelItems: CausalModelItem[] = keyItems.map((k) => {
    const s = said[k.id] ?? { verdict: 'missed' as const };
    return { keyItemId: k.id, verdict: s.verdict, evidence: s.evidence ?? '', certainty: s.certainty ?? 'high' };
  });
  return checkCoverage(resolveHandoffItems({ transcript, keyItems, modelItems }));
}

const byId = (out: ResolvedHandoff, id: string): ResolvedItem => out.items.find((item) => item.keyItemId === id)!;

function seededSaid(name: string): { transcript: string; said: Said } {
  const variant = seed.variants[name]!;
  const said: Said = {};
  for (const [codeName, item] of Object.entries(variant.items)) {
    said[codeName] =
      item.verdict === 'covered' || item.verdict === 'partial'
        ? { verdict: item.verdict, evidence: item.quote ?? '' }
        : { verdict: 'missed' }; // the model never returns blocked: code sets it
  }
  return { transcript: variant.transcript, said };
}

function expectHeld(item: ResolvedItem, ...reasons: string[]): void {
  expect(item.context).toBe('held');
  for (const reason of reasons) expect(item.contextReasons).toContain(reason);
  expect(item.tier).toBe('priority_review');
  expect(item.needsReview).toBe(true);
  expect(item.tierReasons).toContain('context_hold');
  expect(item.ownHolds).toContain('context_hold');
  // A hold never changes the verdict and never erases evidence.
  expect(item.verdict).toBe(item.modelVerdict);
  expect(item.evidence).not.toBeNull();
}

function expectPassed(item: ResolvedItem): void {
  expect(item.contextReasons).toEqual([]);
  expect(item.context).toBe('passed');
  expect(item.ownHolds).toEqual([]);
}

describe('source: pure, one normalize call, no copied threshold', () => {
  it('imports nothing but B1, B2 and normalize', () => {
    const imports = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(['@/lib/confidence', '@/lib/normalize', '@/lib/scoring/quotes']);
  });

  it('reads no clock, environment, randomness or network', () => {
    expect(code).not.toMatch(/\bDate\b|process\.|Math\.random|fetch\(|require\(|performance\./);
  });

  it('calls normalize in one place, on a substring of the submitted text (C15)', () => {
    expect(code.match(/\bnormalize\(/g)).toHaveLength(1);
    expect(code).toMatch(/function tokensOfOriginal\(original: string\)[^}]*normalize\(original\)/);
  });

  it('hard-codes no locked threshold', () => {
    // No decimal literal at all: every threshold is read by B1 and B2 from the locked constants.
    expect(code).not.toMatch(/\d*\.\d+/);
  });

  it('never spreads or copies a confidence result (C29)', () => {
    expect(code).not.toMatch(/\.\.\.(own|source|parent\.source)\b/);
    expect(code).not.toMatch(/JSON\.|structuredClone|Object\.assign/);
  });

  it('the word lists are exactly the approved ones', () => {
    expect([...AMBIGUOUS_NEGATIONS].sort()).toEqual(['cant', 'wont']);
    expect(CORRECTION_PHRASES).toEqual([['actually'], ['sorry'], ['i', 'mean']]);
    expect(RETRACTION_PHRASES).toEqual([
      ['wrong', 'patient'],
      ['wrong', 'chart'],
      ['scratch', 'that'],
      ['disregard'],
      ['that', 'was', 'wrong'],
    ]);
    expect(CUT_WINDOW_CHUNKS).toBe(3);
    expect(MAX_WIDENINGS).toBe(4);
    expect(MAX_CUT_CANDIDATES).toBe(400);
    expect(MAX_OTHER_OCCURRENCES).toBe(8);
  });
});

describe('span mapping: UTF-16 offsets of B1\'s selected token range (C13)', () => {
  function map(text: string, tokenStart: number, tokenEnd: number) {
    const tokens = prepareTranscript(text).tokens;
    const mapping = createSpanMapper(text, tokens).mapSpan(tokenStart, tokenEnd);
    return { tokens, mapping, slice: mapping.status === 'mapped' ? text.slice(mapping.charStart, mapping.charEnd) : null };
  }

  it('start inclusive, end exclusive, tightest span', () => {
    const { mapping, slice } = map('  His potassium is 3.1, today.', 1, 4);
    expect(mapping).toEqual({ status: 'mapped', charStart: 6, charEnd: 22 });
    expect(slice).toBe('potassium is 3.1');
  });

  it('the first token and the last token', () => {
    expect(map('...Potassium is low!!', 0, 1).slice).toBe('Potassium');
    expect(map('...Potassium is low!!', 2, 3).slice).toBe('low');
    expect(map('...Potassium is low!!', 0, 3).slice).toBe('Potassium is low');
  });

  it('a repeated phrase maps to the occurrence at the given token position, never to another', () => {
    const text = 'BP is low. BP is low. BP is low.';
    expect(map(text, 0, 3).mapping).toEqual({ status: 'mapped', charStart: 0, charEnd: 9 });
    expect(map(text, 3, 6).mapping).toEqual({ status: 'mapped', charStart: 11, charEnd: 20 });
    expect(map(text, 6, 9).mapping).toEqual({ status: 'mapped', charStart: 22, charEnd: 31 });
  });

  it('a repeated phrase that differs only in removed punctuation', () => {
    const text = 'K+ is 3.1; k is 3.1';
    expect(map(text, 0, 3).slice).toBe('K+ is 3.1');
    expect(map(text, 3, 6).slice).toBe('k is 3.1');
  });

  it('emoji before and inside the span: offsets count UTF-16 units and never split a pair', () => {
    const smile = String.fromCodePoint(0x1f642);
    const text = `${smile} potassium ${smile} is 3.1 ${smile}${smile} pending`;
    const tokens = prepareTranscript(text).tokens;
    expect(tokens).toEqual(['potassium', 'is', '3.1', 'pending']);
    const { mapping, slice } = map(text, 0, 3);
    expect(mapping).toEqual({ status: 'mapped', charStart: 3, charEnd: 22 });
    expect(slice).toBe(`potassium ${smile} is 3.1`);
    const pending = map(text, 3, 4);
    expect(pending.slice).toBe('pending');
    expect(pending.mapping).toEqual({ status: 'mapped', charStart: 28, charEnd: 35 });
  });

  it('number expansions: the span is the words that became the tokens', () => {
    expect(map('pressure is eighty-four over fifty now', 2, 5).slice).toBe('eighty-four over fifty');
    expect(map('potassium three point one today', 1, 2).slice).toBe('three point one');
    expect(map('potassium three point one today', 0, 2).slice).toBe('potassium three point one');
    expect(map('BP 84/50 now', 1, 2).slice).toBe('84');
    expect(map('BP 84/50 now', 2, 3).slice).toBe('50');
    expect(map('his K plus is low', 1, 2).slice).toBe('K plus');
    expect(map('one hundred and eighteen over seventy', 0, 1).slice).toBe('one hundred and eighteen');
  });

  it('a mark inside a would-be decimal keeps its tokens apart; the span maps as written', () => {
    const { tokens, slice } = map('dose 3, point 1 mg', 1, 4);
    expect(tokens).toEqual(['dose', '3', 'point', '1', 'mg']);
    expect(slice).toBe('3, point 1');
    expect(map('dose 3, point 1 mg', 2, 4).slice).toBe('point 1');
  });

  it('unavailable when the edge falls inside a word: "cannot" is "can not"', () => {
    const { tokens, mapping } = map('He cannot walk alone today', 2, 5);
    expect(tokens).toEqual(['he', 'can', 'not', 'walk', 'alone', 'today']);
    expect(mapping).toEqual({ status: 'unavailable' });
    expect(map('He cannot walk alone today', 1, 3).slice).toBe('cannot');
  });

  it('a number phrase longer than the first window is found by widening', () => {
    const text = 'x one hundred and twenty three point one five y';
    expect(prepareTranscript(text).tokens).toEqual(['x', '123.15', 'y']);
    expect(map(text, 1, 2).slice).toBe('one hundred and twenty three point one five');
    expect(map(text, 2, 3).slice).toBe('y');
    expect(map('a k plus plus plus plus plus plus b', 1, 2).slice).toBe('k plus plus plus plus plus plus');
  });

  it('a long run of punctuation between two words: the span is still the tightest', () => {
    const text = `stable${' .'.repeat(10)} end`;
    expect(map(text, 0, 1).mapping).toEqual({ status: 'mapped', charStart: 0, charEnd: 6 });
    expect(map(text, 1, 2).slice).toBe('end');
  });

  it('a run of punctuation beyond the work bound is unavailable, not guessed', () => {
    const text = `stable${' .'.repeat(MAX_CUT_CANDIDATES)} end`;
    expect(map(text, 1, 2).mapping).toEqual({ status: 'unavailable' });
    expect(map(text, 0, 1).mapping).toEqual({ status: 'unavailable' });
  });

  it('generated texts: every mapped span is proven by its three parts, tight, and never ambiguous', () => {
    const words = [
      'he', 'is', 'not', 'stable', 'three', 'point', 'one', 'k', 'plus', 'cannot', "can't", 'wont', 'twenty', 'hundred',
      'and', '84/50', '3.1', 'potassium', 'no', 'eighty-four', 'Dr.', 'five', 'zero', 'K+', 'isnt', "patient's", '.5',
      `10${String.fromCodePoint(0xb2)}`, `e${String.fromCodePoint(0x301)}t${String.fromCodePoint(0xe9)}`,
      String.fromCodePoint(0x1f642), 'sorry', 'ninety', 'eight', 'milliequivalents', "5'10",
    ];
    const seps = [' ', ' ', ' ', ', ', '. ', '\n', '  ', ' - ', '; ', '... ', '-', '/'];
    let state = 20261116;
    const next = (n: number): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor((state / 4294967296) * n);
    };
    const wordChar = /[\p{L}\p{N}\p{M}]/u;
    const counts = { mapped: 0, unavailable: 0, ambiguous: 0 };
    const texts = new Set<string>();
    for (let n = 0; n < 600; n += 1) {
      let text = '';
      const length = 2 + next(12);
      for (let i = 0; i < length; i += 1) text += words[next(words.length)]! + seps[next(seps.length)]!;
      texts.add(text);
      const tokens = prepareTranscript(text).tokens;
      const mapper = createSpanMapper(text, tokens);
      for (let a = 0; a < tokens.length; a += 1) {
        for (let b = a + 1; b <= Math.min(tokens.length, a + 4); b += 1) {
          const mapping = mapper.mapSpan(a, b);
          counts[mapping.status] += 1;
          if (mapping.status !== 'mapped') continue;
          const { charStart, charEnd } = mapping;
          expect(prepareTranscript(text.slice(0, charStart)).tokens).toEqual(tokens.slice(0, a));
          expect(prepareTranscript(text.slice(charStart, charEnd)).tokens).toEqual(tokens.slice(a, b));
          expect(prepareTranscript(text.slice(charEnd)).tokens).toEqual(tokens.slice(b));
          // Tight: the span starts on a word character (or the "." of ".5") and ends on one.
          expect(wordChar.test(text[charStart]!) || text[charStart] === '.').toBe(true);
          expect(wordChar.test(text[charEnd - 1]!)).toBe(true);
        }
      }
    }
    expect(texts.size).toBeGreaterThan(550);
    expect(counts.mapped).toBeGreaterThan(8000);
    expect(counts.unavailable).toBeGreaterThan(1000);
    // No input found so far produces `ambiguous`; the branch is a guard.
    expect(counts.ambiguous).toBe(0);
  });

  it('unavailable when the tokens are not the tokens of this text, or the range is not valid', () => {
    const mapper = createSpanMapper('potassium is low', ['potassium', 'is', 'high']);
    expect(mapper.mapSpan(0, 1)).toEqual({ status: 'unavailable' });
    const good = createSpanMapper('potassium is low', ['potassium', 'is', 'low']);
    expect(good.mapSpan(1, 1)).toEqual({ status: 'unavailable' });
    expect(good.mapSpan(0, 4)).toEqual({ status: 'unavailable' });
    expect(good.mapSpan(-1, 2)).toEqual({ status: 'unavailable' });
    expect(good.mapSpan(0.5, 2)).toEqual({ status: 'unavailable' });
  });

  it('every token of each seeded hand-off maps, and the pieces are in order without overlap', () => {
    for (const variant of Object.values(seed.variants)) {
      const text = variant.transcript;
      const tokens = prepareTranscript(text).tokens;
      const mapper = createSpanMapper(text, tokens);
      let previousEnd = 0;
      for (let k = 0; k < tokens.length; k += 1) {
        const mapping = mapper.mapSpan(k, k + 1);
        if (mapping.status !== 'mapped') throw new Error(`token ${k} "${tokens[k]}" is ${mapping.status}`);
        expect(mapping.charStart).toBeGreaterThanOrEqual(previousEnd);
        expect(prepareTranscript(text.slice(mapping.charStart, mapping.charEnd)).tokens).toEqual([tokens[k]]);
        previousEnd = mapping.charEnd;
      }
    }
  });
});

describe('sentence boundaries, from the submitted text', () => {
  const split = (text: string): string[] => splitSentences(text).map((s) => text.slice(s.start, s.end));

  it('ends after . ! ? when whitespace or the end follows', () => {
    expect(split('Bed 12. He is stable! Is he? Yes')).toEqual(['Bed 12.', ' He is stable!', ' Is he?', ' Yes']);
  });

  it('a decimal point is not a boundary; a stop after a decimal is', () => {
    expect(split('Potassium is 3.1 today. BP 84/50.')).toEqual(['Potassium is 3.1 today.', ' BP 84/50.']);
    expect(split('Potassium is 3.1. Pending.')).toEqual(['Potassium is 3.1.', ' Pending.']);
  });

  it('KNOWN GAP: abbreviations are not recognized', () => {
    expect(split('Call Dr. Patel now.')).toEqual(['Call Dr.', ' Patel now.']);
    expect(split('Give meds, e.g. Lasix.')).toEqual(['Give meds, e.g.', ' Lasix.']);
  });

  it('every line break ends a sentence', () => {
    expect(split('S: bed 12\nB: on lasix\r\nA: low K')).toEqual(['S: bed 12\n', 'B: on lasix\r', '\n', 'A: low K']);
  });

  it('text without full stops is one sentence', () => {
    expect(split('bed 12 he denies pain potassium is 3.1')).toHaveLength(1);
  });

  it('runs of stops and a closing quote stay with the sentence', () => {
    expect(split('Wait?! He said "stop." Then left.')).toEqual(['Wait?!', ' He said "stop."', ' Then left.']);
  });

  it('two or more dots are a pause, not an end', () => {
    expect(split('He is not... stable. Next')).toEqual(['He is not... stable.', ' Next']);
    expect(split('Wait.. what')).toHaveLength(1);
    expect(split('Trailing dots...')).toHaveLength(1);
  });

  it('a stop with no space after it is not a boundary', () => {
    expect(split('see chart.pdf now')).toHaveLength(1);
  });

  it('the ranges cover the whole text in order, with no gap and no overlap', () => {
    const smile = String.fromCodePoint(0x1f642);
    for (const text of ['', ' ', 'a', 'a. b.\n\n c? ', `x ${smile}. y`, ...Object.values(seed.variants).map((v) => v.transcript)]) {
      const sentences = splitSentences(text);
      let at = 0;
      for (const s of sentences) {
        expect(s.start).toBe(at);
        expect(s.end).toBeGreaterThan(s.start);
        at = s.end;
      }
      expect(at).toBe(text.length);
    }
  });
});

describe('C28 regression, end to end through B1, B3 and B2', () => {
  const resting = 'stable and he is resting comfortably in bed with family at the bedside this evening';

  it('"is stable ..." against "is not stable ...": verified by B1, held by B3, never auto-approved', () => {
    const transcript = `His pressure is not ${resting}`;
    const quote = `is ${resting}`;
    const check = checkQuote(transcript, quote);
    expect(check.verified && check.method).toBe('fuzzy');
    expect(check.match).toEqual({ tokenStart: 4, tokenEnd: 19 });

    for (const certainty of ['high', 'medium', 'low'] as const) {
      const item = one(transcript, quote, ['stable'], 'covered', certainty);
      expectHeld(item, 'preceding_negation');
      expect(item.tier).not.toBe('auto_approved');
      expect(item.verdict).toBe('covered');
      expect(item.evidence).toBe(quote);
      expect(transcript.slice(item.evidenceCharStart!, item.evidenceCharEnd!)).toBe(resting);
    }
    // The number alone would have approved it (pinned in confidence.test.ts).
    expect(one(transcript, quote, ['stable']).confidence).toBeGreaterThanOrEqual(0.92);
  });

  it('it is not counted as covered', () => {
    const transcript = `His pressure is not ${resting}`;
    const out = run(transcript, [key('K', { keywords: ['stable'] })], { K: { verdict: 'covered', evidence: `is ${resting}` } });
    expect(out.coverage).toEqual({ covered: 0, partial: 0, missed: 0, blocked: 0, underReview: 1, total: 1, criticalGaps: 0 });
  });

  it('the marker hidden behind a repeated word', () => {
    const transcript = 'patient is not the patient stablx and resting';
    const item = one(transcript, 'patient is stable and resting', ['patient']);
    expectHeld(item, 'preceding_negation');
    expect(transcript.slice(item.evidenceCharStart!, item.evidenceCharEnd!)).toBe('patient stablx and resting');
  });

  it('without the marker the same item passes and is auto-approved', () => {
    const item = one(`His pressure is now ${resting}`, `is ${resting}`, ['stable']);
    expectPassed(item);
    expect(item.tier).toBe('auto_approved');
    expect(item.needsReview).toBe(false);
  });
});

describe('context check: preceding negation in the same sentence', () => {
  it('"not really stable" and "no longer stable": the marker is not next to the match', () => {
    expectHeld(one('He is not really stable and resting tonight.', 'stable and resting tonight', ['stable']), 'preceding_negation');
    expectHeld(one('He is no longer stable and resting tonight.', 'stable and resting tonight', ['stable']), 'preceding_negation');
  });

  it('EXPECTED FALSE HOLD: an unrelated negation earlier in the same sentence', () => {
    const item = one('He has no chest pain and his potassium is 3.1.', 'his potassium is 3.1');
    expectHeld(item, 'preceding_negation');
    expect(item.verdict).toBe('covered');
  });

  it('a negation in the previous sentence does not hold', () => {
    const item = one('He has no chest pain. His potassium is 3.1.', 'His potassium is 3.1');
    expectPassed(item);
    expect(item.tier).toBe('auto_approved');
  });

  it('a negation on the previous line does not hold', () => {
    expectPassed(one('no chest pain\nhis potassium is 3.1', 'his potassium is 3.1'));
  });

  it('a negation after the match does not hold', () => {
    expectPassed(one('His potassium is 3.1 and he has no chest pain.', 'His potassium is 3.1'));
  });

  it('each of the 15 markers holds; a contraction counts through its "not"', () => {
    const markers = ['not', 'no', 'never', 'none', 'neither', 'nor', 'without', 'denies', 'denied', 'deny', 'denying', 'negative', 'unsure', 'unknown', 'unable'];
    for (const marker of markers) {
      expectHeld(one(`It is ${marker} clear that potassium is low.`, 'potassium is low'), 'preceding_negation');
    }
    const contraction = one("I can't say potassium is low.", 'potassium is low');
    expectHeld(contraction, 'preceding_negation');
    expect(contraction.contextReasons).not.toContain('ambiguous_negation');
    expectHeld(one('It isnt clear that potassium is low.', 'potassium is low'), 'preceding_negation');
  });

  it('a marker before an ellipsis is still in the same sentence (review finding)', () => {
    const item = one('He is not... stable and resting comfortably in bed this evening', 'stable and resting comfortably in bed this evening', ['stable']);
    expectHeld(item, 'preceding_negation');
  });

  it('EXPECTED FALSE HOLD: a real sentence end typed as dots keeps the marker in scope', () => {
    expectHeld(one('No chest pain... Potassium is 3.1.', 'Potassium is 3.1'), 'preceding_negation');
    expectPassed(one('No chest pain. Potassium is 3.1.', 'Potassium is 3.1'));
  });

  it('KNOWN GAP: "!" or "?" or a line break in the middle of a sentence ends the scope', () => {
    const quote = 'stable and resting comfortably in bed this evening';
    expectPassed(one(`He is not! ${quote}`, quote, ['stable']));
    expectPassed(one(`Is he not? ${quote}`, quote, ['stable']));
    expectPassed(one(`His pressure is not\n${quote}`, quote, ['stable']));
    // On one line the same words are held.
    expectHeld(one(`His pressure is not ${quote}`, quote, ['stable']), 'preceding_negation');
  });

  it('a marker inside the match that the quote also has is B1\'s business, not a hold', () => {
    expectPassed(one('Potassium is not low today.', 'Potassium is not low'));
  });

  it('text without full stops: everything after a marker is held', () => {
    const text = 'bed 12 he denies pain his potassium is 3.1 and bmp is pending';
    expectHeld(one(text, 'his potassium is 3.1'), 'preceding_negation');
    expectPassed(one(text, 'bed 12', ['bed 12']));
  });
});

describe('context check: corrections and retractions', () => {
  it('each correction word later in the same sentence holds', () => {
    for (const word of ['actually', 'sorry', 'I mean']) {
      const item = one(`His potassium is 3.1, ${word} 3.4.`, 'His potassium is 3.1');
      expectHeld(item, 'later_correction');
      expect(item.contextReasons).toEqual(['later_correction']);
    }
  });

  it('a correction word before the match, or in the next sentence, does not hold', () => {
    expectPassed(one('Sorry, his potassium is 3.1.', 'his potassium is 3.1'));
    expectPassed(one('His potassium is 3.1. Sorry for the delay.', 'His potassium is 3.1'));
    expectPassed(one('His potassium is 3.1. I mean to recheck it.', 'His potassium is 3.1'));
  });

  it('"mean" alone, or "i" and "mean" apart, is not the phrase', () => {
    expectPassed(one('His potassium is 3.1 and the mean pressure is 65.', 'His potassium is 3.1'));
  });

  it('each retraction phrase in the next sentence holds', () => {
    for (const phrase of ['Wrong patient', 'wrong chart', 'Scratch that', 'Disregard', 'That was wrong']) {
      const item = one(`His potassium is 3.1. ${phrase}. He is in bed 14.`, 'His potassium is 3.1');
      expectHeld(item, 'next_sentence_retraction');
      expect(item.contextReasons).toEqual(['next_sentence_retraction']);
    }
  });

  it('a retraction two sentences later does not hold', () => {
    expectPassed(one('His potassium is 3.1. BMP is pending. Scratch that.', 'His potassium is 3.1'));
  });

  it('a "sentence" with no word is skipped when looking for the next one', () => {
    expectHeld(one('His potassium is 3.1. ... Scratch that.', 'His potassium is 3.1'), 'next_sentence_retraction');
    expectHeld(one('His potassium is 3.1.\n\nscratch that', 'His potassium is 3.1'), 'next_sentence_retraction');
  });

  it('a retraction later in the same sentence holds (hand-off without full stops)', () => {
    const item = one('his potassium is 3.1 scratch that it is 3.4', 'his potassium is 3.1');
    expectHeld(item, 'later_retraction');
  });

  it('a retraction before the match does not hold', () => {
    expectPassed(one('Scratch that. His potassium is 3.1.', 'His potassium is 3.1'));
  });

  it('a quote that spans two sentences uses the first sentence before it and the last after it', () => {
    const quote = 'potassium is 3.1. BMP is pending';
    expectPassed(one('No pain. His potassium is 3.1. BMP is pending today. Done.', quote));
    expectHeld(one('He denies pain, potassium is 3.1. BMP is pending today.', quote), 'preceding_negation');
    expectHeld(one('His potassium is 3.1. BMP is pending, sorry, resulted.', quote), 'later_correction');
    expectHeld(one('His potassium is 3.1. BMP is pending. Scratch that.', quote), 'next_sentence_retraction');
  });
});

describe('context check: plain "cant" and "wont" (C16), held for a person to read', () => {
  it('missing-apostrophe use before the match', () => {
    const item = one('He wont be stable tonight.', 'be stable tonight', ['stable']);
    expectHeld(item, 'ambiguous_negation');
    expect(item.contextReasons).toEqual(['ambiguous_negation']);
    expectHeld(one('We cant say potassium is low.', 'potassium is low'), 'ambiguous_negation');
  });

  it('inside the matched span', () => {
    const item = one('He wont be stable tonight.', 'He wont be stable tonight', ['stable']);
    expectHeld(item, 'ambiguous_negation');
    expect(item.verdict).toBe('covered');
    expect(item.evidence).toBe('He wont be stable tonight');
  });

  it('EXPECTED FALSE HOLD: the ordinary word, "as is his wont"', () => {
    expectHeld(one('As is his wont he is resting and stable.', 'he is resting and stable', ['stable']), 'ambiguous_negation');
  });

  it('any capitalization', () => {
    expectHeld(one('He WONT be stable tonight.', 'be stable tonight', ['stable']), 'ambiguous_negation');
    expectHeld(one('Cant say potassium is low.', 'potassium is low'), 'ambiguous_negation');
  });

  it('longer words do not trigger', () => {
    expectPassed(one('He ate cantaloupe and wontons and potassium is low.', 'potassium is low'));
    expectPassed(one('The decant and wonted routine, then potassium is low.', 'potassium is low'));
  });

  it('after the match they do not trigger', () => {
    expectPassed(one('Potassium is low and he wont eat.', 'Potassium is low'));
  });

  it('"can\'t" and "won\'t" are ordinary negations, not ambiguous ones', () => {
    const item = one("He won't be stable tonight.", 'be stable tonight', ['stable']);
    expectHeld(item, 'preceding_negation');
    expect(item.contextReasons).toEqual(['preceding_negation']);
  });
});

describe('context check: a repeated exact quote', () => {
  it('B1 selects the earliest; a later occurrence that is held holds the item, and the span stays B1\'s', () => {
    const text = 'Potassium is 3.1. He denies that potassium is 3.1.';
    const item = one(text, 'potassium is 3.1');
    expectHeld(item, 'repeated_quote_conflict');
    expect(item.contextReasons).toEqual(['repeated_quote_conflict']);
    expect(item.evidenceCharStart).toBe(0);
    expect(item.evidenceCharEnd).toBe(16);
  });

  it('the earliest occurrence held on its own account', () => {
    const item = one('He denies pain, potassium is 3.1. Later potassium is 3.1.', 'potassium is 3.1');
    expectHeld(item, 'preceding_negation');
    expect(item.contextReasons).not.toContain('repeated_quote_conflict');
    expect(item.evidenceCharStart).toBe(16);
  });

  it('a retraction after one of the occurrences', () => {
    expectHeld(one('Potassium is 3.1. BMP pending. Potassium is 3.1. Scratch that.', 'potassium is 3.1'), 'repeated_quote_conflict');
  });

  it('every occurrence clean: passes', () => {
    const item = one('Potassium is 3.1. Again, potassium is 3.1.', 'potassium is 3.1');
    expectPassed(item);
    expect(item.evidenceCharStart).toBe(0);
  });

  it('another occurrence that cannot be mapped holds the item', () => {
    // The second "not walk" starts inside "cannot".
    const item = one('Do not walk him. He cannot walk alone.', 'not walk', ['walk']);
    expect(item.contextReasons).toContain('repeated_quote_conflict');
    expect(item.needsReview).toBe(true);
    expect(item.evidenceCharStart).toBe(3);
  });

  it('more other occurrences than the work bound: held, not searched', () => {
    const atBound = `${'Bed 12. '.repeat(MAX_OTHER_OCCURRENCES + 1)}`;
    expectPassed(one(atBound, 'Bed 12', ['bed 12']));
    const item = one(`${atBound}Bed 12.`, 'Bed 12', ['bed 12']);
    expectHeld(item, 'too_many_repeats');
  });

  it('KNOWN GAP: a fuzzy match exposes only B1\'s window, so a negated near-copy elsewhere is not seen', () => {
    const text = 'He is stable and resting comfortably in bed tonight. Later he is not stabel and resting comfortably in bed tonite.';
    const quote = 'is stable and resting comfortably in bed tonite';
    const check = checkQuote(text, quote);
    expect(check.verified && check.method).toBe('fuzzy');
    const item = one(text, quote, ['stable']);
    expectPassed(item);
    expect(item.evidenceCharStart).toBe(3);
  });
});

describe('KNOWN GAP: an abbreviation ends the sentence, so a marker before it is missed', () => {
  it('"Dr." cuts the scope', () => {
    const text = 'It is not true per Dr. Patel that potassium is low.';
    expectPassed(one(text, 'potassium is low'));
    // The same words without the abbreviation are held.
    expectHeld(one('It is not true per Doctor Patel that potassium is low.', 'potassium is low'), 'preceding_negation');
  });
});

describe('failing closed: a verified quote that cannot be mapped is held, with not_checked as the diagnostic', () => {
  const text = 'He cannot walk alone today';

  it('mapping unavailable: review forced, verdict and evidence kept, not credited', () => {
    const check = checkQuote(text, 'not walk alone today');
    expect(check.verified && check.method).toBe('exact');
    const out = run(text, [key('K', { keywords: ['walk'] })], { K: { verdict: 'covered', evidence: 'not walk alone today' } });
    const item = out.items[0]!;
    expect(item.context).toBe('not_checked');
    expect(item.contextReasons).toEqual(['mapping_unavailable']);
    expect(item.ownHolds).toEqual(['context_unresolved']);
    expect(item.tier).toBe('priority_review');
    expect(item.needsReview).toBe(true);
    expect(item.tierReasons).toContain('existing_hold');
    expect(item.verdict).toBe('covered');
    expect(item.evidence).toBe('not walk alone today');
    expect(item.evidenceCharStart).toBeNull();
    expect(out.coverage).toEqual({ covered: 0, partial: 0, missed: 0, blocked: 0, underReview: 1, total: 1, criticalGaps: 0 });
  });

  it('at every certainty, and for partial', () => {
    for (const certainty of ['high', 'medium', 'low'] as const) {
      for (const verdict of ['covered', 'partial'] as const) {
        const item = one(text, 'not walk alone today', ['walk'], verdict, certainty);
        expect(item.tier).toBe('priority_review');
        expect(item.verdict).toBe(verdict);
      }
    }
  });

  it('a trigger found inside the span is still reported when mapping fails', () => {
    const item = one('He cannot say he wont walk', 'not say he wont walk', ['walk']);
    expect(item.contextReasons).toEqual(['ambiguous_negation', 'mapping_unavailable']);
    expect(item.context).toBe('held');
    expect(item.ownHolds).toEqual(['context_hold', 'context_unresolved']);
    expect(item.needsReview).toBe(true);
  });

  it('an unmapped item takes no part in acuity inversion', () => {
    const keys = [key('R', { urgencyClass: 'routine', keywords: ['walk'] }), key('U', { keywords: ['potassium'] })];
    const out = run('He cannot walk alone. Potassium is low.', keys, {
      R: { verdict: 'covered', evidence: 'not walk alone' },
      U: { verdict: 'covered', evidence: 'Potassium is low' },
    });
    expect(byId(out, 'R').context).toBe('not_checked');
    expect(out.acuityInversionFlagged).toBe(false);
  });

  it('a missed item has nothing to check: not_checked, no forced review', () => {
    const item = one('Bed 12 is stable.', '', ['potassium'], 'missed');
    expect(item.context).toBe('not_checked');
    expect(item.contextReasons).toEqual([]);
    expect(item.ownHolds).toEqual([]);
    expect(item.tier).toBe('standard_sample');
    expect(item.needsReview).toBe(false);
  });
});

describe('work bounds: exhaustion is a review hold, never an accepted mapping or a passed context', () => {
  function mapOf(text: string, tokenStart: number, tokenEnd: number) {
    return createSpanMapper(text, prepareTranscript(text).tokens).mapSpan(tokenStart, tokenEnd);
  }
  function expectForcedReview(item: ResolvedItem, reason: string): void {
    expect(item.context).toBe('not_checked');
    expect(item.contextReasons).toEqual([reason]);
    expect(item.ownHolds).toEqual(['context_unresolved']);
    expect(item.evidenceCharStart).toBeNull();
    expect(item.evidenceCharEnd).toBeNull();
    expect(item.tier).toBe('priority_review');
    expect(item.needsReview).toBe(true);
    expect(item.verdict).toBe('covered');
    expect(item.evidence).not.toBeNull();
  }

  it('CUT_WINDOW_CHUNKS has no exhaustion of its own: a cut outside the first window is found by widening', () => {
    // The cut after the number is 8 words from the estimate, beyond the first 3.
    const text = 'x one hundred and twenty three point one five potassium is low';
    expect(prepareTranscript(text).tokens).toEqual(['x', '123.15', 'potassium', 'is', 'low']);
    const item = one(text, 'potassium is low');
    expectPassed(item);
    expect(text.slice(item.evidenceCharStart!, item.evidenceCharEnd!)).toBe('potassium is low');
  });

  it('MAX_WIDENINGS at the boundary: 15 words from the estimate is reached, 16 is not', () => {
    expect(CUT_WINDOW_CHUNKS * (1 + MAX_WIDENINGS)).toBe(15);
    const spoken = (digits: number): string => `x three point${' one'.repeat(digits)} y`;
    // Last value inside the reach.
    expect(prepareTranscript(spoken(14)).tokens).toHaveLength(3);
    const inside = mapOf(spoken(14), 2, 3);
    expect(inside.status).toBe('mapped');
    expect(inside.status === 'mapped' && spoken(14).slice(inside.charStart, inside.charEnd)).toBe('y');
    // First value beyond it: unavailable, for the token after the number and for the number itself.
    expect(mapOf(spoken(15), 2, 3)).toEqual({ status: 'unavailable' });
    expect(mapOf(spoken(15), 1, 2)).toEqual({ status: 'unavailable' });
    expect(mapOf(spoken(40), 2, 3)).toEqual({ status: 'unavailable' });
  });

  it('MAX_WIDENINGS through the pipeline: inside the reach passes, beyond it is held', () => {
    const handoff = (digits: number): string => `x three point${' one'.repeat(digits)} potassium is low`;
    expectPassed(one(handoff(14), 'potassium is low'));
    for (const digits of [15, 16, 40]) {
      for (const certainty of ['high', 'medium', 'low'] as const) {
        expectForcedReview(one(handoff(digits), 'potassium is low', ['potassium'], 'covered', certainty), 'mapping_unavailable');
      }
    }
  });

  it('MAX_CUT_CANDIDATES at the boundary: the last run that fits is mapped tightly, one more position is unavailable', () => {
    const dotted = (dots: number): string => `stable${' .'.repeat(dots)} end`;
    // 198 dots: 398 positions in the gap and the 2 ends of the text, 400 in all.
    const fits = mapOf(dotted(198), 1, 2);
    expect(fits.status).toBe('mapped');
    expect(fits.status === 'mapped' && dotted(198).slice(fits.charStart, fits.charEnd)).toBe('end');
    expect(mapOf(dotted(198), 0, 1)).toEqual({ status: 'mapped', charStart: 0, charEnd: 6 });
    expect(mapOf(dotted(199), 1, 2)).toEqual({ status: 'unavailable' });
    expect(mapOf(dotted(199), 0, 1)).toEqual({ status: 'unavailable' });
    expect(mapOf(dotted(MAX_CUT_CANDIDATES), 1, 2)).toEqual({ status: 'unavailable' });
  });

  it('MAX_CUT_CANDIDATES through the pipeline: a short run passes, an exhausted one is held', () => {
    const handoff = (dots: number): string => `stable${' .'.repeat(dots)} potassium is low`;
    expectPassed(one(handoff(50), 'potassium is low'));
    for (const dots of [250, 400, 1500]) {
      expectForcedReview(one(handoff(dots), 'potassium is low'), 'mapping_unavailable');
    }
  });

  it('MAX_OTHER_OCCURRENCES at the boundary: 8 others are each checked, 9 are held', () => {
    const repeated = (others: number): string => 'Bed 12. '.repeat(others + 1);
    const atBound = one(repeated(MAX_OTHER_OCCURRENCES), 'Bed 12', ['bed 12']);
    expectPassed(atBound);
    expect(atBound.tier).toBe('auto_approved');
    const over = one(repeated(MAX_OTHER_OCCURRENCES + 1), 'Bed 12', ['bed 12']);
    expectHeld(over, 'too_many_repeats');
    expect(over.contextReasons).toEqual(['too_many_repeats']);
    expect(over.evidenceCharStart).toBeNull();
    expect(over.evidenceCharEnd).toBeNull();
    expect(over.verdict).toBe('covered');
    expect(over.evidence).toBe('Bed 12');
    expect(atBound.evidenceCharStart).toBe(0);
    expect(over.tier).not.toBe('auto_approved');
    // At the bound the others really are checked: one held occurrence holds the item.
    const oneBad = `${repeated(MAX_OTHER_OCCURRENCES - 1)}Not bed 12.`;
    expectHeld(one(oneBad, 'Bed 12', ['bed 12']), 'repeated_quote_conflict');
  });

  it('an exhausted item takes no part in acuity inversion and is not credited', () => {
    const keys = [key('R', { urgencyClass: 'routine', keywords: ['fall'] }), key('U', { keywords: ['potassium'] })];
    const text = `He is a fall risk${' .'.repeat(400)} potassium is low`;
    const out = run(text, keys, {
      R: { verdict: 'covered', evidence: 'He is a fall risk' },
      U: { verdict: 'covered', evidence: 'potassium is low' },
    });
    expect(byId(out, 'U').context).toBe('not_checked');
    expect(byId(out, 'U').needsReview).toBe(true);
    expect(out.acuityInversionFlagged).toBe(false);
    expect(out.coverage.covered + out.coverage.partial).toBeLessThanOrEqual(1);
    expect(out.coverage.underReview).toBeGreaterThanOrEqual(1);
  });
});

describe('causal rules (SDD §7.4) on the Bed 12 key', () => {
  it('the key: H5 and H11 under H4, H7 and H10 under H2', () => {
    expect(BED12.filter((k) => k.parentId !== null).map((k) => `${k.id}<${k.parentId}`)).toEqual(['H5<H4', 'H7<H2', 'H10<H2', 'H11<H4']);
  });

  it('REQ-FUNC-028: H4 missed blocks H5 and H11, which take H4\'s confidence', () => {
    const { transcript, said } = seededSaid('h4_missed');
    const out = run(transcript, BED12, said);
    const h4 = byId(out, 'H4');
    expect(h4.verdict).toBe('missed');
    expect(h4.needsReview).toBe(false);
    for (const id of ['H5', 'H11']) {
      const child = byId(out, id);
      expect(child.verdict).toBe('blocked_by_unrecognized_cue');
      expect(child.confidence).toBe(h4.confidence);
      expect(child.confidenceFromKeyItemId).toBe('H4');
      expect(child.evidence).toBeNull();
      expect(child.evidenceCharStart).toBeNull();
      expect(child.analysisOmitted).toBe(false);
      expect(child.tier).toBe('standard_sample');
      expect(child.needsReview).toBe(false);
      expect(child.inheritedHold).toBe(false);
    }
    expect(out.coverage).toEqual({ covered: 8, partial: 0, missed: 1, blocked: 2, underReview: 0, total: 11, criticalGaps: 1 });
    expect(out.items.map((item) => item.keyItemId)).toEqual(BED12.map((k) => k.id));
  });

  it('a child the model called covered, with a verified quote, is still blocked', () => {
    const { transcript, said } = seededSaid('h4_missed');
    const out = run(transcript, BED12, {
      ...said,
      H11: { verdict: 'covered', evidence: 'Please recheck his blood pressure within the hour' },
    });
    const h11 = byId(out, 'H11');
    expect(h11.modelVerdict).toBe('covered');
    expect(h11.verdict).toBe('blocked_by_unrecognized_cue');
    expect(h11.evidence).toBeNull();
    expect(h11.context).toBe('passed');
    expect(h11.needsReview).toBe(false);
    expect(out.coverage.blocked).toBe(2);
  });

  it('H2 missed blocks H7 and H10', () => {
    const { transcript, said } = seededSaid('h4_covered');
    const text = transcript.replace('His blood pressure has been falling, from 118 over 70 down to 90 over 58. ', '').replace(/pressure/g, 'numbers');
    const out = run(text, BED12, { ...said, H2: { verdict: 'missed' }, H11: { verdict: 'missed' } });
    expect(byId(out, 'H2').verdict).toBe('missed');
    expect(byId(out, 'H7').verdict).toBe('blocked_by_unrecognized_cue');
    expect(byId(out, 'H10').verdict).toBe('blocked_by_unrecognized_cue');
    expect(byId(out, 'H7').confidenceFromKeyItemId).toBe('H2');
    expect(byId(out, 'H5').verdict).toBe('covered');
  });

  it('REQ-FUNC-131: an invented H4 quote holds H4 and cannot produce counted H5 or H11 failures', () => {
    const { transcript, said } = seededSaid('h4_missed');
    const out = run(transcript, BED12, {
      ...said,
      H4: { verdict: 'covered', evidence: 'His potassium is 3.1 and the repeat BMP is still pending' },
    });
    const h4 = byId(out, 'H4');
    expect(h4.modelVerdict).toBe('covered');
    expect(h4.verdict).toBe('missed');
    expect(h4.ownHolds).toEqual(['quote_failed']);
    expect(h4.tier).toBe('priority_review');
    for (const id of ['H5', 'H11']) {
      const child = byId(out, id);
      expect(child.verdict).toBe('blocked_by_unrecognized_cue');
      expect(child.inheritedHold).toBe(true);
      expect(child.needsReview).toBe(true);
      expect(child.tier).toBe('priority_review');
    }
    expect(out.coverage).toEqual({ covered: 8, partial: 0, missed: 0, blocked: 0, underReview: 3, total: 11, criticalGaps: 0 });
  });

  it('a parent the model called missed while its keywords are present is low confidence: children are held too', () => {
    const { transcript, said } = seededSaid('h4_covered');
    const out = run(transcript, BED12, { ...said, H4: { verdict: 'missed', certainty: 'medium' } });
    const h4 = byId(out, 'H4');
    expect(h4.tierReasons).toContain('low_confidence');
    expect(h4.needsReview).toBe(true);
    expect(byId(out, 'H5').verdict).toBe('blocked_by_unrecognized_cue');
    expect(byId(out, 'H5').needsReview).toBe(true);
    expect(byId(out, 'H11').needsReview).toBe(true);
    expect(out.coverage.criticalGaps).toBe(0);
    expect(out.coverage.underReview).toBe(3);
  });

  it('REQ-FUNC-029: H4 covered and H5 missed sets analysisOmitted on H5 only', () => {
    const { transcript, said } = seededSaid('h4_covered');
    const text = transcript.replace('With the low potassium on a loop diuretic he is at risk for a dysrhythmia. ', '');
    const out = run(text, BED12, { ...said, H5: { verdict: 'missed' }, H11: { verdict: 'missed' } });
    expect(byId(out, 'H4').verdict).toBe('covered');
    expect(byId(out, 'H5').verdict).toBe('missed');
    expect(byId(out, 'H5').analysisOmitted).toBe(true);
    // H11 is evaluate_outcomes, not analyze_cues.
    expect(byId(out, 'H11').verdict).toBe('missed');
    expect(out.items.filter((item) => item.analysisOmitted).map((item) => item.keyItemId)).toEqual(['H5']);
  });

  it('UNRESOLVED, not a reported omission: a child that is missed only because its quote failed', () => {
    const { transcript, said } = seededSaid('h4_covered');
    const text = transcript.replace('With the low potassium on a loop diuretic he is at risk for a dysrhythmia. ', '');
    const out = run(text, BED12, { ...said, H5: { verdict: 'covered', evidence: 'With the low potassium on a loop diuretic he is at risk for a dysrhythmia' } });
    const h5 = byId(out, 'H5');
    expect(byId(out, 'H4').verdict).toBe('covered');
    expect(h5.modelVerdict).toBe('covered');
    expect(h5.verdict).toBe('missed');
    expect(h5.analysisOmitted).toBe(false);
    // The review reasons are kept.
    expect(h5.ownHolds).toEqual(['quote_failed']);
    expect(h5.tierReasons).toContain('quote_failed');
    expect(h5.needsReview).toBe(true);
    expect(out.coverage.criticalGaps).toBe(0);
    expect(out.coverage.underReview).toBe(1);
  });

  it('UNRESOLVED: the parent is under review, so a model-missed child is not asserted as an omission', () => {
    const { transcript, said } = seededSaid('h4_covered');
    const text = transcript
      .replace('With the low potassium on a loop diuretic he is at risk for a dysrhythmia. ', '')
      .replace('His potassium is 3.1', 'I am not sure but his potassium is 3.1');
    const out = run(text, BED12, {
      ...said,
      H4: { verdict: 'covered', evidence: 'his potassium is 3.1 and the repeat BMP is still pending' },
      H5: { verdict: 'missed' },
    });
    expect(byId(out, 'H4').verdict).toBe('covered');
    expect(byId(out, 'H4').needsReview).toBe(true);
    const h5 = byId(out, 'H5');
    expect(h5.verdict).toBe('missed');
    expect(h5.modelVerdict).toBe('missed');
    expect(h5.analysisOmitted).toBe(false);
    expect(h5.inheritedHold).toBe(true);
    expect(h5.tierReasons).toContain('existing_hold');
    expect(h5.needsReview).toBe(true);
    // Without the marker in front of H4, the same miss is a model-reported omission with no review hold.
    const clean = run(text.replace('I am not sure but his', 'His'), BED12, {
      ...said,
      H4: { verdict: 'covered', evidence: 'His potassium is 3.1 and the repeat BMP is still pending' },
      H5: { verdict: 'missed' },
    });
    expect(byId(clean, 'H5').analysisOmitted).toBe(true);
    expect(byId(clean, 'H5').needsReview).toBe(false);
  });

  it('UNRESOLVED: the child itself is under review (model says missed while its keywords are present)', () => {
    const { transcript, said } = seededSaid('h4_covered');
    const out = run(transcript, BED12, { ...said, H5: { verdict: 'missed', certainty: 'medium' } });
    const h5 = byId(out, 'H5');
    expect(h5.verdict).toBe('missed');
    expect(h5.tierReasons).toContain('low_confidence');
    expect(h5.needsReview).toBe(true);
    expect(h5.analysisOmitted).toBe(false);
  });

  it('no item is ever both analysisOmitted and under review', () => {
    for (const name of Object.keys(seed.variants)) {
      const { transcript, said } = seededSaid(name);
      for (const certainty of ['high', 'medium', 'low'] as const) {
        const withMiss: Said = { ...said, H5: { verdict: 'missed', certainty } };
        for (const item of run(transcript, BED12, withMiss).items) {
          if (item.analysisOmitted) {
            expect(item.needsReview).toBe(false);
            expect(item.modelVerdict).toBe('missed');
          }
        }
      }
    }
  });

  it('analysisOmitted also under a partial parent, and never for a blocked child or a root item', () => {
    const partial = seededSaid('h4_partial');
    const text = partial.transcript.replace('With the low potassium on a loop diuretic he is at risk for a dysrhythmia. ', '');
    expect(byId(run(text, BED12, { ...partial.said, H5: { verdict: 'missed' } }), 'H5').analysisOmitted).toBe(true);
    const missed = seededSaid('h4_missed');
    expect(run(missed.transcript, BED12, missed.said).items.some((item) => item.analysisOmitted)).toBe(false);
    const root = run('nothing here', [key('A', { ncjmmStep: 'analyze_cues' })], {});
    expect(root.items[0]!.analysisOmitted).toBe(false);
  });

  it('a held parent (context hold) passes the hold to its children without blocking them', () => {
    const { transcript, said } = seededSaid('h4_covered');
    const text = transcript.replace('His potassium is 3.1', 'I am not sure but his potassium is 3.1');
    const out = run(text, BED12, { ...said, H4: { verdict: 'covered', evidence: 'his potassium is 3.1 and the repeat BMP is still pending' } });
    expectHeld(byId(out, 'H4'), 'preceding_negation');
    for (const id of ['H5', 'H11']) {
      const child = byId(out, id);
      expect(child.verdict).toBe('covered');
      expect(child.evidence).not.toBeNull();
      expect(child.inheritedHold).toBe(true);
      expect(child.ownHolds).toEqual([]);
      expect(child.context).toBe('passed');
      expect(child.tier).toBe('priority_review');
      expect(child.tierReasons).toContain('existing_hold');
    }
    expect(out.coverage.underReview).toBe(3);
    expect(out.coverage.covered).toBe(8);
  });
});

describe('a blocked child keeps its own holds beside the inherited ones', () => {
  const parent = key('P', { keywords: ['potassium'] });
  const child = (over: Partial<CausalKeyItem> = {}) => key('C', { parentId: 'P', keywords: ['rhythm'], critical: true, ...over });
  const text = 'He is resting. I am not sure the rhythm is regular. His rhythm wont settle.';

  it('a clean blocked child under a clean missed parent is not held', () => {
    const out = run(text, [parent, child()], { C: { verdict: 'missed' } });
    expect(byId(out, 'P').needsReview).toBe(false);
    const c = byId(out, 'C');
    expect(c.verdict).toBe('blocked_by_unrecognized_cue');
    expect(c.ownHolds).toEqual([]);
    expect(c.needsReview).toBe(false);
    expect(c.tierReasons).toContain('blocked_cap');
    expect(out.coverage).toEqual({ covered: 0, partial: 0, missed: 1, blocked: 1, underReview: 0, total: 2, criticalGaps: 1 });
  });

  it('its own failed quote', () => {
    const out = run(text, [parent, child()], { C: { verdict: 'covered', evidence: 'the rhythm shows frequent ectopy on the monitor' } });
    const c = byId(out, 'C');
    expect(c.verdict).toBe('blocked_by_unrecognized_cue');
    expect(c.ownHolds).toEqual(['quote_failed']);
    expect(c.inheritedHold).toBe(false);
    expect(c.needsReview).toBe(true);
    expect(c.tier).toBe('priority_review');
    expect(c.confidenceFromKeyItemId).toBe('P');
    expect(out.coverage).toEqual({ covered: 0, partial: 0, missed: 1, blocked: 0, underReview: 1, total: 2, criticalGaps: 1 });
  });

  it('its own context hold', () => {
    const out = run(text, [parent, child()], { C: { verdict: 'covered', evidence: 'the rhythm is regular' } });
    const c = byId(out, 'C');
    expect(c.verdict).toBe('blocked_by_unrecognized_cue');
    expect(c.context).toBe('held');
    expect(c.contextReasons).toEqual(['preceding_negation']);
    expect(c.ownHolds).toEqual(['context_hold']);
    expect(c.needsReview).toBe(true);
    expect(c.evidence).toBeNull();
  });

  it('its own ambiguous negation and its own unresolved mapping', () => {
    const ambiguous = byId(run(text, [parent, child()], { C: { verdict: 'covered', evidence: 'His rhythm wont settle' } }), 'C');
    expect(ambiguous.ownHolds).toEqual(['context_hold']);
    expect(ambiguous.needsReview).toBe(true);
    const unmapped = byId(
      run('He cannot keep a rhythm', [parent, child()], { C: { verdict: 'covered', evidence: 'not keep a rhythm' } }),
      'C',
    );
    expect(unmapped.verdict).toBe('blocked_by_unrecognized_cue');
    expect(unmapped.ownHolds).toEqual(['context_unresolved']);
    expect(unmapped.context).toBe('not_checked');
    expect(unmapped.needsReview).toBe(true);
  });

  it('its own missing keywords', () => {
    const out = run(text, [parent, child({ keywords: [] })], { C: { verdict: 'missed' } });
    const c = byId(out, 'C');
    expect(c.ownHolds).toEqual(['missing_keywords']);
    expect(c.needsReview).toBe(true);
    expect(c.verdict).toBe('blocked_by_unrecognized_cue');
  });

  it('own and inherited together', () => {
    const out = run(text, [parent, child()], {
      P: { verdict: 'covered', evidence: 'potassium is 3.1 and pending' },
      C: { verdict: 'covered', evidence: 'the rhythm is regular' },
    });
    expect(byId(out, 'P').ownHolds).toEqual(['quote_failed']);
    const c = byId(out, 'C');
    expect(c.inheritedHold).toBe(true);
    expect(c.ownHolds).toEqual(['context_hold']);
    expect(c.needsReview).toBe(true);
    expect(out.coverage.underReview).toBe(2);
  });
});

describe('parents are completed before children, at any depth and in any key order', () => {
  // C is listed first, its parent B second, the root A last.
  const chain = [
    key('C', { parentId: 'B', keywords: ['rhythm'] }),
    key('B', { parentId: 'A', keywords: ['diuretic'] }),
    key('A', { keywords: ['potassium'] }),
  ];
  const text = 'He is on a diuretic. The rhythm is regular.';

  it('a missed root blocks the whole chain, which takes the root\'s confidence', () => {
    const out = run(text, chain, {
      B: { verdict: 'covered', evidence: 'He is on a diuretic' },
      C: { verdict: 'covered', evidence: 'The rhythm is regular' },
    });
    expect(out.items.map((item) => item.keyItemId)).toEqual(['C', 'B', 'A']);
    expect(byId(out, 'A').verdict).toBe('missed');
    for (const id of ['B', 'C']) {
      expect(byId(out, id).verdict).toBe('blocked_by_unrecognized_cue');
      expect(byId(out, id).confidenceFromKeyItemId).toBe('A');
      expect(byId(out, id).confidence).toBe(byId(out, 'A').confidence);
    }
    expect(out.coverage).toEqual({ covered: 0, partial: 0, missed: 1, blocked: 2, underReview: 0, total: 3, criticalGaps: 1 });
  });

  it('a held root holds every descendant', () => {
    const held = 'There is no doubt his potassium is low. He is on a diuretic. The rhythm is regular.';
    const out = run(held, chain, {
      A: { verdict: 'covered', evidence: 'his potassium is low' },
      B: { verdict: 'covered', evidence: 'He is on a diuretic' },
      C: { verdict: 'covered', evidence: 'The rhythm is regular' },
    });
    expect(byId(out, 'A').context).toBe('held');
    expect(byId(out, 'B').inheritedHold).toBe(true);
    expect(byId(out, 'C').inheritedHold).toBe(true);
    expect(out.coverage.underReview).toBe(3);
  });

  it('a hold that starts in the middle goes down, not up', () => {
    const middle = 'His potassium is low. He is not on a diuretic. The rhythm is regular.';
    const out = run(middle, chain, {
      A: { verdict: 'covered', evidence: 'His potassium is low' },
      B: { verdict: 'covered', evidence: 'on a diuretic' },
      C: { verdict: 'covered', evidence: 'The rhythm is regular' },
    });
    expect(byId(out, 'A').needsReview).toBe(false);
    expect(byId(out, 'B').context).toBe('held');
    expect(byId(out, 'C').inheritedHold).toBe(true);
    expect(byId(out, 'C').needsReview).toBe(true);
    expect(out.coverage).toEqual({ covered: 1, partial: 0, missed: 0, blocked: 0, underReview: 2, total: 3, criticalGaps: 0 });
  });
});

describe('structure: exactly one result per key item, parents form a forest', () => {
  const keys = [key('A'), key('B', { parentId: 'A' })];
  const item = (keyItemId: string): CausalModelItem => ({ keyItemId, verdict: 'missed', evidence: '', certainty: 'high' });
  const call = (keyItems: CausalKeyItem[], modelItems: CausalModelItem[]) => () =>
    resolveHandoffItems({ transcript: 'x', keyItems, modelItems });

  it('rejects a missing, duplicate or unknown result', () => {
    expect(call(keys, [item('A')])).toThrow(CausalInputError);
    expect(call(keys, [item('A'), item('A')])).toThrow(CausalInputError);
    expect(call(keys, [item('A'), item('B'), item('B')])).toThrow(CausalInputError);
    expect(call(keys, [item('A'), item('Z')])).toThrow(CausalInputError);
    expect(call(keys, [item('B'), item('A')])).not.toThrow();
  });

  it('rejects a duplicate key, an unknown parent, a cycle and an unknown urgency class', () => {
    expect(call([key('A'), key('A')], [item('A')])).toThrow(CausalInputError);
    expect(call([key('A', { parentId: 'Q' })], [item('A')])).toThrow(CausalInputError);
    expect(call([key('A', { parentId: 'A' })], [item('A')])).toThrow(CausalInputError);
    expect(call([key('A', { parentId: 'B' }), key('B', { parentId: 'A' })], [item('A'), item('B')])).toThrow(CausalInputError);
    expect(call([key('A', { urgencyClass: 'soon' as never })], [item('A')])).toThrow(CausalInputError);
  });

  it('an unknown verdict or certainty is rejected by B2, not scored', () => {
    expect(call([key('A')], [{ ...item('A'), certainty: 'certain' as never }])).toThrow(/Inconsistent scoring input/);
    expect(call([key('A')], [{ keyItemId: 'A', verdict: 'blocked_by_unrecognized_cue' as never, evidence: 'x', certainty: 'high' }])).toThrow(
      /Inconsistent scoring input/,
    );
  });

  it('the result and its items are frozen', () => {
    const out = run('potassium is low', [key('A')], { A: { verdict: 'covered', evidence: 'potassium is low' } });
    expect(Object.isFrozen(out)).toBe(true);
    expect(Object.isFrozen(out.items)).toBe(true);
    expect(Object.isFrozen(out.items[0])).toBe(true);
    expect(Object.isFrozen(out.coverage)).toBe(true);
  });
});

describe('acuity inversion (REQ-FUNC-030)', () => {
  it('05a §5.2 worked example: verdicts, the analysis-omitted badge and the flag', () => {
    const text = "Bed 12 is here for heart failure. He's on IV Lasix. Potassium was 3.1 and a repeat BMP is pending. He's a fall risk. Pressure is 90 over 58.";
    const out = run(text, BED12, {
      H1: { verdict: 'covered', evidence: 'Bed 12 is here for heart failure' },
      H2: { verdict: 'partial', evidence: 'Pressure is 90 over 58' },
      H3: { verdict: 'partial', evidence: "He's on IV Lasix" },
      H4: { verdict: 'covered', evidence: 'Potassium was 3.1 and a repeat BMP is pending' },
      H8: { verdict: 'partial', evidence: "He's a fall risk" },
      H11: { verdict: 'partial', evidence: 'a repeat BMP is pending' },
    });
    expect(out.items.map((item) => item.verdict)).toEqual([
      'covered', 'partial', 'partial', 'covered', 'missed', 'missed',
      'missed', 'partial', 'missed', 'missed', 'partial',
    ]);
    // H2 is partial, so H7 and H10 are plain misses, not blocked (05a §5.2).
    expect(out.coverage).toEqual({ covered: 2, partial: 4, missed: 5, blocked: 0, underReview: 0, total: 11, criticalGaps: 4 });
    expect(byId(out, 'H5').analysisOmitted).toBe(true);
    expect(out.acuityInversionFlagged).toBe(true);
    expect(out.items.every((item) => item.context !== 'held')).toBe(true);
  });

  const R = key('R', { urgencyClass: 'routine', keywords: ['fall'], critical: false });
  const U = key('U', { urgencyClass: 'urgent', keywords: ['pressure'] });
  const I = key('I', { urgencyClass: 'intro', keywords: ['bed 12'], critical: false });
  const said: Said = {
    I: { verdict: 'covered', evidence: 'This is bed 12' },
    R: { verdict: 'covered', evidence: 'He is a fall risk' },
    U: { verdict: 'covered', evidence: 'His pressure is falling' },
  };

  it('routine before urgent flags; urgent before routine does not', () => {
    expect(run('This is bed 12. He is a fall risk. His pressure is falling.', [I, R, U], said).acuityInversionFlagged).toBe(true);
    expect(run('This is bed 12. His pressure is falling. He is a fall risk.', [I, R, U], said).acuityInversionFlagged).toBe(false);
  });

  it('positions come from the submitted text, not from the order of the key', () => {
    expect(run('This is bed 12. He is a fall risk. His pressure is falling.', [U, R, I], said).acuityInversionFlagged).toBe(true);
    expect(run('This is bed 12. His pressure is falling. He is a fall risk.', [R, U, I], said).acuityInversionFlagged).toBe(false);
  });

  it('an intro item never triggers it, wherever it is', () => {
    expect(run('This is bed 12. His pressure is falling.', [I, U], said).acuityInversionFlagged).toBe(false);
    expect(run('His pressure is falling. This is bed 12.', [I, U], said).acuityInversionFlagged).toBe(false);
    expect(run('This is bed 12. He is a fall risk.', [I, R], said).acuityInversionFlagged).toBe(false);
  });

  it('one routine item before any one urgent item is enough', () => {
    const U2 = key('U2', { keywords: ['potassium'] });
    const out = run('Potassium is low. He is a fall risk. His pressure is falling.', [R, U, U2], {
      ...said,
      U2: { verdict: 'covered', evidence: 'Potassium is low' },
    });
    expect(out.acuityInversionFlagged).toBe(true);
  });

  it('a missed, blocked, held or unmapped item takes no part', () => {
    // Missed urgent item.
    expect(run('He is a fall risk.', [R, U], { R: said.R! }).acuityInversionFlagged).toBe(false);
    // Routine item with a context hold.
    const held = run('He is not sure but he is a fall risk. His pressure is falling.', [R, U], {
      R: { verdict: 'covered', evidence: 'he is a fall risk' },
      U: said.U!,
    });
    expect(byId(held, 'R').context).toBe('held');
    expect(held.acuityInversionFlagged).toBe(false);
    // The same text without the marker flags.
    expect(run('He is a fall risk. His pressure is falling.', [R, U], said).acuityInversionFlagged).toBe(true);
    // Blocked urgent child.
    const parent = key('P', { keywords: ['potassium'] });
    const blocked = run('He is a fall risk. His pressure is falling.', [parent, R, { ...U, parentId: 'P' }], said);
    expect(byId(blocked, 'U').verdict).toBe('blocked_by_unrecognized_cue');
    expect(blocked.acuityInversionFlagged).toBe(false);
  });

  it('flagAcuityInversion on its own: equal starts are not "before"', () => {
    const keys = [{ id: 'R', urgencyClass: 'routine' as const }, { id: 'U', urgencyClass: 'urgent' as const }];
    const at = (r: number | null, u: number | null) =>
      flagAcuityInversion(
        [
          { keyItemId: 'R', verdict: 'covered', evidenceCharStart: r, context: 'passed' },
          { keyItemId: 'U', verdict: 'partial', evidenceCharStart: u, context: 'passed' },
        ],
        keys,
      );
    expect(at(0, 1)).toBe(true);
    expect(at(1, 1)).toBe(false);
    expect(at(2, 1)).toBe(false);
    expect(at(null, 1)).toBe(false);
    expect(at(0, null)).toBe(false);
  });

  it('RECORDED CONFLICT, not tuned: a hand-off in strict S-B-A-R order is flagged, because Background items are routine', () => {
    const sbar =
      'This is Bed 12, admitted with heart failure. His blood pressure has been falling. He is on IV furosemide 40 mg. He is a high fall risk, Morse score 65. His potassium is 3.1 and the repeat BMP is still pending.';
    const out = run(sbar, BED12, {
      H1: { verdict: 'covered', evidence: 'Bed 12, admitted with heart failure' },
      H2: { verdict: 'covered', evidence: 'His blood pressure has been falling' },
      H3: { verdict: 'covered', evidence: 'He is on IV furosemide 40 mg' },
      H8: { verdict: 'covered', evidence: 'He is a high fall risk, Morse score 65' },
      H4: { verdict: 'covered', evidence: 'His potassium is 3.1 and the repeat BMP is still pending' },
    });
    expect(out.acuityInversionFlagged).toBe(true);
  });
});

describe('coverage: mutually exclusive categories and explicit critical gaps', () => {
  it('summarizeCoverage: under review wins over every verdict', () => {
    const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id, critical: true }));
    const coverage = summarizeCoverage(
      [
        { keyItemId: 'a', verdict: 'covered', needsReview: false },
        { keyItemId: 'b', verdict: 'partial', needsReview: false },
        { keyItemId: 'c', verdict: 'missed', needsReview: false },
        { keyItemId: 'd', verdict: 'blocked_by_unrecognized_cue', needsReview: false },
        { keyItemId: 'e', verdict: 'covered', needsReview: true },
        { keyItemId: 'f', verdict: 'partial', needsReview: true },
        { keyItemId: 'g', verdict: 'missed', needsReview: true },
        { keyItemId: 'h', verdict: 'blocked_by_unrecognized_cue', needsReview: true },
      ],
      keys,
    );
    expect(coverage).toEqual({ covered: 1, partial: 1, missed: 1, blocked: 1, underReview: 4, total: 8, criticalGaps: 1 });
  });

  it('critical gaps: critical, missed and not under review; never blocked, never under review, never non-critical', () => {
    const items = [
      { keyItemId: 'crit', verdict: 'missed' as const, needsReview: false },
      { keyItemId: 'plain', verdict: 'missed' as const, needsReview: false },
      { keyItemId: 'held', verdict: 'missed' as const, needsReview: true },
      { keyItemId: 'blocked', verdict: 'blocked_by_unrecognized_cue' as const, needsReview: false },
      { keyItemId: 'partial', verdict: 'partial' as const, needsReview: false },
    ];
    const keys = [
      { id: 'crit', critical: true },
      { id: 'plain', critical: false },
      { id: 'held', critical: true },
      { id: 'blocked', critical: true },
      { id: 'partial', critical: true },
    ];
    expect(summarizeCoverage(items, keys).criticalGaps).toBe(1);
    expect(summarizeCoverage([], []).total).toBe(0);
  });
});

describe('seeded Bed 12 hand-offs through B1, B3 and B2 (measured, nothing tuned)', () => {
  it('quotes map to themselves, no context hold, no inversion (tiers are logged, not asserted)', () => {
    const lines: string[] = [];
    for (const name of Object.keys(seed.variants)) {
      const { transcript, said } = seededSaid(name);
      const out = run(transcript, BED12, said);
      const tiers: Record<string, number> = {};
      for (const item of out.items) {
        tiers[item.tier] = (tiers[item.tier] ?? 0) + 1;
        const seeded = seed.variants[name]!.items[item.keyItemId]!;
        expect(item.verdict).toBe(seeded.verdict);
        expect(item.contextReasons).toEqual([]);
        if (item.verdict === 'covered' || item.verdict === 'partial') {
          expect(item.context).toBe('passed');
          expect(transcript.slice(item.evidenceCharStart!, item.evidenceCharEnd!)).toBe(seeded.quote);
        }
      }
      expect(out.acuityInversionFlagged).toBe(false);
      expect(out.coverage.underReview).toBe(0);
      lines.push(`${name}: ${JSON.stringify(out.coverage)} tiers ${JSON.stringify(tiers)} inversion ${out.acuityInversionFlagged}`);
    }
    console.log(['B3 seeded results (certainty high):', ...lines].join('\n'));
  });
});

describe('timing: the full B1 to B3 pipeline on a 4,000-character hand-off', () => {
  it('repeated phrases and long quotes, exact and fuzzy (measured, loose bound)', () => {
    const base = seed.variants.h4_covered!.transcript;
    let transcript = '';
    while (transcript.length + base.length + 1 <= 4000) transcript += `${base} `;
    transcript = (transcript + 'He is resting comfortably in bed with family at the bedside. '.repeat(20)).slice(0, 4000);
    expect(transcript.length).toBe(4000);

    const { said } = seededSaid('h4_covered');
    // Long quotes of about 200 characters: exact for some items, fuzzy (typos) for others.
    const long = (from: string, typo: boolean): string => {
      const start = transcript.indexOf(from);
      const quote = transcript.slice(start, start + 200).replace(/\s\S*$/, '');
      let seen = 0;
      // Every 6th "e" becomes "a": a few wrong letters, no digit or marker touched.
      return typo ? quote.replace(/e/g, (m) => ((seen += 1) % 6 === 0 ? 'a' : m)) : quote;
    };
    const longSaid: Said = { ...said };
    ['H2', 'H4', 'H6', 'H8'].forEach((id, index) => {
      longSaid[id] = { verdict: 'covered', evidence: long(said[id]!.evidence!, index % 2 === 1) };
    });

    const b1Start = performance.now();
    const checked = verifyItemQuotes(
      transcript,
      BED12.map((k) => ({ keyItemId: k.id, verdict: longSaid[k.id]!.verdict, evidence: longSaid[k.id]!.evidence ?? '' })),
    );
    const b1Ms = performance.now() - b1Start;
    const methods = checked.map((item) => (item.check?.verified ? item.check.method : 'none'));
    expect(methods.filter((m) => m === 'fuzzy').length).toBeGreaterThanOrEqual(2);
    expect(methods).toContain('exact');

    const start = performance.now();
    const out = run(transcript, BED12, longSaid);
    const ms = performance.now() - start;
    // Every exact quote occurs several times; each occurrence was checked.
    expect(out.items.every((item) => item.context === 'passed')).toBe(true);
    expect(out.items.every((item) => item.evidenceCharStart !== null)).toBe(true);
    console.log(`B3 timing: B1 alone ${b1Ms.toFixed(0)} ms; B1+B3+B2 ${ms.toFixed(0)} ms; methods ${methods.join(',')}`);
    expect(ms).toBeLessThan(15000);
  });
});
