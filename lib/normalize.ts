/**
 * Text normalization for matching (ticket A4; REQ-FUNC-022, REQ-FUNC-051).
 * Contract: docs/04_SDD_and_Architecture.md §7.1. One function serves live
 * cues, scoring and quote checks, so this file stays pure: no imports and no
 * Node APIs.
 *
 * The result is for matching only. It is not display text ("no one" becomes
 * "no 1"), and its character offsets are NOT offsets into the original text:
 * lengths change at contractions, punctuation, number words and variants.
 * A caller that needs a position in the original (B3 quote positions, B5
 * highlighting) must map the match back to the original text itself.
 * Choices the SDD does not settle are recorded in docs/CHANGELOG.md
 * (the A4 entries of 2026-11-14 and 2026-11-15; the latest one is current).
 *
 * Number phrases. A cardinal is 0-19, a tens word with an optional 1-9
 * ("eighty four"), or 1-9 "hundred" with an optional "and" and 1-99. Reading
 * is greedy from the left and stops at the first word that does not extend the
 * number, so "ninety eighty eight" is "90 88" and "one twenty two" is "1 22".
 * A decimal is a whole number (a cardinal in words, or an integer already in
 * digits) + "point" + either a run of digit words zero to nine ("three point
 * one five" is "3.15") or one single typed digit ("3 point 1" is "3.1").
 * Anything else after "point" leaves "point" in place ("3 point 15" stays).
 *
 * Punctuation. A hyphen joins ("eighty-four"). Every other mark ends a number
 * phrase or a variant, with no exception: "twenty, one" is "20 1", "three
 * point one, five" is "3.1 5", "three, point one" is "3 point 1", and
 * "k, plus" is "k plus".
 *
 * NORMALIZE ORIGINAL TEXT, ONCE. The function is not idempotent, by decision
 * (Sim, Nov 15): the mark that kept two words apart is gone from the output,
 * so a second pass can join what the first pass kept apart ("3, point 1" is
 * "3 point 1"; normalizing that again gives "3.1"; likewise "k plus" then
 * "k"). This happens only where removed punctuation sat inside what would
 * otherwise be a decimal or a variant. The tests find no other case and no
 * change on a third pass, on every listed case and on generated phrases;
 * that is evidence, not proof. Callers must pass the text as the learner or
 * the model wrote it, never a result of this function.
 *
 * The NormalizedText return type makes normalize(normalize(x)) a type error.
 * It is a guard against the direct mistake only. The brand is lost, and the
 * compiler stays silent, when a result goes through a parameter or variable
 * typed string, a template literal, or a string method (slice, split and
 * join, replace, trim), or when the caller writes normalize<string>(x).
 * Keep results typed NormalizedText, and keep the original text beside them.
 */

declare const normalizedBrand: unique symbol;
/** Output of normalize. Compare it and search it; never pass it back to normalize. */
export type NormalizedText = string & { readonly [normalizedBrand]: true };

/** Negatives that the general "n't" rule would damage, and "cannot" (SDD §7.1). */
const IRREGULAR_NEGATIVES: Readonly<Record<string, string>> = {
  "can't": 'can not',
  "ca'nt": 'can not',
  cannot: 'can not',
  "won't": 'will not',
  "wo'nt": 'will not',
  "shan't": 'shall not',
  shant: 'shall not',
  "ain't": 'is not',
  aint: 'is not',
};
const IRREGULAR_NEGATIVE = /\b(?:can't|ca'nt|cannot|won't|wo'nt|shan't|shant|ain't|aint)\b/gi;
/** Internal token for removed punctuation. Never in the output; a control character in the input is itself replaced. */
const BREAK = '\u0001';
/** Characters by code point, so no invisible character sits in this file. */
const chars = (...codePoints: number[]): string => String.fromCodePoint(...codePoints);
const range = (from: number, to: number): string => `${chars(from)}-${chars(to)}`;

