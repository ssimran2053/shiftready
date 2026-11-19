// Ticket B6 (REQ-FUNC-068, 069). The educator's review queue for their own unit: seeded synthetic items only.
// The unit comes from the session, never from the request. Decisions are saved through /api/educator/reviews.
import Link from 'next/link';
import { ReviewQueue } from '@/components/educator/ReviewQueue';
import { NotReviewedBadge } from '@/components/shared/NotReviewedBadge';
import { SyntheticBanner } from '@/components/shared/SyntheticBanner';
import { db } from '@/lib/db';
import { requirePageSession } from '@/lib/page-session';
import { readReviewQueue } from '@/lib/reviews';

export const metadata = { title: 'Review queue — ShiftReady' };
export const dynamic = 'force-dynamic';

export default async function ReviewQueuePage() {
  const session = await requirePageSession('educator');
  const queue = await readReviewQueue(db(), session);
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">Training oversight</p>
        <h1>Educator review</h1>
        <p>Confirm a scored item, or override it with a note.</p>
      </header>
      <SyntheticBanner />
      <NotReviewedBadge />
      <ReviewQueue items={queue.items} reviewed={queue.reviewed} isGuest={session.isGuest} demoAccount={!!session.username} />
      <p className="page-actions">
        <Link href="/educator">Back to the dashboard</Link> · <Link href="/limitations">Limits and assumptions</Link>
      </p>
    </main>
  );
}
