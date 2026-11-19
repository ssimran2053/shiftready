// Ticket B6 (F068, F069). Renders the review queue to static HTML from fixtures, and checks the page and
// route files statically. No database, no browser.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  attemptLabel,
  decisionLine,
  FILTER_ORDER,
  matchesFilter,
  QUEUE_EFFECT,
  QUEUE_EMPTY,
  QUEUE_GUEST,
  QUEUE_INTRO,
  ReviewQueue,
  reviewedLine,
  showingLine,
  TIER_LABEL,
  verdictCounts,
} from '@/components/educator/ReviewQueue';
import type { QueueItem } from '@/lib/reviews';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const item = (over: Partial<QueueItem>): QueueItem => ({
  itemId: '11111111-1111-4111-8111-111111111111',
  attemptNo: 3,
  label: 'Pending potassium result',
  sbarSection: 'A',
  critical: true,
  tier: 'standard_sample',
  verdict: 'missed',
  quote: null,
  myReview: null,
  ...over,
});
const html = (items: QueueItem[], reviewed = 0, isGuest = true) => renderToStaticMarkup(createElement(ReviewQueue, { items, reviewed, isGuest }));

describe('ReviewQueue', () => {
  it('groups by tier in priority-first order and shows each item with its original result', () => {
    const out = html([
      item({ itemId: 'a', tier: 'priority_review', label: 'Item P', verdict: 'covered', quote: 'pressure is dropping' }),
      item({ itemId: 'b', tier: 'standard_sample', label: 'Item S' }),
      item({ itemId: 'c', tier: 'auto_approved', label: 'Item Z', critical: false }),
    ]);
    const at = (s: string) => out.indexOf(s);
    expect(at(`${TIER_LABEL.priority_review} (1)`)).toBeGreaterThan(-1);
    expect(at(`${TIER_LABEL.priority_review} (1)`)).toBeLessThan(at(`${TIER_LABEL.standard_sample} (1)`));
    expect(at(`${TIER_LABEL.standard_sample} (1)`)).toBeLessThan(at(`${TIER_LABEL.auto_approved} (1)`));
    expect(at('Item P')).toBeLessThan(at('Item S'));
    expect(out).toContain('pressure is dropping');
    expect(out).toContain('No quote is stored for this item.');
    expect(out).toContain(attemptLabel(3));
    expect(out).toContain('Original result');
    expect(out.match(/>Confirm</g)).toHaveLength(3);
    expect(out.match(/>Override</g)).toHaveLength(3);
  });

  it('states what a decision does and does not change, and the guest sentence only for guests', () => {
    const guest = html([item({})], 0, true);
    expect(guest).toContain(QUEUE_INTRO);
    expect(guest).toContain(QUEUE_EFFECT);
    expect(guest).toContain(QUEUE_GUEST);
    expect(guest).toContain(reviewedLine(0, 1));
    expect(html([item({})], 0, false)).not.toContain(QUEUE_GUEST);
    expect(html([])).toContain(QUEUE_EMPTY);
  });

  it("shows the educator's own saved decision", () => {
    const out = html([item({ myReview: { reviewId: 'r', decision: 'override', overrideVerdict: 'partial', note: 'Said in other words.', createdAt: '2026-11-19T00:00:00.000Z' } })], 1);
    expect(out).toContain('Your decision: changed to Partly covered');
    expect(out).toContain('Said in other words.');
    expect(out).toContain(reviewedLine(1, 1));
    expect(decisionLine({ decision: 'confirm', overrideVerdict: null })).toBe('Your decision: confirmed');
  });

  it('uses counts and labels only: no grade wording', () => {
    const out = html([item({}), item({ itemId: 'x', verdict: 'covered' })]);
    expect(out).not.toMatch(/\b(pass|passed|fail|failed|score of|grade)\b/i);
  });
});

describe('ReviewQueue filter by original result (UI only)', () => {
  const mixed = [
    item({ itemId: 'a', verdict: 'missed' }),
    item({ itemId: 'b', verdict: 'missed' }),
    item({ itemId: 'c', verdict: 'covered' }),
    item({ itemId: 'd', verdict: 'blocked_by_unrecognized_cue' }),
  ];

  it('counts items per original result and matches one result or all', () => {
    expect(verdictCounts(mixed)).toEqual({ missed: 2, partial: 0, covered: 1, blocked_by_unrecognized_cue: 1 });
    expect(mixed.filter((i) => matchesFilter(i, 'all'))).toHaveLength(4);
    expect(mixed.filter((i) => matchesFilter(i, 'missed')).map((i) => i.itemId)).toEqual(['a', 'b']);
    expect(mixed.filter((i) => matchesFilter(i, 'partial'))).toHaveLength(0);
    expect([...FILTER_ORDER].sort()).toEqual(['blocked_by_unrecognized_cue', 'covered', 'missed', 'partial']);
  });

  it('renders a button per result with its count, All pressed first, and an empty result disabled', () => {
    const out = html(mixed);
    expect(out).toMatch(/<button[^>]*aria-pressed="true"[^>]*>All \(<!-- -->4<!-- -->\)<\/button>|<button[^>]*aria-pressed="true"[^>]*>All \(4\)<\/button>/);
    const plain = out.replace(/<!-- -->/g, '');
    expect(plain).toContain('>Missed (2)</button>');
    expect(plain).toContain('>Covered (1)</button>');
    expect(plain).toContain('>Not counted (1)</button>');
    expect(plain).toMatch(/<button[^>]*disabled=""[^>]*>Partly covered \(0\)<\/button>/);
    expect(plain).toContain(showingLine(4, 4));
    expect(plain.match(/aria-pressed="true"/g)).toHaveLength(1);
    // Nothing is hidden before a filter is chosen.
    expect(plain).not.toMatch(/<li[^>]*hidden/);
  });

  it('shows no filter when the queue is empty', () => {
    expect(html([])).not.toContain('Filter by original result');
  });
});

describe('B6 files (static)', () => {
  it('the page reads the session unit, never a request parameter', () => {
    const page = read('app/(educator)/educator/review/page.tsx');
    expect(page).toContain("requirePageSession('educator')");
    expect(page).toContain('readReviewQueue(db(), session)');
    expect(page).not.toMatch(/searchParams|params\b/);
    expect(page).toContain('<SyntheticBanner />');
    expect(page).toContain('<NotReviewedBadge />');
  });

  it('lib/reviews.ts writes only educator_reviews', () => {
    const lib = read('lib/reviews.ts');
    const writes = lib.match(/\b(insert\s+into|update|delete\s+from)\s+[a-z_]+/gi) ?? [];
    expect(writes.map((w) => w.toLowerCase().replace(/\s+/g, ' '))).toEqual(['insert into educator_reviews']);
  });

  it('the client component imports no server module', () => {
    const c = read('components/educator/ReviewQueue.tsx');
    expect(c).toMatch(/^'use client';/);
    expect(c).not.toMatch(/from '@\/lib\/(reviews|api|db|auth)'/);
    expect(read('lib/reviews-shared.ts')).not.toMatch(/^import /m);
  });

  it('the dashboard links to the queue', () => {
    expect(read('app/(educator)/educator/page.tsx')).toContain('href="/educator/review"');
  });
});
