// Ticket A5 follow-up (REQ-FUNC-018, 019; Sim, Nov 18, 2026). The "SBAR sections" style of the typed hand-off.
// Pure, no imports, safe in the browser.
//
// The learner fills four boxes; the hand-off is still ONE text. joinSbar builds it, and that exact text is
// what is counted against the limit, saved as the draft, submitted once and locked. Nothing here is a hint
// about the scenario: the four headings are the generic SBAR framework, the same for every patient.
//
// Rules:
//   - Section text is never trimmed or changed. A section with no visible character is left out.
//   - splitSbar is the exact inverse of joinSbar, or null. It never guesses.
//   - A learner may type a heading such as "Assessment:" inside a section. The joined text alone cannot
//     always tell that apart from a real section, so the boxes themselves are kept (SbarPair, and the
//     stored style entry in draft.ts) and the text is split only when no kept boxes match it.

export const SBAR_KEYS = ['s', 'b', 'a', 'r'] as const;
export type SbarKey = (typeof SBAR_KEYS)[number];
export type SbarSections = Readonly<Record<SbarKey, string>>;
export type HandoffStyle = 'free' | 'sbar';

export const SBAR_HEADING: Readonly<Record<SbarKey, string>> = Object.freeze({
  s: 'Situation',
  b: 'Background',
  a: 'Assessment',
  r: 'Recommendation',
});

export const EMPTY_SBAR: SbarSections = Object.freeze({ s: '', b: '', a: '', r: '' });

const opener = (k: SbarKey): string => `${SBAR_HEADING[k]}:\n`;
const BREAK = '\n\n';

export const sameSections = (x: SbarSections, y: SbarSections): boolean => SBAR_KEYS.every((k) => x[k] === y[k]);

/** The one hand-off text: each filled section under its heading, in S, B, A, R order, a blank line between. */
export function joinSbar(sections: SbarSections): string {
  return SBAR_KEYS.filter((k) => sections[k].trim() !== '')
    .map((k) => `${opener(k)}${sections[k]}`)
    .join(BREAK);
}

/** The sections of a text that joinSbar produced, or null when the text is not exactly of that form. */
export function splitSbar(text: string): SbarSections | null {
  const first = SBAR_KEYS.find((k) => text.startsWith(opener(k)));
  if (first === undefined) return null;
  const out: Record<SbarKey, string> = { s: '', b: '', a: '', r: '' };
  let key: SbarKey = first;
  let at = opener(first).length;
  for (;;) {
    // The section ends at the nearest heading of a later section that starts after a blank line.
    let end = -1;
    let next: SbarKey | null = null;
    for (const k of SBAR_KEYS.filter((_, i) => i > SBAR_KEYS.indexOf(key))) {
      const i = text.indexOf(`${BREAK}${opener(k)}`, at);
      if (i !== -1 && (end === -1 || i < end)) {
        end = i;
        next = k;
      }
    }
    if (next === null) {
      out[key] = text.substring(at);
      break;
    }
    out[key] = text.substring(at, end);
    at = end + BREAK.length + opener(next).length;
    key = next;
  }
  return joinSbar(out) === text ? out : null;
}

/**
 * The last change of style: the free text and the boxes that stand for each other. Switching back
 * without an edit returns exactly what was there before, character for character.
 */
export type SbarPair = { free: string; sections: SbarSections };

/** Boxes for a text: the kept boxes when they belong to it, else an exact split, else all of it under Situation. */
export function sectionsFromText(text: string, pair: SbarPair | null): SbarSections {
  if (pair !== null && pair.free === text) return pair.sections;
  return splitSbar(text) ?? { ...EMPTY_SBAR, s: text };
}

/** Free text for the boxes: the kept text when the boxes are unchanged, else the joined text. */
export function freeFromSections(sections: SbarSections, pair: SbarPair | null): string {
  return pair !== null && sameSections(pair.sections, sections) ? pair.free : joinSbar(sections);
}

/** What draft.ts keeps beside an open attempt's draft so a reload restores the style and the boxes. */
export type StoredStyle = { mode: HandoffStyle; sections: SbarSections | null; pair: SbarPair | null };

const isSections = (v: unknown): v is SbarSections =>
  typeof v === 'object' && v !== null && SBAR_KEYS.every((k) => typeof (v as Record<string, unknown>)[k] === 'string');

export const parseStyle = (raw: string | null): HandoffStyle | null => (raw === 'free' || raw === 'sbar' ? raw : null);

/** Null for anything that is not a well-formed entry: a damaged entry is ignored, never half-used. */
export function parseStoredStyle(raw: string | null): StoredStyle | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as { mode?: unknown; sections?: unknown; pair?: { free?: unknown; sections?: unknown } | null };
    const mode = parseStyle(typeof v.mode === 'string' ? v.mode : null);
    if (mode === null) return null;
    const sections = isSections(v.sections) ? v.sections : null;
    const pair = v.pair && typeof v.pair.free === 'string' && isSections(v.pair.sections) ? { free: v.pair.free, sections: v.pair.sections } : null;
    return { mode, sections, pair };
  } catch {
    return null;
  }
}

/**
 * The style and boxes to open with. Stored boxes are used only when they join to exactly the stored
 * draft; otherwise the draft text wins and the boxes are rebuilt from it.
 */
export function openStyle(stored: StoredStyle | null, draft: string | null, preferred: HandoffStyle | null): StoredStyle {
  if (stored === null) return { mode: preferred ?? 'free', sections: null, pair: null };
  const text = draft ?? '';
  const sections = stored.mode === 'sbar' && stored.sections !== null && joinSbar(stored.sections) === text ? stored.sections : null;
  return { mode: stored.mode, sections, pair: stored.pair };
}
