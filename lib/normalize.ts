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
 * (2026-11-14, A4).
 *
 * Number phrases. A cardinal is 0-19, a tens word with an optional 1-9
 * ("eighty four"), or 1-9 "hundred" with an optional "and" and 1-99. Reading
 * is greedy from the left and stops at the first word that does not extend the
 * number, so "ninety eighty eight" is "90 88" and "one twenty two" is "1 22".
 * A decimal is a cardinal in words + "point" + a run of digit words zero to
 * nine ("three point one five" is "3.15"). Anything else after "point" leaves
 * "point" in place. A hyphen joins ("eighty-four"); any other punctuation ends
 * the phrase. Only words are converted: digits already typed are never joined
 * or rewritten ("3 point 1" stays), which is what keeps normalize idempotent.
 */

/** Negatives that the general "n't" rule would damage, and "cannot" (SDD §7.1). */
const IRREGULAR_NEGATIVES: Readonly<Record<string, string>> = {
  "can't": 'can not',
  cannot: 'can not',
  cant: 'can not',
  "won't": 'will not',
  "shan't": 'shall not',
  "ain't": 'is not',
};
const IRREGULAR_NEGATIVE = /\b(?:can't|cannot|cant|won't|shan't|ain't)\b/gi;
/** Internal token for removed punctuation. Never in the output; a control character in the input is itself replaced. */
const BREAK = '\u0001';
const HYPHENS = '-‐‑';

/** Typed without the apostrophe. "wont" is left alone: it is also a word. */
const NEGATIVE_WITHOUT_APOSTROPHE =
  /\b(do|does|did|is|are|was|were|has|have|had|would|could|should|must|need)nt\b/gi;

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

/** Digits after "point": a run of digit words (zero to nine). */
function readFraction(tokens: readonly string[], i: number): { digits: string; next: number } | null {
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
    // Only words are read. A token that is already digits passes through
    // untouched, so a second pass over the output finds nothing to change.
    const cardinal = readCardinal(tokens, i);
    if (!cardinal) {
      out.push(token);
      i += 1;
      continue;
    }
    const fraction = tokens[cardinal.next] === 'point' ? readFraction(tokens, cardinal.next + 1) : null;
    out.push(fraction ? `${cardinal.value}.${fraction.digits}` : String(cardinal.value));
    i = fraction ? fraction.next : cardinal.next;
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

export function normalize(text: string): string {
  let s = text.normalize('NFKC').replace(/[‘’ʼ´`]/g, "'");

  // 1. Contractions first, so every negative keeps its "not" (Readiness U03).
  s = s
    .replace(IRREGULAR_NEGATIVE, (m) => IRREGULAR_NEGATIVES[m.toLowerCase()]!)
    .replace(/n't\b/gi, ' not')
    .replace(NEGATIVE_WITHOUT_APOSTROPHE, '$1 not');

  // 2. Lowercase.
  s = s.toLowerCase();

  // 3. Punctuation. Apostrophes go; a leading ".5" becomes "0.5"; a "." stays
  //    only between two digits. A hyphen becomes a space ("eighty-four").
  //    Every other mark becomes a space too, but first leaves a BREAK token so
  //    that step 5 never joins number words across it: "three point one, five
  //    minutes ago" is "3.1 5 minutes ago", not "3.15".
  s = s
    .replace(/'/g, '')
    .replace(/(^|[^\p{L}\p{N}.])\.(?=[0-9])/gu, '$10.')
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, (ch, offset: number, whole: string) => {
      if (ch === '.' && isAsciiDigit(whole[offset - 1]) && isAsciiDigit(whole[offset + 1])) return '.';
      return HYPHENS.includes(ch) ? ' ' : ` ${BREAK} `;
    });

  // 4. Collapse spaces.
  s = s.replace(/\s+/g, ' ').trim();

  // 5. Number words; the BREAK tokens go; then 6. listed variants.
  const tokens = convertNumberWords(s.split(' ')).filter((token) => token !== BREAK && token !== '');
  return mapVariants(tokens).join(' ');
}
