// Ticket B5 (REQ-FUNC-034, 035, 036, 067; REQ-FUNC-028, 029 display). Pure tests: no database, no network.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as labels from '@/components/results/labels';
import { buildResultsView, MAX_CARDS, MAX_CEX, offsetsInRange, verifiedQuote, type ResultItemRow } from '@/lib/results';
import { validateOffsets } from '@/lib/scoring';

const S1 = 'This is Bed 12, admitted with heart failure.';
const S2 = 'His potassium is 3.1 today.';
const S3 = 'He is resting comfortably in bed with family at the bedside this evening.';
const TEXT = `${S1} ${S2} ${S3}`;
const at = (s: string) => ({ charStart: TEXT.indexOf(s), charEnd: TEXT.indexOf(s) + s.length });

let n = 0;
function row(over: Partial<ResultItemRow> = {}): ResultItemRow {
  n += 1;
  return {
    keyItemId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    label: `Item ${n}`,
    sbarSection: 'A',
    critical: false,
    parentId: null,
    lineNo: null,
    verdict: 'covered',
    evidence: null,
    charStart: null,
    charEnd: null,
    comment: `comment ${n}`,
    analysisOmitted: false,
    ...over,
  };
}
const view = (items: ResultItemRow[], over: Partial<Parameters<typeof buildResultsView>[0]> = {}) =>
  buildResultsView({
    transcript: TEXT,
    coverage: { covered: 0, partial: 0, missed: 0, blocked: 0, total: items.length, criticalGaps: 0 },
    underReview: 0,
    acuityInversionFlagged: false,
    fake: false,
    cexComments: [],
    items,
    ...over,
  });

describe('verifiedQuote: only the learner’s verified words', () => {
  const q = (over: Partial<ResultItemRow>) => verifiedQuote(row({ verdict: 'covered', evidence: S2, ...at(S2), ...over }), TEXT);

  it('shows the slice when B1 verifies the stored evidence against exactly that slice (exact)', () => {
    expect(q({})).toBe(S2);
    expect(q({ verdict: 'partial' })).toBe(S2);
  });

  it('a fuzzy match shows the learner’s words, never the model’s quote', () => {
    const modelQuote = 'He is resting comfortabley in bed with family at the bedside this evening';
    const shown = q({ evidence: modelQuote, ...at(S3) });
    expect(shown).toBe(S3);
    expect(shown).not.toContain('comfortabley');
  });

  it('missing offsets: no quote, and no fallback to the stored evidence', () => {
    expect(q({ charStart: null, charEnd: null })).toBeNull();
    expect(q({ charStart: null })).toBeNull();
    expect(q({ charEnd: null })).toBeNull();
  });

  it('out-of-range or malformed offsets: no quote', () => {
    const { charStart, charEnd } = at(S2);
    expect(q({ charStart: charEnd, charEnd: charStart })).toBeNull();
    expect(q({ charStart, charEnd: charStart })).toBeNull();
    expect(q({ charStart: -1 })).toBeNull();
    expect(q({ charEnd: TEXT.length + 1 })).toBeNull();
    expect(q({ charStart: charStart + 0.5 })).toBeNull();
    expect(q({ charStart: Number.NaN })).toBeNull();
    expect(q({ charStart: '3' as unknown as number })).toBeNull();
  });

  it('mismatched offsets (they name other text): no quote', () => {
    expect(q({ ...at(S1) })).toBeNull();
    expect(q({ ...at(S3) })).toBeNull();
  });

  it('matching evidence that occupies only part of the slice: no quote', () => {
    // The slice holds two sentences; the evidence verifies inside it, but the slice is more than the verified words.
    expect(q({ charStart: at(S1).charStart, charEnd: at(S2).charEnd })).toBeNull();
    expect(q({ charStart: at(S2).charStart, charEnd: at(S3).charEnd })).toBeNull();
    // One extra word on either side.
    expect(q({ charStart: at(S2).charStart, charEnd: at(S2).charEnd + ' He'.length })).toBeNull();
    expect(q({ charStart: at(S2).charStart - 'failure. '.length })).toBeNull();
  });

  it('offsets that cut a word in two: no quote, even when the text is similar enough', () => {
    const long = 'His potassium level this morning is 3.1 and the repeat panel is pending.';
    const text = `${S1} ${long}`;
    const start = text.indexOf(long);
    const r = (s: number, e: number) => verifiedQuote(row({ verdict: 'covered', evidence: long, charStart: s, charEnd: e }), text);
    expect(r(start, start + long.length)).toBe(long);
    expect(r(start + 1, start + long.length)).toBeNull();
    expect(r(start, start + long.length - 2)).toBeNull();
  });

  it('a slice that holds only part of the evidence: no quote', () => {
    expect(q({ charEnd: at(S2).charEnd - ' today.'.length })).toBeNull();
  });

  it('no evidence, or a verdict that carries no quote: no quote', () => {
    expect(q({ evidence: null })).toBeNull();
    expect(q({ evidence: '   ' })).toBeNull();
    expect(q({ verdict: 'missed' })).toBeNull();
    expect(q({ verdict: 'blocked_by_unrecognized_cue' })).toBeNull();
  });

  it('the stored outcome is kept when the quote is omitted', () => {
    const r = row({ verdict: 'covered', evidence: S2, ...at(S1), comment: 'kept' });
    const [item] = view([r]).items;
    expect(item).toMatchObject({ verdict: 'covered', quote: null, comment: 'kept' });
  });

  it('offsetsInRange accepts exactly what validateOffsets accepts, except the null pair', () => {
    const values = [null, -1, 0, 1, 5, TEXT.length, TEXT.length + 1, 1.5];
    for (const a of values) {
      for (const b of values) {
        let ok = true;
        try {
          validateOffsets(a, b, TEXT);
        } catch {
          ok = false;
        }
        expect(offsetsInRange(a, b, TEXT), `${a},${b}`).toBe(ok && a !== null);
      }
    }
  });
});

