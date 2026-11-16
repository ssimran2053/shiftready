import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalize, type NormalizedText } from '@/lib/normalize';

// Ticket A4: REQ-FUNC-022, REQ-FUNC-051. Contract: SDD §7.1.

const content = (name: string) =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../content/scenarios', name), 'utf8'));

type Scenario = { secrets: { cueJson: Record<string, string[][]>; allowedNumbers: string[] } };
type SeedAttempts = {
  variants: Record<string, { transcript: string; items: Record<string, { quote: string | null }> }>;
};
const scenario = content('bed12.scenario.json') as Scenario;
const seedAttempts = content('bed12.seed-attempts.json') as SeedAttempts;

const CONTRACTIONS: [string, string][] = [
  ["The pressure isn't stable", 'the pressure is not stable'],
  ["I can't reach the hospitalist", 'i can not reach the hospitalist'],
  ['Cannot reach the hospitalist', 'can not reach the hospitalist'],
  ['CAN’T WAIT', 'can not wait'],
  ["He doesn't have chest pain", 'he does not have chest pain'],
  ['It wasn’t rechecked', 'it was not rechecked'],
  ['can not', 'can not'],
  // Irregular forms are named, so none loses its "not" or leaves a stump.
  ["He won't eat", 'he will not eat'],
  ['WON’T', 'will not'],
  ["I shan't", 'i shall not'],
  ["He ain't stable", 'he is not stable'],
  // Typed without the apostrophe.
  ['he doesnt have pain', 'he does not have pain'],
  ['I dont know', 'i do not know'],
  ['it isnt back', 'it is not back'],
  ['labs werent drawn', 'labs were not drawn'],
  ['Hasnt voided', 'has not voided'],
  ['he aint stable', 'he is not stable'],
  // Plain "cant" and "wont" are ordinary words too, so they are kept as typed (Sim, Nov 15)...
  ['I cant reach him', 'i cant reach him'],
  ['he wont take his meds', 'he wont take his meds'],
  ['CANT', 'cant'],
  ['Wont', 'wont'],
  ['as is his wont', 'as is his wont'],
  ['medical cant', 'medical cant'],
  // ...while the same words with an apostrophe, in any casing or look-alike, still expand.
  ["I can't reach him", 'i can not reach him'],
  ["he won't take his meds", 'he will not take his meds'],
  ['he WON´T, he CAN′T', 'he will not he can not'],
  ["he cant and he can't; he wont and he won't", 'he cant and he can not he wont and he will not'],
  // A misplaced apostrophe expands on the first pass, not only on a second one (second A4 review).
  ["he do'nt know", 'he do not know'],
  ["it is'nt back", 'it is not back'],
  ["I can'not stay", 'i can not stay'],
  ["he a'int stable", 'he is not stable'],
  ["I sha'nt", 'i shall not'],
  ["I ca'nt reach him", 'i can not reach him'],
  ["he WO'NT eat", 'he will not eat'],
  ["they have'nt eaten", 'they have not eaten'],
  // Not on the allowlist.
  ['a constant decant', 'a constant decant'],
  ['student', 'student'],
];

/** Fixed-seed generator (mulberry32, 32-bit integer math). Returns an integer in [0, n). */
const seeded = (seed: number) => {
  let a = seed >>> 0;
  return (n: number) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
};

/** A second pass, which production code must never make. The string parameter gets past the NormalizedText guard. */
const secondPass = (normalized: string) => normalize(normalized);
/** True when a first-pass result holds a decimal or variant that only removed punctuation had kept apart. */
const joinable = (once: string) => /(^| )[0-9]+ point [0-9]( |$)/.test(once) || /(^| )k plus( |$)/.test(once);

