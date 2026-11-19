// Ticket B6 (REQ-FUNC-068, 069). Minimal educator review queue: read the queue, record a decision.
//
// What a review is here (Sim, Nov 18, 2026):
// - Only items of seeded synthetic attempts (`attempts.is_synthetic_seed`) whose learner is on the educator's
//   own unit are listed or reviewable. A guest learner's hand-off is never read by this file.
// - A decision is one row in `educator_reviews`, owned by the educator who made it. An educator reads only
//   their own rows, so guest educators are isolated from each other (D11, C04).
// - Nothing else is written: `feedback_items`, `feedback`, `attempts` and `unit_warnings` keep their values,
//   so the original verdict stays as recorded (F069) and a review changes no result and no warning.
// - Retry and double-click: the educator's latest row for an item is their current decision. Recording the
//   same decision again (same verdict, same note) returns that row and inserts nothing. A different decision
//   adds a row; earlier rows stay as history.

import { z } from 'zod';
import { ApiFailure, type ApiContext, type ApiOptions } from '@/lib/api';
import { isUuid, type Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';

export * from './reviews-shared';
import { NOTE_MAX_CHARS, OVERRIDE_VERDICTS } from './reviews-shared';
import type { MyReview, OverrideVerdict, QueueItem, ReviewQueue, TriageTier, Verdict } from './reviews-shared';

export class ReviewAccessError extends Error {}
export class ReviewNotFound extends Error {}
export class ReviewInvalid extends Error {}

/** Every read and write starts here: an educator who accepted the current notice and has a unit. */
function educatorUnit(session: Session): string {
  if (session.role !== 'educator' || !session.noticeAccepted || !session.unitId) {
    throw new ReviewAccessError('The review queue needs an educator session with the notice accepted.');
  }
  return session.unitId;
}

type ReviewRow = { id: string; override_verdict: OverrideVerdict | null; note: string | null; created_at: Date };
const toMyReview = (r: ReviewRow): MyReview => ({
  reviewId: r.id,
  decision: r.override_verdict === null ? 'confirm' : 'override',
  overrideVerdict: r.override_verdict,
  note: r.note,
  createdAt: r.created_at.toISOString(),
});

/** The queue for the session's own unit. The unit comes from the session, never from the request. */
export async function readReviewQueue(sql: Sql, session: Session): Promise<ReviewQueue> {
  const unitId = educatorUnit(session);
  type Row = {
    item_id: string;
    attempt_no: number;
    label: string;
    sbar_section: string;
    critical: boolean;
    triage_tier: TriageTier;
    verdict: Verdict;
    evidence: string | null;
    review_id: string | null;
    override_verdict: OverrideVerdict | null;
    note: string | null;
    review_created_at: Date | null;
  };
  const rows = await sql<Row[]>`
    select fi.id as item_id,
           dense_rank() over (order by a.submitted_at, a.id)::int as attempt_no,
           k.label, k.sbar_section, k.critical, fi.triage_tier, fi.verdict, fi.evidence,
           r.id as review_id, r.override_verdict, r.note, r.created_at as review_created_at
      from feedback_items fi
      join feedback f on f.id = fi.feedback_id
      join attempts a on a.id = f.attempt_id
      join profiles p on p.id = a.learner_id
      join scoring_key_items k on k.id = fi.key_item_id
      left join lateral (
        select er.id, er.override_verdict, er.note, er.created_at
          from educator_reviews er
         where er.feedback_item_id = fi.id and er.educator_id = ${session.profileId}
         order by er.created_at desc, er.id desc
         limit 1) r on true
     where a.is_synthetic_seed and a.status = 'submitted' and a.scoring_status = 'succeeded'
       and p.role = 'learner' and p.unit_id = ${unitId}
     order by case fi.triage_tier when 'priority_review' then 0 when 'standard_sample' then 1 else 2 end,
              k.critical desc,
              case fi.verdict when 'missed' then 0 when 'partial' then 1 when 'blocked_by_unrecognized_cue' then 2 else 3 end,
              a.submitted_at, a.id, k.label, fi.id`;
  const items = rows.map(
    (r): QueueItem => ({
      itemId: r.item_id,
      attemptNo: r.attempt_no,
      label: r.label,
      sbarSection: r.sbar_section,
      critical: r.critical,
      tier: r.triage_tier,
      verdict: r.verdict,
      quote: r.evidence,
      myReview:
        r.review_id === null
          ? null
          : toMyReview({ id: r.review_id, override_verdict: r.override_verdict, note: r.note, created_at: r.review_created_at! }),
    }),
  );
  return { unitId, items, reviewed: items.filter((i) => i.myReview !== null).length };
}

export type ReviewDecision =
  | { feedbackItemId: string; decision: 'confirm'; note?: string }
  | { feedbackItemId: string; decision: 'override'; overrideVerdict: OverrideVerdict; note: string };

export type RecordedReview = MyReview & { created: boolean };

/**
 * Records one decision. Throws ReviewNotFound for any item outside the educator's seeded unit queue (a
 * guest's item, another unit's item, an unknown id): the three are not told apart. Throws ReviewInvalid for
 * an override without a note, or to the verdict the item already has. Serialized per educator and item,
 * so two identical requests in flight insert one row.
 */
export async function recordReview(sql: Sql, session: Session, input: ReviewDecision): Promise<RecordedReview> {
  const unitId = educatorUnit(session);
  if (!isUuid(input.feedbackItemId)) throw new ReviewNotFound();
  const note = (input.note ?? '').trim();
  if (note.length > NOTE_MAX_CHARS) throw new ReviewInvalid('The note is too long.');
  const override = input.decision === 'override' ? input.overrideVerdict : null;
  if (input.decision === 'override') {
    if (!OVERRIDE_VERDICTS.includes(input.overrideVerdict)) throw new ReviewInvalid('That verdict cannot be chosen.');
    if (note === '') throw new ReviewInvalid('An override needs a note.');
  }
  const storedNote = note === '' ? null : note;

  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`educator_review:${session.profileId}:${input.feedbackItemId}`}, 0))`;
    const item = await tx<{ verdict: Verdict }[]>`
      select fi.verdict
        from feedback_items fi
        join feedback f on f.id = fi.feedback_id
        join attempts a on a.id = f.attempt_id
        join profiles p on p.id = a.learner_id
       where fi.id = ${input.feedbackItemId}
         and a.is_synthetic_seed and a.status = 'submitted' and a.scoring_status = 'succeeded'
         and p.role = 'learner' and p.unit_id = ${unitId}`;
    if (item.length === 0) throw new ReviewNotFound();
    if (override !== null && override === item[0]!.verdict) throw new ReviewInvalid('An override must differ from the original verdict.');

    const latest = await tx<ReviewRow[]>`
      select id, override_verdict, note, created_at from educator_reviews
       where feedback_item_id = ${input.feedbackItemId} and educator_id = ${session.profileId}
       order by created_at desc, id desc limit 1`;
    const last = latest[0];
    if (last && last.override_verdict === override && last.note === storedNote) return { ...toMyReview(last), created: false };

    const inserted = await tx<ReviewRow[]>`
      insert into educator_reviews (feedback_item_id, educator_id, override_verdict, note, created_at)
      values (${input.feedbackItemId}, ${session.profileId}, ${override}, ${storedNote}, clock_timestamp())
      returning id, override_verdict, note, created_at`;
    return { ...toMyReview(inserted[0]!), created: true };
  });
}

// --- Route wiring (SDD §5.1): GET /api/educator/reviews?unitId= and POST /api/educator/reviews ---

export const reviewQueueInput = z.strictObject({ unitId: z.string().refine(isUuid) });
type QueueInput = z.infer<typeof reviewQueueInput>;

/** Educator only, and only the educator's own unit (unit guard). */
export const reviewQueueOptions = {
  role: 'educator',
  input: reviewQueueInput,
  unitGuard: true,
} as const satisfies ApiOptions<QueueInput, 'educator'>;

export async function reviewQueueHandler(ctx: ApiContext<QueueInput, 'educator'>): Promise<ReviewQueue> {
  return readReviewQueue(ctx.sql, ctx.session);
}

const itemId = z.string().refine(isUuid);
export const reviewPostInput = z.discriminatedUnion('decision', [
  z.strictObject({ feedbackItemId: itemId, decision: z.literal('confirm'), note: z.string().max(NOTE_MAX_CHARS * 2).optional() }),
  z.strictObject({
    feedbackItemId: itemId,
    decision: z.literal('override'),
    overrideVerdict: z.enum(OVERRIDE_VERDICTS),
    note: z.string().max(NOTE_MAX_CHARS * 2),
  }),
]);
type PostInput = z.infer<typeof reviewPostInput>;

/**
 * Guests may post: the handler only creates rows the session's own profile owns (`guestMutation: 'session'`).
 * The named item is not the educator's row, so there is no `owner` rule; recordReview checks the seed flag
 * and the unit instead, and answers `not_found` for anything outside them.
 */
export const reviewPostOptions = {
  role: 'educator',
  input: reviewPostInput,
  guestMutation: 'session',
} as const satisfies ApiOptions<PostInput, 'educator'>;

export async function reviewPostHandler(ctx: ApiContext<PostInput, 'educator'>): Promise<RecordedReview> {
  try {
    return await recordReview(ctx.sql, ctx.session, ctx.input);
  } catch (err) {
    if (err instanceof ReviewNotFound) throw new ApiFailure('not_found');
    if (err instanceof ReviewInvalid) throw new ApiFailure('validation', err.message);
    if (err instanceof ReviewAccessError) throw new ApiFailure('forbidden');
    throw err;
  }
}