describe('buildResultsView', () => {
  it('orders missed critical, other missed, partly covered, not counted, covered', () => {
    const covered = row({ verdict: 'covered', sbarSection: 'S' });
    const missed = row({ verdict: 'missed' });
    const blocked = row({ verdict: 'blocked_by_unrecognized_cue', parentId: missed.keyItemId });
    const partial = row({ verdict: 'partial' });
    const critical = row({ verdict: 'missed', critical: true, sbarSection: 'R' });
    expect(view([covered, missed, blocked, partial, critical]).items.map((i) => i.id)).toEqual(
      [critical, missed, partial, blocked, covered].map((r) => r.keyItemId),
    );
  });

  it('a blocked item shows no model comment and no quote, and names its missed parent', () => {
    const parent = row({ verdict: 'missed', critical: true, label: 'Reports potassium 3.1 and the pending repeat BMP', lineNo: 14 });
    // As stored by B3 the quote is already dropped; the builder does not rely on that.
    const child = row({ verdict: 'blocked_by_unrecognized_cue', parentId: parent.keyItemId, evidence: S2, ...at(S2), comment: 'partly there', analysisOmitted: true });
    const v = view([parent, child]);
    const item = v.items.find((i) => i.id === child.keyItemId)!;
    expect(item).toMatchObject({ blocked: true, comment: null, quote: null, analysisOmitted: false, blockedByLabel: parent.label });
    expect(labels.blockedSentence(item.blockedByLabel)).toBe(
      'This item depends on "Reports potassium 3.1 and the pending repeat BMP", which your hand-off missed. No result is given for it: it adds no credit and is not counted as a separate gap.',
    );
    expect(v.cards).toEqual([{ kind: 'critical_missed', itemId: parent.keyItemId, label: parent.label, sbarSection: 'A', lineNo: 14, dependents: 1, analysisOmitted: false }]);
  });

  it('a blocked item whose parent is not shown (held) names no one', () => {
    const child = row({ verdict: 'blocked_by_unrecognized_cue', parentId: '99999999-0000-4000-8000-000000000000' });
    const [item] = view([child]).items;
    expect(item!.blockedByLabel).toBeNull();
    expect(labels.blockedSentence(null)).toMatch(/^This item depends on another item that your hand-off missed\./);
  });

  it('a blocked item under a blocked parent names the missed cue at the top, never the blocked parent', () => {
    const top = row({ verdict: 'missed', label: 'TOP' });
    const mid = row({ verdict: 'blocked_by_unrecognized_cue', parentId: top.keyItemId, label: 'MID' });
    const leaf = row({ verdict: 'blocked_by_unrecognized_cue', parentId: mid.keyItemId, label: 'LEAF' });
    const by = new Map(view([top, mid, leaf]).items.map((i) => [i.label, i.blockedByLabel]));
    expect(by.get('MID')).toBe('TOP');
    expect(by.get('LEAF')).toBe('TOP');
    // A visible parent that was not missed is never called missed; a chain that ends at a hidden item names no one.
    const coveredParent = row({ verdict: 'covered', label: 'COVERED' });
    const odd = row({ verdict: 'blocked_by_unrecognized_cue', parentId: coveredParent.keyItemId });
    expect(view([coveredParent, odd]).items.find((i) => i.id === odd.keyItemId)!.blockedByLabel).toBeNull();
    const underHidden = row({ verdict: 'blocked_by_unrecognized_cue', parentId: 'aaaaaaaa-0000-4000-8000-000000000000', label: 'MID2' });
    const below = row({ verdict: 'blocked_by_unrecognized_cue', parentId: underHidden.keyItemId });
    expect(view([underHidden, below]).items.map((i) => i.blockedByLabel)).toEqual([null, null]);
  });

  it('within one verdict the order is SBAR section, then chart line, then label', () => {
    const a = row({ sbarSection: 'READBACK', label: 'a' });
    const b = row({ sbarSection: 'R', label: 'b' });
    const c = row({ sbarSection: 'A', lineNo: 14, label: 'c' });
    const d = row({ sbarSection: 'A', lineNo: 10, label: 'z' });
    const e = row({ sbarSection: 'A', lineNo: 10, label: 'e' });
    const f = row({ sbarSection: 'A', lineNo: null, label: 'f' });
    const g = row({ sbarSection: 'B', label: 'g' });
    const h = row({ sbarSection: 'S', label: 'h' });
    expect(view([a, b, c, d, e, f, g, h]).items.map((i) => i.label)).toEqual(['h', 'g', 'e', 'z', 'c', 'f', 'b', 'a']);
  });

  it('counts dependents through blocked items only', () => {
    const top = row({ verdict: 'missed', critical: true });
    const mid = row({ verdict: 'blocked_by_unrecognized_cue', parentId: top.keyItemId });
    const leaf = row({ verdict: 'blocked_by_unrecognized_cue', parentId: mid.keyItemId });
    const other = row({ verdict: 'covered', parentId: top.keyItemId });
    const card = view([top, mid, leaf, other]).cards[0]!;
    expect(card).toMatchObject({ kind: 'critical_missed', dependents: 2 });
  });

  it('at most two cards: missed critical items, then analysis omitted, then the acuity note', () => {
    const c1 = row({ verdict: 'missed', critical: true, sbarSection: 'S' });
    const c2 = row({ verdict: 'missed', critical: true, sbarSection: 'B' });
    const c3 = row({ verdict: 'missed', critical: true, sbarSection: 'R' });
    const three = view([c3, c2, c1], { acuityInversionFlagged: true });
    expect(MAX_CARDS).toBe(2);
    expect(three.cards.map((c) => (c.kind === 'acuity' ? 'acuity' : c.itemId))).toEqual([c1.keyItemId, c2.keyItemId]);

    const omitted = row({ verdict: 'missed', analysisOmitted: true });
    const v = view([omitted], { acuityInversionFlagged: true });
    expect(v.cards.map((c) => c.kind)).toEqual(['analysis_omitted', 'acuity']);
    expect(v.items[0]!.analysisOmitted).toBe(true);

    // A missed critical item stays "critical item missed" and carries the omission as well.
    const criticalOmitted = row({ verdict: 'missed', critical: true, analysisOmitted: true });
    expect(view([criticalOmitted]).cards).toMatchObject([{ kind: 'critical_missed', analysisOmitted: true }]);
    // Mixed: the critical item comes before a non-critical omission, whatever the input order.
    const plainOmitted = row({ verdict: 'missed', analysisOmitted: true, sbarSection: 'S' });
    const critical = row({ verdict: 'missed', critical: true, sbarSection: 'R' });
    expect(view([plainOmitted, critical], { acuityInversionFlagged: true }).cards.map((c) => (c.kind === 'acuity' ? 'acuity' : `${c.kind}:${c.itemId}`))).toEqual([
      `critical_missed:${critical.keyItemId}`,
      `analysis_omitted:${plainOmitted.keyItemId}`,
    ]);
    expect(view([row()]).cards).toEqual([]);
    expect(view([row()], { acuityInversionFlagged: true }).cards).toEqual([{ kind: 'acuity' }]);
  });

  it('analysis omitted is shown only on a missed item', () => {
    expect(view([row({ verdict: 'covered', analysisOmitted: true })]).items[0]!.analysisOmitted).toBe(false);
  });

  it('at most three hand-off comments; malformed entries are dropped', () => {
    const five = [1, 2, 3, 4, 5].map((i) => ({ domain: 'content', comment: `c${i}` }));
    expect(MAX_CEX).toBe(3);
    expect(view([], { cexComments: five }).cexComments).toEqual(five.slice(0, 3));
    expect(view([], { cexComments: [{ domain: 1, comment: 'x' }, null, 'text', { domain: 'content', comment: ' ' }, { domain: 'content', comment: 'ok', extra: 'dropped' }] }).cexComments).toEqual([
      { domain: 'content', comment: 'ok' },
    ]);
    expect(view([], { cexComments: 'not a list' }).cexComments).toEqual([]);
  });

  it('counts are the stored numbers; held items arrive only as a count', () => {
    const v = view([], { coverage: { covered: 8, partial: 0, missed: 1, blocked: 2, total: 11, criticalGaps: 1, underReview: 99 }, underReview: 3 });
    expect(v.counts).toEqual({ covered: 8, partial: 0, missed: 1, blocked: 2, underReview: 3, total: 11, criticalGaps: 1 });
    expect(view([], { coverage: null }).counts.total).toBe(0);
    expect(view([], { coverage: { covered: '8', total: -1 } }).counts).toMatchObject({ covered: 0, total: 0 });
  });

  it('the page data is an exact allowlist of fields', () => {
    const v = view([row({ verdict: 'missed', critical: true })], { acuityInversionFlagged: true });
    expect(Object.keys(v).sort()).toEqual(['acuityInversionFlagged', 'cards', 'cexComments', 'counts', 'fake', 'items']);
    expect(Object.keys(v.items[0]!).sort()).toEqual(
      ['analysisOmitted', 'blocked', 'blockedByLabel', 'comment', 'critical', 'id', 'label', 'lineNo', 'quote', 'sbarSection', 'verdict'].sort(),
    );
    expect(Object.keys(v.cards[0]!).sort()).toEqual(['analysisOmitted', 'dependents', 'itemId', 'kind', 'label', 'lineNo', 'sbarSection']);
    expect(Object.keys(v.counts).sort()).toEqual(['blocked', 'covered', 'criticalGaps', 'missed', 'partial', 'total', 'underReview']);
  });
});