/** [original, first pass, second pass]: the accepted, limited non-idempotence. */
const SECOND_PASS_DIFFERS: [string, string, string][] = [
  ['3, point 1', '3 point 1', '3.1'],
  ['3 point, 1', '3 point 1', '3.1'],
  ['three, point one', '3 point 1', '3.1'],
  ['three point. One', '3 point 1', '3.1'],
  ['3 , point , 1', '3 point 1', '3.1'],
  ['three (point) one five', '3 point 1 5', '3.1 5'],
  ['hospital day 3. Point 1 on the list', 'hospital day 3 point 1 on the list', 'hospital day 3.1 on the list'],
  ['Potassium is three, point one.', 'potassium is 3 point 1', 'potassium is 3.1'],
  ['K, plus', 'k plus', 'k'],
  ['k. Plus he is tired', 'k plus he is tired', 'k he is tired'],
];

/** The whole apostrophe-free allowlist: these 18 words and no others. */
const ALLOWLIST: [string, string][] = [
  ['dont', 'do not'], ['doesnt', 'does not'], ['didnt', 'did not'], ['isnt', 'is not'], ['arent', 'are not'],
  ['wasnt', 'was not'], ['werent', 'were not'], ['hasnt', 'has not'], ['havent', 'have not'],
  ['hadnt', 'had not'], ['wouldnt', 'would not'], ['couldnt', 'could not'], ['shouldnt', 'should not'],
  ['mightnt', 'might not'], ['mustnt', 'must not'], ['neednt', 'need not'],
  ['shant', 'shall not'], ['aint', 'is not'],
];
/** Words ending in "nt", or holding an allowlist word inside them, that must not change. */
const NOT_ON_ALLOWLIST = [
  'patient', 'student', 'want', 'went', 'urgent', 'absent', 'count', 'present', 'intermittent', 'nt',
  'decant', 'recant', 'scant', 'cants', 'wonton', 'wonts', 'paint', 'saint', 'faint', 'taint', 'isnts',
  'dontcare', 'hadnts', 'oughtnt', 'darent', 'maynt', 'ant', 'pint', 'hint', 'font', 'front', 'canton',
  'cant', 'wont',
];

const NEGATIVES = [
  "isn't", "aren't", "wasn't", "weren't", "don't", "doesn't", "didn't", "hasn't", "haven't", "hadn't",
  "can't", 'cannot', "couldn't", "won't", "wouldn't", "shan't", "shouldn't", "mustn't", "needn't", "ain't",
];

const PUNCTUATION: [string, string][] = [
  ['BP 84/50', 'bp 84 50'],
  ['K+ 3.1.', 'k 3.1'],
  ['K⁺ is 3.1', 'k is 3.1'],
  ['SpO2 94%', 'spo2 94'],
  ['3.1 mEq/L', '3.1 meq l'],
  ['.5 mg', '0.5 mg'],
  ['(.5 mg)', '0.5 mg'],
  ['hospital day 3. His pressure', 'hospital day 3 his pressure'],
  ['a 72-year-old man', 'a 72 year old man'],
  ["the patient's chart", 'the patients chart'],
  ['last given at 18:00', 'last given at 18 00'],
  ['  Bed\t12,\n\nhigh   fall risk!  ', 'bed 12 high fall risk'],
  ['Potassium... 3.1?', 'potassium 3.1'],
  // From the A4 spec review: nothing may fuse two numbers or split a word.
  ["5'10", '5 10'],
  ['5′10', '5 10'],
  ["the patients' charts", 'the patients charts'],
  ["I'm sure", 'im sure'],
  ['10²', '10 2'],
  ['x²', 'x 2'],
  ['SpO₂ 94%', 'spo 2 94'],
  ['1½', '1 1 2'],
  ['p\u00ADatient', 'patient'],
  ['blood\u200Bpressure', 'blood pressure'],
  ['\uFEFFBed 12', 'bed 12'],
  ['３．１', '3.1'],
  ['José', 'josé'],
  ['.5.5', '0.5.5'],
  // Documented as not handled (KNOWN_ISSUES C14).
  ['3,1', '3 1'],
  ['1,000', '1 000'],
  ['twelve hundred', '12 hundred'],
];

