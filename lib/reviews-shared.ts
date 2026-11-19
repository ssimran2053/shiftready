// Ticket B6 (REQ-FUNC-068, 069). Types and constants of the review queue with no server import, so the
// client component can use them. lib/reviews.ts (server-only: database, session) re-exports all of it.

export type Verdict = 'covered' | 'partial' | 'missed' | 'blocked_by_unrecognized_cue';
export type TriageTier = 'priority_review' | 'standard_sample' | 'auto_approved';
/** Code alone sets the blocked status (CLAUDE.md §6), so an educator cannot override to it. */
export const OVERRIDE_VERDICTS = ['covered', 'partial', 'missed'] as const;
export type OverrideVerdict = (typeof OVERRIDE_VERDICTS)[number];
export const NOTE_MAX_CHARS = 1000;

/** F068: priority items first. */
export const TIER_ORDER: readonly TriageTier[] = ['priority_review', 'standard_sample', 'auto_approved'];

export type MyReview = {
  reviewId: string;
  decision: 'confirm' | 'override';
  overrideVerdict: OverrideVerdict | null;
  note: string | null;
  createdAt: string;
};

export type QueueItem = {
  itemId: string;
  /** 1-based position of the seeded attempt by submission time. No learner name or id leaves this file. */
  attemptNo: number;
  label: string;
  sbarSection: string;
  critical: boolean;
  tier: TriageTier;
  verdict: Verdict;
  quote: string | null;
  /** This educator's current decision, or null. Never another educator's. */
  myReview: MyReview | null;
};

export type ReviewQueue = { unitId: string; items: QueueItem[]; reviewed: number };