/** Hyphen-minus, hyphen, non-breaking hyphen. */
const HYPHENS = chars(0x2d, 0x2010, 0x2011);
/** Soft hyphen, zero-width non-joiner and joiner, word joiner, byte-order mark. */
const INVISIBLE = new RegExp(`[${chars(0xad, 0x200c, 0x200d, 0x2060, 0xfeff)}]`, 'g');
const ZERO_WIDTH_SPACE = new RegExp(chars(0x200b), 'g');
/** Superscript 1-3, the fractions block, superscripts and subscripts, number forms. */
const RAISED_OR_FRACTION = new RegExp(
  `[${chars(0xb2, 0xb3, 0xb9)}${range(0xbc, 0xbe)}${range(0x2070, 0x209f)}${range(0x2150, 0x215f)}]`,
  'g',
);
/** Curly and reversed quotes, prime and reversed prime, modifier prime and apostrophes, acute accent, backtick. */
const APOSTROPHE_LIKE = new RegExp(
  `[${chars(0x2018, 0x2019, 0x201b, 0x2032, 0x2035, 0x2b9, 0x2bb, 0x2bc, 0x2bd, 0xb4, 0x60)}]`,
  'g',
);

/**
 * Allowlist of negatives typed without the apostrophe. Whole words only, and
 * only these 18: the 16 below (dont, doesnt, didnt, isnt, arent, wasnt,
 * werent, hasnt, havent, hadnt, wouldnt, couldnt, shouldnt, mightnt, mustnt,
 * neednt) and shant, aint from the table above. None of the 18 has a second
 * meaning. Any other word ending in "nt" is left alone (patient, student,
 * want, went, urgent).
 *
 * "cant" and "wont" are NOT on the list (Sim, Nov 15). Both are ordinary
 * words (jargon or a slope; a habit), so the plain forms are kept as typed
 * and gain no "not". "can't" and "won't" with an apostrophe still expand.
 * Expanding the plain forms needs a separately approved rule that reads the
 * context; do not add them here without one. Until then a caller that looks
 * for negation must know that "he wont eat" carries no "not" token.
 */
const NEGATIVE_WITHOUT_APOSTROPHE =
  /\b(do|does|did|is|are|was|were|has|have|had|would|could|should|might|must|need)nt\b/gi;

const UNITS: Readonly<Record<string, number>> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Readonly<Record<string, number>> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** Listed variants from SDD §7.1, as whole-token sequences. Add none without a CHANGELOG entry. */
const SINGLE_TOKEN_VARIANTS: Readonly<Record<string, string>> = { milliequivalents: 'meq' };

const has = (table: Readonly<Record<string, unknown>>, key: string | undefined): key is string =>
  key !== undefined && Object.hasOwn(table, key);
const isAsciiDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= '0' && ch <= '9';

type Read = { value: number; next: number };

/** A number from 1 to 99 written in words, starting at `i`. */
function readUnderHundred(tokens: readonly string[], i: number, allowZero: boolean): Read | null {
  const t = tokens[i];
  if (has(TENS, t)) {
    const unit = tokens[i + 1];
    if (has(UNITS, unit) && UNITS[unit]! >= 1 && UNITS[unit]! <= 9) {
      return { value: TENS[t]! + UNITS[unit]!, next: i + 2 };
    }
    return { value: TENS[t]!, next: i + 1 };
  }
  if (has(UNITS, t) && (allowZero || UNITS[t]! > 0)) return { value: UNITS[t]!, next: i + 1 };
  return null;
}

/** A cardinal from 0 to 999 written in words, starting at `i`. */
function readCardinal(tokens: readonly string[], i: number): Read | null {
  const first = readUnderHundred(tokens, i, true);
  if (!first) return null;
  const isHundreds = first.value >= 1 && first.value <= 9 && first.next === i + 1 && tokens[first.next] === 'hundred';
  if (!isHundreds) return first;
  const base = first.value * 100;
  let rest = first.next + 1;
  if (tokens[rest] === 'and') rest += 1;
  const tail = readUnderHundred(tokens, rest, false);
  // "one hundred and" with no number after it keeps its "and".
  return tail ? { value: base + tail.value, next: tail.next } : { value: base, next: first.next + 1 };
}

/** Digits after "point": one single-digit token, or a run of digit words (zero to nine). */
function readFraction(tokens: readonly string[], i: number): { digits: string; next: number } | null {
  const first = tokens[i];
  if (first !== undefined && /^[0-9]$/.test(first)) return { digits: first, next: i + 1 };
  let digits = '';
  let n = i;
  for (let t = tokens[n]; has(UNITS, t) && UNITS[t]! <= 9; t = tokens[n]) {
    digits += String(UNITS[t]!);
    n += 1;
  }
  return digits ? { digits, next: n } : null;
}