const NUMBERS: [string, string][] = [
  ['zero', '0'],
  ['nine', '9'],
  ['ten', '10'],
  ['nineteen', '19'],
  ['twenty', '20'],
  ['ninety', '90'],
  ['eighty-four over fifty', '84 over 50'],
  ['eighty four over fifty', '84 over 50'],
  ['ninety eighty eight', '90 88'],
  ['one hundred', '100'],
  ['one hundred eight', '108'],
  ['one hundred and eight', '108'],
  ['one hundred twenty two', '122'],
  ['nine hundred ninety nine', '999'],
  ['one hundred and counting', '100 and counting'],
  ['three point one', '3.1'],
  ['Three Point One', '3.1'],
  ['thirty eight point seven', '38.7'],
  ['one hundred two point four', '102.4'],
  // Multi-digit decimals: a run of digit words.
  ['three point one five', '3.15'],
  ['seven point three five', '7.35'],
  ['three point zero five', '3.05'],
  ['zero point two five', '0.25'],
];

/** Where a number phrase stops. */
const BOUNDARIES: [string, string][] = [
  // Greedy from the left; a word that cannot extend the number starts a new one.
  ['ninety eighty eight', '90 88'],
  ['eighty four fifty', '84 50'],
  ['one twenty two', '1 22'],
  ['twenty twelve', '20 12'],
  ['nineteen ninety', '19 90'],
  ['five five', '5 5'],
  ['twenty zero', '20 0'],
  ['ninety over fifty eight', '90 over 58'],
  ['one hundred and twenty over eighty', '120 over 80'],
  // "hundred" needs 1-9 before it and takes 1-99 after it.
  ['twenty one hundred', '21 hundred'],
  ['ten hundred', '10 hundred'],
  ['zero hundred', '0 hundred'],
  ['one hundred hundred', '100 hundred'],
  ['two hundred one hundred', '201 hundred'],
  ['one hundred zero', '100 0'],
  ['one hundred and counting', '100 and counting'],
  // Words never join digits already typed.
  ['one 18', '1 18'],
  ['one hundred 8', '100 8'],
  ['20 one', '20 1'],
  // Mixed decimals: words or typed digits on either side of "point".
  ['3 point 1', '3.1'],
  ['three point 1', '3.1'],
  ['3 point one', '3.1'],
  ['3 point one five', '3.15'],
  ['12 point 5', '12.5'],
  ['one hundred two point 4', '102.4'],
  // The fraction is a run of digit words, or one single typed digit. Nothing else.
  ['three point fifteen', '3 point 15'],
  ['three point twenty', '3 point 20'],
  ['3 point 15', '3 point 15'],
  ['three point one 5', '3.1 5'],
  ['3 point 1 5', '3.1 5'],
  ['3 point 1 five', '3.1 5'],
  ['3.1 5', '3.1 5'],
  ['3.1 point 5', '3.1 point 5'],
  ['3 point 1 point 5', '3.1 point 5'],
  ['three point one hundred', '3.1 hundred'],
  ['three point one twenty', '3.1 20'],
  ['three point one point five', '3.1 point 5'],
  ['3.1 point five', '3.1 point 5'],
  ['point five', 'point 5'],
  // A hyphen joins; any other punctuation ends the phrase.
  ['eighty-four', '84'],
  ['one hundred and twenty-two', '122'],
  ['three. One', '3 1'],
  ['three point one, five minutes ago', '3.1 5 minutes ago'],
  ['twenty, one', '20 1'],
  ['one hundred, eight', '100 8'],
  ['twenty, 1', '20 1'],
  ['3 point 1, 5', '3.1 5'],
  ['3 point one, five', '3.1 5'],
  ['three point one; five', '3.1 5'],
  ['one hundred, and eight', '100 and 8'],
  ['one hundred and, eight', '100 and 8'],
  ['3.five', '3 5'],
  ['3. 5', '3 5'],
  ['3 .5', '3 0.5'],
  ['day 3.5th', 'day 3.5th'],
  // No exception beside "point": a mark there stops the decimal like anywhere else.
  ['three, point one', '3 point 1'],
  ['three point. One', '3 point 1'],
  ['3, point 1', '3 point 1'],
  ['3 point, 1', '3 point 1'],
  ['3 , point , 1', '3 point 1'],
  ['three (point) one five', '3 point 1 5'],
  ['hospital day 3. Point 1 on the list', 'hospital day 3 point 1 on the list'],
  ['eighty four/fifty', '84 50'],
  // A mark stops a variant too.
  ['K, plus', 'k plus'],
  ['k. Plus he is tired', 'k plus he is tired'],
  ['\u0001three\u0001one', '3 1'],
];

