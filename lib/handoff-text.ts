// Ticket A5 (REQ-FUNC-018, 019, 021). Rules for a typed hand-off, shared by the browser panel and the server.
// Pure, no imports, safe in the browser.
//
// The 4,000 limit is Sim's approved demo default (Nov 15), not an SRS constant, so it is not in
// lib/config/constants.ts. It is a character count, not a token budget: B4 enforces its own token
// and output bounds.

export const HANDOFF_MAX_CHARS = 4000;

export type HandoffTextProblem = 'empty' | 'too_long' | 'invalid';
export type HandoffTextCheck = { ok: true; length: number } | { ok: false; problem: HandoffTextProblem; length: number };

/**
 * The length both sides count. A line break is 1 whether it arrives as CR LF, CR or LF, and the
 * rest is counted in Unicode code points: a single emoji is 1, an emoji built from several code
 * points (a family, a flag, a skin-tone variant) counts each of them.
 */
export function handoffLength(text: string): number {
  let n = 0;
  for (const _ of text.replace(/\r\n?/g, '\n')) n += 1;
  return n;
}

/** A NUL character or half of a surrogate pair cannot be stored faithfully in a Postgres text column. */
function storable(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c === 0) return false;
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i += 1;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return false;
    }
  }
  return true;
}

/** Never changes the text: nothing is trimmed or truncated. */
export function validateHandoffText(text: string): HandoffTextCheck {
  const length = handoffLength(text);
  if (!storable(text)) return { ok: false, problem: 'invalid', length };
  if (text.trim() === '') return { ok: false, problem: 'empty', length };
  if (length > HANDOFF_MAX_CHARS) return { ok: false, problem: 'too_long', length };
  return { ok: true, length };
}

const count = (n: number) => n.toLocaleString('en-US');

/** Draft wording, no spec text (Sim to confirm). The same sentence is shown by the panel and returned by the server. */
export function handoffTextMessage(problem: HandoffTextProblem, length: number): string {
  if (problem === 'empty') return 'Type your hand-off before submitting.';
  if (problem === 'too_long') return `Your hand-off is ${count(length)} characters. The limit is ${count(HANDOFF_MAX_CHARS)}.`;
  return 'Your hand-off contains characters that cannot be saved.';
}

export const handoffCounterText = (length: number): string => `${count(length)} / ${count(HANDOFF_MAX_CHARS)}`;
