// Ticket E6 (REQ-FUNC-098). The huddles this educator may see, on the dashboard: their own, and the
// unit's approved ones. lib/huddle.ts decides what is in the list; a guest's private huddle is only ever
// in that guest's own list. Read-only here: editing and approval are on the evidence page.
import Link from 'next/link';
import { HUDDLE_APPROVED_PRIVATE, HUDDLE_APPROVED_UNIT, HUDDLE_NEEDS_REREVIEW, type EducatorHuddle } from '@/lib/huddle-shared';

export const HUDDLES_HEADING = 'Huddles';
export const HUDDLE_DRAFT_STATUS = 'Draft · not approved.';
export const HUDDLE_OPEN = 'Open huddle';

export const huddleStatusLine = (h: Pick<EducatorHuddle, 'status' | 'audience' | 'needsReReview'>): string =>
  h.needsReReview ? HUDDLE_NEEDS_REREVIEW : h.status === 'draft' ? HUDDLE_DRAFT_STATUS : h.audience === 'private' ? HUDDLE_APPROVED_PRIVATE : HUDDLE_APPROVED_UNIT;

export function HuddleList({ huddles }: { huddles: readonly EducatorHuddle[] }) {
  if (huddles.length === 0) return null;
  return (
    <section className="surface detail-section" aria-labelledby="huddles-title">
      <h2 id="huddles-title">{HUDDLES_HEADING}</h2>
      <ul className="huddle-list">
        {huddles.map((h) => (
          <li key={h.huddleId}>
            <p className="review-decision">{huddleStatusLine(h)}</p>
            <p className="huddle-script">{h.script}</p>
            <p>
              <Link href={`/educator/alerts/${h.warningId}`}>{HUDDLE_OPEN}</Link>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