const NOT_NUMBERS: [string, string][] = [
  ['at this point', 'at this point'],
  ['point of care glucose', 'point of care glucose'],
  ['three point', '3 point'],
  ['someone phoned often', 'someone phoned often'],
  ['hundred', 'hundred'],
  ['one oh eight', '1 oh 8'],
  ['no one answered', 'no 1 answered'],
];

const VARIANTS: [string, string][] = [
  ['K plus is low', 'k is low'],
  ['k plus three point one', 'k 3.1'],
  ['20 milliequivalents', '20 meq'],
  ['Milliequivalents', 'meq'],
  ['kplus', 'kplus'],
  ['ask plus one', 'ask plus 1'],
  ['k plus plus', 'k'],
];

const ALL = [...CONTRACTIONS, ...PUNCTUATION, ...NUMBERS, ...BOUNDARIES, ...NOT_NUMBERS, ...VARIANTS];

// Expected canonical forms of the seeded Bed 12 texts, written out by hand.
const S = {
  open: 'this is bed 12 a 72 year old man admitted with acute decompensated heart failure hospital day 3',
  bp: 'his blood pressure has been falling from 118 over 70 down to 90 over 58',
  tele: 'telemetry shows sinus tachycardia with new pvcs',
  kLow: 'his potassium is low',
  kValue: 'his potassium is 3.1 and the repeat bmp is still pending',
  link: 'with the low potassium on a loop diuretic he is at risk for a dysrhythmia',
  concern: 'my main concern is that he is hemodynamically unstable',
  plan: 'if his pressure drops further or the pvcs increase call the on call hospitalist',
  med: 'he is on iv furosemide 40 mg every 12 hours last given at 18 00',
  fall: 'he is a high fall risk morse score 65',
  lang: 'his preferred language is spanish and an interpreter was requested',
  recheck: 'please recheck his blood pressure within the hour',
};
const CANONICAL_TEXT: Record<string, string> = {
  h4_missed: [S.open, S.bp, S.tele, S.concern, S.plan, S.med, S.fall, S.lang, S.recheck].join(' '),
  h4_partial: [
    S.open, S.bp, S.tele, S.kLow, S.link, S.concern, S.plan, S.med, S.fall, S.lang,
    `${S.recheck} and follow up on his labs`,
  ].join(' '),
  h4_covered: [
    S.open, S.bp, S.tele, S.kValue, S.link, S.concern, S.plan, S.med, S.fall, S.lang,
    `${S.recheck} and follow up on the repeat bmp`,
  ].join(' '),
};
const CANONICAL_QUOTE: Record<string, Record<string, string>> = {
  h4_missed: {
    H1: 'bed 12 a 72 year old man admitted with acute decompensated heart failure',
    H2: S.bp,
    H3: 'he is on iv furosemide 40 mg every 12 hours',
    H6: S.tele,
    H7: S.concern,
    H8: S.fall,
    H9: S.lang,
    H10: S.plan,
  },
};
CANONICAL_QUOTE.h4_partial = {
  ...CANONICAL_QUOTE.h4_missed,
  H4: S.kLow,
  H5: S.link,
  H11: `${S.recheck} and follow up on his labs`,
};
CANONICAL_QUOTE.h4_covered = {
  ...CANONICAL_QUOTE.h4_missed,
  H4: S.kValue,
  H5: S.link,
  H11: `${S.recheck} and follow up on the repeat bmp`,
};