describe('labels and sources', () => {
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
  const code = (file: string) => read(file).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  const resultFiles = readdirSync(path.join(process.cwd(), 'components/results')).map((f) => `components/results/${f}`);
  const PAGE = 'app/(learner)/learn/attempts/[id]/results/page.tsx';

  it('the headline is plain counts (REQ-FUNC-034)', () => {
    expect(labels.headline({ covered: 8, total: 11, criticalGaps: 1 })).toBe('8 of 11 key items covered | 1 critical item missed');
    expect(labels.headline({ covered: 11, total: 11, criticalGaps: 0 })).toBe('11 of 11 key items covered | 0 critical items missed');
  });

  it('spec wording is exact', () => {
    expect(labels.UNDER_REVIEW).toBe('Under educator review');
    expect(labels.ANALYSIS_OMITTED).toBe('Cue Recognized, Analysis Omitted (NCJMM Step 2)');
    expect(labels.underReviewNote(1)).toBe('1 item is under educator review and is not shown. Educator review is not part of this build yet, so it stays held.');
    expect(labels.underReviewNote(2)).toMatch(/^2 items are under educator review and are not shown\./);
  });

  it('no grade wording and no banned claim anywhere in the results files', () => {
    for (const file of [...resultFiles, PAGE, 'components/learner/RecentAttempts.tsx']) {
      const text = code(file);
      expect(text, file).not.toMatch(/\bpass(ed|es)?\b|\bfail(ed|s|ure)?\b|\bgrade\b|\bscore\b|%/i);
      expect(text, file).not.toMatch(/clinically validated|licensed|nurse-led|\bRN\b|\bFNP\b|hospital-tested/i);
    }
  });

  it('the reader names its columns and never reads server-only scoring fields', () => {
    const text = code('lib/results.ts');
    expect(text).not.toMatch(/hold_json|scoring_json|confidence|triage_tier|keywords|select \*|tierReasons|modelVerdict/);
    expect(text).toContain('i.needs_review = false');
    expect(text).not.toMatch(/\b(insert|update|delete)\b/i);
  });

  it('nothing shown to the learner handles a held item, tier, confidence or the model’s own quote', () => {
    for (const file of [...resultFiles, PAGE]) {
      expect(code(file), file).not.toMatch(/needsReview|needs_review|hold|tier|confidence|evidence/i);
    }
  });

  it('only the board is a client component, and it is given view fields only', () => {
    const clients = resultFiles.filter((f) => read(f).startsWith("'use client'"));
    expect(clients).toEqual(['components/results/ResultsBoard.tsx']);
    expect(code(PAGE)).toContain('<ResultsBoard view={results.view} lines={results.lines}>');
  });

  it('the page shows the synthetic banner and the not-reviewed badge, with fixed metadata', () => {
    const page = read(PAGE);
    expect(page).toContain('<SyntheticBanner />');
    expect(page).toContain('<NotReviewedBadge />');
    expect(page).toContain("export const metadata = { title: 'Results — ShiftReady' };");
  });
});
