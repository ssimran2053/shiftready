// Ticket A5 follow-up (REQ-FUNC-018, 019; Sim, Nov 18, 2026). The "SBAR sections" style: four boxes, one text.
// Pure functions and the storage rules only. The panel itself is checked in the browser.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { clearDraft, draftKey, openDrafts, readStyle, readStyleChoice, saveDraft, saveStyle, saveStyleChoice, styleKey, type StorageLike } from '@/components/handoff/draft';
import { HandoffPanel } from '@/components/handoff/HandoffPanel';
import { STYLE_FREE, STYLE_SBAR } from '@/components/handoff/labels';
import {
  EMPTY_SBAR,
  freeFromSections,
  joinSbar,
  openStyle,
  parseStoredStyle,
  sectionsFromText,
  splitSbar,
  type SbarPair,
  type SbarSections,
} from '@/components/handoff/sbar';
import { HANDOFF_MAX_CHARS, handoffLength, validateHandoffText } from '@/lib/handoff-text';

const box = (p: Partial<SbarSections>): SbarSections => ({ ...EMPTY_SBAR, ...p });

function memory(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe('joinSbar', () => {
  it('puts each filled section under its heading, in S, B, A, R order, with a blank line between', () => {
    expect(joinSbar(box({ s: 'Bed 12, BP 84/50.', b: 'Admitted Tuesday.', a: 'Worse than at 14:00.', r: 'Call the provider now.' }))).toBe(
      'Situation:\nBed 12, BP 84/50.\n\nBackground:\nAdmitted Tuesday.\n\nAssessment:\nWorse than at 14:00.\n\nRecommendation:\nCall the provider now.',
    );
  });

  it('leaves out an empty or whitespace-only section and is empty when every box is', () => {
    expect(joinSbar(box({ s: 'x', a: 'y', b: '  \n ' }))).toBe('Situation:\nx\n\nAssessment:\ny');
    expect(joinSbar(box({ r: 'only this' }))).toBe('Recommendation:\nonly this');
    expect(joinSbar(EMPTY_SBAR)).toBe('');
    expect(joinSbar(box({ s: ' ', b: '\n' }))).toBe('');
    // So the text check that guards Submit refuses it, as it does an empty free-text box.
    expect(validateHandoffText(joinSbar(EMPTY_SBAR))).toMatchObject({ ok: false, problem: 'empty' });
  });

  it('never changes what the learner typed inside a section', () => {
    const s = '  leading spaces\nline two  \n';
    expect(joinSbar(box({ s }))).toBe(`Situation:\n${s}`);
  });
});

describe('splitSbar', () => {
  it('is the exact inverse of joinSbar, for every combination of filled sections', () => {
    for (let mask = 1; mask < 16; mask += 1) {
      const x = box({
        s: mask & 1 ? 'sit\nline 2' : '',
        b: mask & 2 ? 'back' : '',
        a: mask & 4 ? 'assess: with a colon' : '',
        r: mask & 8 ? 'rec' : '',
      });
      expect(splitSbar(joinSbar(x))).toEqual(x);
    }
  });

  it('returns null for free text, for an empty text and for anything it could not rebuild exactly', () => {
    expect(splitSbar('')).toBeNull();
    expect(splitSbar('Bed 12 is hypotensive.')).toBeNull();
    expect(splitSbar('Note first.\n\nSituation:\nx')).toBeNull();
    expect(splitSbar('Situation:\n')).toBeNull();
    expect(splitSbar('Situation:\nx\n\nBackground:\n   ')).toBeNull();
  });

  it('keeps a heading typed inside a section in that section when no blank line comes before it', () => {
    const text = 'Situation:\nx\n\nBackground:\nhistory\nAssessment: still in background\nmore';
    expect(splitSbar(text)).toEqual(box({ s: 'x', b: 'history\nAssessment: still in background\nmore' }));
  });

  it('does not treat an earlier heading that appears later as a new section', () => {
    const text = 'Background:\nb\n\nSituation:\nstays in background';
    expect(splitSbar(text)).toEqual(box({ b: 'b\n\nSituation:\nstays in background' }));
  });
});

describe('switching style', () => {
  // The case Sim named: the learner types "Assessment:" as its own paragraph inside Background.
  const typed = box({ s: 'Bed 12, BP 84/50.', b: 'Admitted Tuesday.\n\nAssessment:\nthis is my note about the earlier assessment' });
  const joined = joinSbar(typed);

  it('the joined text alone would move those words, which is why the boxes are kept', () => {
    expect(splitSbar(joined)).not.toEqual(typed);
    expect(joinSbar(splitSbar(joined)!)).toBe(joined);
  });

  it('sections to free text and back, without an edit, restores every box as it was', () => {
    const free = freeFromSections(typed, null);
    expect(free).toBe(joined);
    const pair: SbarPair = { free, sections: typed };
    expect(sectionsFromText(free, pair)).toBe(typed);
  });

  it('free text to sections and back, without an edit, restores the free text character for character', () => {
    const free = 'Bed 12.\r\n  BP 84/50, lactate 3.1 \n\n';
    const into = sectionsFromText(free, null);
    expect(into).toEqual(box({ s: free }));
    const pair: SbarPair = { free, sections: into };
    expect(joinSbar(into)).toBe(`Situation:\n${free}`);
    expect(freeFromSections(into, pair)).toBe(free);
    // After an edit in a box the free text is the joined text: nothing typed is dropped.
    const edited = { ...into, a: 'new' };
    expect(freeFromSections(edited, pair)).toBe(`Situation:\n${free}\n\nAssessment:\nnew`);
  });

  it('free text already in the joined form goes into its own boxes', () => {
    expect(sectionsFromText('Situation:\nx\n\nRecommendation:\ny', null)).toEqual(box({ s: 'x', r: 'y' }));
  });

  it('a free-text draft at the limit goes over it once the heading is added, and loses nothing', () => {
    const free = 'a'.repeat(HANDOFF_MAX_CHARS);
    expect(validateHandoffText(free).ok).toBe(true);
    const into = sectionsFromText(free, null);
    const text = joinSbar(into);
    expect(handoffLength(text)).toBe(HANDOFF_MAX_CHARS + 'Situation:\n'.length);
    expect(validateHandoffText(text)).toEqual({ ok: false, problem: 'too_long', length: 4011 });
    expect(text.endsWith(free)).toBe(true);
    expect(freeFromSections(into, { free, sections: into })).toBe(free);
  });

  it('counts the exact joined text, headings and line breaks included', () => {
    expect(handoffLength(joinSbar(box({ s: 'ab', r: 'cd' })))).toBe('Situation:\nab\n\nRecommendation:\ncd'.length);
  });
});

describe('stored style entry (reload)', () => {
  const ids = { profileId: 'p1', scenarioId: 'sc1' };
  const typed = box({ s: 'x', b: 'history\n\nAssessment:\nnote' });

  it('a reload restores a partly filled draft with each word in its own box', () => {
    const s = memory();
    saveDraft(s, ids, 'a1', joinSbar(typed));
    saveStyle(s, ids, 'a1', JSON.stringify({ mode: 'sbar', sections: typed, pair: null }));
    const opened = openDrafts(s, ids, 'a1');
    const open = openStyle(parseStoredStyle(readStyle(s, ids, 'a1')), opened.draft, null);
    expect(open).toEqual({ mode: 'sbar', sections: typed, pair: null });
  });

  it('restores boxes that hold only spaces, where no draft text was stored', () => {
    const blank = box({ b: ' ' });
    expect(openStyle({ mode: 'sbar', sections: blank, pair: null }, null, null).sections).toEqual(blank);
  });

  it('ignores stored boxes that do not join to the stored draft: the draft text wins', () => {
    const open = openStyle({ mode: 'sbar', sections: typed, pair: null }, 'something else', null);
    expect(open).toEqual({ mode: 'sbar', sections: null, pair: null });
    expect(sectionsFromText('something else', open.pair)).toEqual(box({ s: 'something else' }));
  });

  it('keeps the pair across a reload in free text, so switching back still restores the boxes', () => {
    const pair = { free: joinSbar(typed), sections: typed };
    const open = openStyle(parseStoredStyle(JSON.stringify({ mode: 'free', sections: null, pair })), pair.free, 'sbar');
    expect(open.mode).toBe('free');
    expect(sectionsFromText(pair.free, open.pair)).toEqual(typed);
  });

  it('with no entry, opens in the style last chosen in this tab, and in free text by default', () => {
    expect(openStyle(null, null, null).mode).toBe('free');
    expect(openStyle(null, 'old draft', 'sbar')).toEqual({ mode: 'sbar', sections: null, pair: null });
    const s = memory();
    expect(readStyleChoice(s)).toBeNull();
    saveStyleChoice(s, 'sbar');
    expect(readStyleChoice(s)).toBe('sbar');
  });

  it('a damaged entry is ignored', () => {
    for (const raw of ['', 'not json', '{}', '{"mode":"voice"}', 'null', '[]']) expect(parseStoredStyle(raw)).toBeNull();
    expect(parseStoredStyle('{"mode":"sbar","sections":{"s":1},"pair":{"free":2}}')).toEqual({ mode: 'sbar', sections: null, pair: null });
  });

  it('the entry follows the draft: deleted for another learner, for a closed attempt and on submit', () => {
    const s = memory();
    const other = { profileId: 'p2', scenarioId: 'sc1' };
    saveStyle(s, other, 'a1', '{"mode":"sbar"}');
    saveStyle(s, ids, 'old', '{"mode":"sbar"}');
    saveStyle(s, ids, 'a1', '{"mode":"sbar"}');
    saveDraft(s, ids, 'a1', 'text');
    openDrafts(s, ids, 'a1');
    expect([...s.map.keys()].sort()).toEqual([draftKey(ids, 'a1'), styleKey(ids, 'a1')].sort());
    clearDraft(s, ids, 'a1');
    expect(s.map.size).toBe(0);
  });

  it('answers null or false when storage is missing or throws', () => {
    expect(readStyle(null, ids, 'a1')).toBeNull();
    expect(saveStyle(null, ids, 'a1', '{}')).toBe(false);
    const broken: StorageLike = { length: 0, key: () => null, getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => {} };
    expect(readStyle(broken, ids, 'a1')).toBeNull();
    expect(readStyleChoice(broken)).toBeNull();
    expect(saveStyleChoice(broken, 'sbar')).toBe(false);
  });
});

describe('panel', () => {
  const html = renderToStaticMarkup(createElement(HandoffPanel, { scenarioId: 'sc1', profileId: 'p1', openAttemptId: 'a1' }));

  it('opens in free text with both styles offered and Submit disabled while the box is empty', () => {
    expect(html).toContain(STYLE_FREE);
    expect(html).toContain(STYLE_SBAR);
    expect(html).toMatch(/<input type="radio" name="handoff-style"[^>]*checked=""[^>]*value="free"|<input type="radio" name="handoff-style"[^>]*value="free"[^>]*checked=""/);
    expect(html).toContain('id="handoff-text"');
    expect(html).not.toContain('handoff-sbar-s');
    expect(html).toMatch(/<button class="button button--primary" type="button" disabled="">Submit hand-off<\/button>/);
  });

  it('sends one text through the existing submit call and adds no route', () => {
    const panel = readFileSync(path.resolve(import.meta.dirname, '../../components/handoff/HandoffPanel.tsx'), 'utf8');
    expect(panel.match(/\/api\/attempts/g)).toHaveLength(4);
    expect(panel).toContain("{ transcript: text, inputMode: 'typed' }");
    expect(panel).not.toMatch(/maxLength/);
  });
});