describe('normalize (SDD §7.1)', () => {
  it('TS-12: "three point one" becomes 3.1 and the potassium cue groups are met', () => {
    const tokens = normalize('Potassium is three point one').split(' ');
    const [names, values] = scenario.secrets.cueJson.potassium!;
    expect(tokens.join(' ')).toBe('potassium is 3.1');
    expect(names!.some((p) => tokens.includes(p))).toBe(true);
    expect(values!.some((p) => tokens.includes(p))).toBe(true);
  });

  it.each(CONTRACTIONS)('contractions (U03): %j -> %j', (input, expected) =>
    expect(normalize(input)).toBe(expected));
  it.each(PUNCTUATION)('punctuation and decimals: %j -> %j', (input, expected) =>
    expect(normalize(input)).toBe(expected));
  it.each(NEGATIVES)('negation is preserved: %j keeps a separate "not"', (word) => {
    const lookalikes = [
      '’', '‘', '‛', '′', 'ʹ', 'ʻ', 'ʼ', '´', '`',
      String.fromCodePoint(0x2035), String.fromCodePoint(0x2bd), // reversed prime, modifier reversed comma
    ];
    for (const form of [word, word.toUpperCase(), ...lookalikes.map((mark) => word.replace("'", mark))]) {
      const tokens = normalize(`he ${form} respond`).split(' ');
      expect(tokens, form).toContain('not');
      expect(tokens.every((t) => /^[a-z]{2,}$/.test(t)), `${form} -> ${tokens.join(' ')}`).toBe(true);
      expect(tokens.at(-1)).toBe('respond');
    }
  });
  it.each(ALLOWLIST)('apostrophe-free allowlist: %j -> %j', (word, expected) => {
    for (const form of [word, word.toUpperCase(), `${word[0]!.toUpperCase()}${word.slice(1)}`]) {
      expect(normalize(form), form).toBe(expected);
      expect(normalize(`he ${form} respond.`), form).toBe(`he ${expected} respond`);
    }
  });
  it('the allowlist has exactly 18 distinct words, without "cant" and "wont"', () => {
    const words = new Set(ALLOWLIST.map(([word]) => word));
    expect(words.size).toBe(18);
    expect(words.has('cant') || words.has('wont')).toBe(false);
  });
  it('plain "cant" and "wont" gain no "not"; the apostrophized forms do', () => {
    for (const [plain, contraction, expanded] of [['cant', "can't", 'can not'], ['wont', "won't", 'will not']] as const) {
      for (const form of [plain, plain.toUpperCase(), `${plain[0]!.toUpperCase()}${plain.slice(1)}`]) {
        expect(normalize(`he ${form} respond`), form).toBe(`he ${plain} respond`);
      }
      expect(normalize(`he ${contraction} respond`)).toBe(`he ${expanded} respond`);
      expect(normalize(`he ${contraction.toUpperCase()} respond`)).toBe(`he ${expanded} respond`);
    }
  });
  it.each(NOT_ON_ALLOWLIST)('not on the allowlist, unchanged: %j', (word) => {
    expect(normalize(word)).toBe(word);
    expect(normalize(`the ${word} is here`)).toBe(`the ${word} is here`);
  });

  // Regression: mixed decimals, punctuation boundaries and the limited non-idempotence, checked together.
  describe('mixed decimals, punctuation boundaries and second passes together', () => {
    const wholes = ['three', '3'];
    const firsts = ['one', '1'];
    const marks = [',', '.', ';', ':', '!', ' - ', ' / ', ' ( '];
    /** First pass, asserting that a second pass would change nothing. */
    const twice = (input: string) => {
      const once = normalize(input);
      expect(secondPass(once), `second pass of ${JSON.stringify(input)}`).toBe(once);
      return once;
    };

    it.each(SECOND_PASS_DIFFERS)('accepted non-idempotence: %j -> %j, and only a second pass gives %j', (input, first, second) => {
      const once = normalize(input);
      expect(once).toBe(first);
      expect(joinable(once)).toBe(true);
      const again = secondPass(once);
      expect(again).toBe(second);
      expect(secondPass(again)).toBe(again);
    });

    it('a NormalizedText cannot be passed back in (checked by tsc)', () => {
      const once = normalize('3, point 1');
      // @ts-expect-error a result of normalize must not be normalized again
      const again = normalize(once);
      expect(once).toBe('3 point 1');
      expect(again).toBe('3.1');
    });

    // Compile-time checks: `pnpm tsc --noEmit` fails if any line below stops behaving as written.
    it('NormalizedText: what the type accepts, what it rejects, and where the guard is lost', () => {
      const plain: string = 'Potassium is 3, point 1';
      const literal = 'K+ 3.1' as const;

      // Accepted: a string variable, a literal, a template literal, a string expression.
      const fromString: NormalizedText = normalize(plain);
      const fromLiteral: NormalizedText = normalize(literal);
      const fromTemplate: NormalizedText = normalize(`he said ${plain}`);
      const fromExpression: NormalizedText = normalize(plain.trim() + '!');

      // Compatible with string: assignable to it, and usable wherever a string is.
      const asString: string = fromString;
      const tokens: string[] = fromString.split(' ');
      const found: boolean = fromString.includes(fromLiteral);
      const takesString = (s: string): number => s.length;
      expect(takesString(fromString)).toBe(asString.length);

      // Not forgeable by accident: a plain string is not a NormalizedText.
      // @ts-expect-error a string that did not come from normalize is not NormalizedText
      const forged: NormalizedText = plain;

      // Rejected: a result, directly or held in a typed variable or an object field.
      // @ts-expect-error a NormalizedText variable must not be normalized again
      normalize(fromString);
      const held: { text: NormalizedText } = { text: fromLiteral };
      // @ts-expect-error a NormalizedText field must not be normalized again
      normalize(held.text);
      // @ts-expect-error a nested call must not compile
      normalize(normalize(plain));

      // Documented gaps: the brand does not survive these, so tsc stays silent.
      const sliced: string = fromString.slice(0);
      const widened: string = fromString;
      const viaMethod = normalize(sliced);
      const viaWidening = normalize(widened);
      const viaTemplate = normalize(`${fromString}`);
      const viaTypeArgument = normalize<string>(fromString);

      expect(fromString).toBe('potassium is 3 point 1');
      expect(fromTemplate).toBe('he said potassium is 3 point 1');
      expect(fromExpression).toBe(fromString);
      expect(tokens).toEqual(['potassium', 'is', '3', 'point', '1']);
      expect(found).toBe(false);
      expect(forged).toBe(plain);
      // Each gap really does run a second pass, which is why callers must keep the type.
      for (const second of [viaMethod, viaWidening, viaTemplate, viaTypeArgument]) {
        expect(second).toBe('potassium is 3.1');
      }
    });

    it('every mix of words and typed digits gives 3.1, alone and inside a sentence', () => {
      for (const w of wholes) {
        for (const f of firsts) {
          expect(twice(`${w} point ${f}`)).toBe('3.1');
          expect(twice(`Potassium is ${w} point ${f}, rechecked.`)).toBe('potassium is 3.1 rechecked');
        }
      }
    });

    it('a mark after the decimal still ends it: the next number is never absorbed', () => {
      for (const w of wholes) {
        for (const f of firsts) {
          for (const mark of marks.filter((m) => m.trim() !== '-')) {
            for (const after of ['five', '5']) {
              const input = `${w} point ${f}${mark} ${after} minutes ago`;
              expect(twice(input), input).toBe('3.1 5 minutes ago');
            }
          }
        }
      }
    });

    it('a mark between cardinal words still ends the cardinal', () => {
      for (const mark of marks.filter((m) => m.trim() !== '-')) {
        expect(twice(`twenty${mark} one point 5`), mark).toBe('20 1.5');
        expect(twice(`one hundred${mark} eight`), mark).toBe('100 8');
        expect(twice(`ninety${mark} 3 point one`), mark).toBe('90 3.1');
      }
    });

    it('a mark directly beside "point" stops the decimal, for every mix of words and digits', () => {
      for (const w of wholes) {
        for (const f of firsts) {
          for (const mark of marks.filter((m) => m.trim() !== '-')) {
            for (const input of [`${w}${mark} point ${f}`, `${w} point${mark} ${f}`, `${w}${mark} point${mark} ${f}`]) {
              const once = normalize(input);
              expect(once, input).toBe('3 point 1');
              expect(secondPass(once), input).toBe('3.1');
            }
          }
        }
      }
    });

    it('a hyphen is the only mark that joins', () => {
      expect(twice('eighty-four')).toBe('84');
      expect(twice('three-point-one')).toBe('3.1');
      expect(twice('3 - point - 1')).toBe('3.1');
    });

    it('on 5,000 generated phrases a second pass changes a result only where it is joinable, and then only once', () => {
      const parts = [
        'three', '3', 'twenty', '12', 'point', 'point', 'one', '1', 'five', '15', ',', '.', 'and', 'k', 'plus', '-',
      ];
      const next = seeded(7);
      let differing = 0;
      for (let i = 0; i < 5000; i += 1) {
        const input = Array.from({ length: 2 + next(7) }, () => parts[next(parts.length)]!).join(' ');
        const once = normalize(input);
        const again = secondPass(once);
        if (again !== once) differing += 1;
        expect(again !== once, JSON.stringify(input)).toBe(joinable(once));
        expect(secondPass(again), JSON.stringify(input)).toBe(again);
        // The same text with its punctuation removed is what the second pass saw.
        if (!/[,.]/.test(input)) expect(again, JSON.stringify(input)).toBe(once);
      }
      expect(differing).toBeGreaterThan(50);
    });
  });

  it.each(NUMBERS)('number words: %j -> %j', (input, expected) => expect(normalize(input)).toBe(expected));
  it.each(BOUNDARIES)('number-phrase boundary: %j -> %j', (input, expected) =>
    expect(normalize(input)).toBe(expected));
  it.each(NOT_NUMBERS)('left alone or out of scope: %j -> %j', (input, expected) =>
    expect(normalize(input)).toBe(expected));
  it.each(VARIANTS)('listed variants: %j -> %j', (input, expected) => expect(normalize(input)).toBe(expected));

  it.each(['', '   ', '\n\t', '...', "'"])('%j -> empty string', (input) => expect(normalize(input)).toBe(''));

  it('a second pass changes no case above except the joinable ones', () => {
    const differing: string[] = [];
    for (const [input] of ALL) {
      const once = normalize(input);
      const again = secondPass(once);
      expect(again !== once, input).toBe(joinable(once));
      expect(secondPass(again), input).toBe(again);
      if (again !== once) differing.push(input);
    }
    // Every listed case that differs is one of the documented ones.
    const documented = new Set(SECOND_PASS_DIFFERS.map(([input]) => input));
    expect(differing.filter((input) => !documented.has(input))).toEqual([]);
  });

  it('on 5,000 generated phrases (fixed seed) a second pass differs only where joinable, and a third never', () => {
    const vocab = [
      'zero', 'one', 'five', 'nine', 'twelve', 'twenty', 'eighty', 'hundred', 'and', 'point', 'oh', 'over',
      'k', 'K', 'plus', 'milliequivalents', 'potassium', "isn't", "CAN'T", 'cannot', "won't", 'dont', 'wont',
      '3', '1', '5', '15', '3.1', '.5', '84/50', ',', '.', ';', '-', '+', '%', '’', "'", ' ', '\n', '⁺',
      'three', 'point', 'cant', 'shant', 'aint',
      'do', 'is', 'can', 'ca', 'wo', 'sha', 'a', 'not', 'nt', 'n', 't', 'int', "'nt", "n't", "'", "'", 'thr', 'ee',
      '²', '₂', '½', '⁄', '′', '‛', 'ʻ', '\u00AD', '\u200B', '\u0001', '３', '．',
    ];
    const next = seeded(2026);
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i += 1) {
      const parts = Array.from({ length: 1 + next(8) }, () => vocab[next(vocab.length)]!);
      const input = parts.join(next(4) === 0 ? '' : ' ');
      const once = normalize(input);
      const again = secondPass(once);
      expect(again !== once, JSON.stringify(input)).toBe(joinable(once));
      expect(secondPass(again), JSON.stringify(input)).toBe(again);
      expect(once, JSON.stringify(input)).toMatch(/^[a-z0-9. ]*$/);
      expect(once).toBe(once.trim());
      expect(once).not.toContain('  ');
      seen.add(once);
    }
    // The generator really varies: thousands of different results, not a handful.
    expect(seen.size).toBeGreaterThan(2000);
  });
});