function convertNumberWords(tokens: readonly string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i]!;
    const cardinal = readCardinal(tokens, i);
    let whole: string | null = null;
    let next = i + 1;
    if (cardinal) {
      whole = String(cardinal.value);
      next = cardinal.next;
    } else if (/^[0-9]+$/.test(token)) {
      whole = token;
    }
    if (whole === null) {
      out.push(token);
      i += 1;
      continue;
    }
    // A BREAK token is never "point" and never a digit, so a mark anywhere in
    // "<whole> point <fraction>" stops the decimal.
    const fraction = tokens[next] === 'point' ? readFraction(tokens, next + 1) : null;
    out.push(fraction ? `${whole}.${fraction.digits}` : whole);
    i = fraction ? fraction.next : next;
  }
  return out;
}

function mapVariants(tokens: readonly string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (token === 'k' && tokens[i + 1] === 'plus') {
      out.push('k');
      i += 1;
      while (tokens[i] === 'plus') i += 1; // every "plus" in the run, so a second pass changes nothing
      continue;
    }
    out.push(has(SINGLE_TOKEN_VARIANTS, token) ? SINGLE_TOKEN_VARIANTS[token]! : token);
    i += 1;
  }
  return out;
}

/** The named negatives and the apostrophe-free allowlist. The general "n't" rule is separate. */
function expandPlainNegatives(s: string): string {
  return s
    .replace(IRREGULAR_NEGATIVE, (m) => IRREGULAR_NEGATIVES[m.toLowerCase()]!)
    .replace(NEGATIVE_WITHOUT_APOSTROPHE, '$1 not');
}

/**
 * Normalize text as it was written. Passing a NormalizedText is a type error:
 * see "NORMALIZE ORIGINAL TEXT, ONCE" at the top of this file.
 */
export function normalize<T extends string>(text: T & (T extends NormalizedText ? never : unknown)): NormalizedText {
  // 0. Unicode. Invisible format characters go (a soft hyphen must not split a
  //    word). Superscripts, subscripts and one-character fractions get a space
  //    in front, so NFKC cannot fuse them into the number beside them ("10²"
  //    is "10 2", never "102"). Apostrophe look-alikes become "'".
  let s = text
    .replace(INVISIBLE, '')
    .replace(ZERO_WIDTH_SPACE, ' ')
    .replace(RAISED_OR_FRACTION, ' $&')
    // Before NFKC, which would turn the acute accent into a combining mark.
    .replace(APOSTROPHE_LIKE, "'")
    .normalize('NFKC');

  // 1. Contractions first, so every negative keeps its "not" (Readiness U03).
  s = expandPlainNegatives(s).replace(/n't\b/gi, ' not');

  // 2. Lowercase.
  s = s.toLowerCase();

  // 3. Punctuation. An apostrophe between two letters is deleted ("patient's"
  //    is "patients"); anywhere else it is a mark like any other, so "5'10" is
  //    "5 10", not "510". A leading ".5" becomes "0.5"; a "." stays only
  //    between two digits. A hyphen becomes a space ("eighty-four").
  //    Every other mark becomes a space too, but first leaves a BREAK token so
  //    that steps 5 and 6 never join words across it: "three point one, five
  //    minutes ago" is "3.1 5 minutes ago", not "3.15".
  //    Deleting a misplaced apostrophe can leave a negative from the lists
  //    ("do'nt" is now "dont"), so those are expanded again here; otherwise
  //    only a second pass would give "do not".
  s = expandPlainNegatives(s.replace(/(\p{L})'(?=\p{L})/gu, '$1'))
    .replace(/(^|[^\p{L}\p{N}.])\.(?=[0-9])/gu, (_match, before: string) => `${before}0.`)
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, (ch, offset: number, whole: string) => {
      if (ch === '.' && isAsciiDigit(whole[offset - 1]) && isAsciiDigit(whole[offset + 1])) return '.';
      return HYPHENS.includes(ch) ? ' ' : ` ${BREAK} `;
    });

  // 4. Collapse spaces.
  s = s.replace(/\s+/g, ' ').trim();

  // 5. Number words, then 6. listed variants, both stopped by BREAK tokens;
  //    only then do the BREAK tokens go.
  return mapVariants(convertNumberWords(s.split(' ')))
    .filter((token) => token !== BREAK && token !== '')
    .join(' ') as NormalizedText;
}