describe('normalize against the Bed 12 content', () => {
  it('leaves every cue phrase and allowed number unchanged, apart from the listed "k plus" variant', () => {
    const phrases = Object.values(scenario.secrets.cueJson).flat(2);
    expect(phrases.length).toBeGreaterThan(0);
    for (const phrase of phrases) {
      expect(normalize(phrase), phrase).toBe(phrase === 'k plus' ? 'k' : phrase);
    }
    for (const n of scenario.secrets.allowedNumbers) expect(normalize(n), n).toBe(n);
  });

  it('gives the expected canonical form of each cue phrase and allowed number', () => {
    const canonical = (groups: string[][]) => groups.map((g) => g.map(normalize));
    expect(canonical(scenario.secrets.cueJson.potassium!)).toEqual([
      ['potassium', 'k', 'k', 'serum potassium'],
      ['3.1'],
    ]);
    expect(canonical(scenario.secrets.cueJson.bp!)).toEqual([
      ['blood pressure', 'bp', 'systolic', 'pressure'],
      ['90', '88', '84', 'dropping', 'down', 'low', 'hypotensive'],
    ]);
    expect(scenario.secrets.allowedNumbers.map(normalize)).toEqual(
      ['12', '4', '3.1', '90', '58', '88', '54', '84', '50', '108', '122'],
    );
  });

  it.each(Object.keys(CANONICAL_TEXT))('%s: seeded text and quotes equal their expected canonical forms', (name) => {
    const variant = seedAttempts.variants[name]!;
    const text = normalize(variant.transcript);
    expect(text).toBe(CANONICAL_TEXT[name]);
    expect(joinable(text)).toBe(false);
    expect(secondPass(text)).toBe(text);

    const quotes = Object.fromEntries(
      Object.entries(variant.items).flatMap(([item, { quote }]) => (quote === null ? [] : [[item, normalize(quote)]])),
    );
    expect(quotes).toEqual(CANONICAL_QUOTE[name]);
    for (const [item, quote] of Object.entries(quotes)) expect(text.includes(quote), item).toBe(true);
  });

  it('covers every seeded variant', () =>
    expect(Object.keys(seedAttempts.variants).sort()).toEqual(Object.keys(CANONICAL_TEXT).sort()));
});
