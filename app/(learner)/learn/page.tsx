// Ticket A3 (REQ-FUNC-010, 011). Approved scenarios of the learner's own unit. Read-only.
// The unit comes from the session, never from the request.
// Ticket B5 (C18): RecentAttempts lists only the caller's own submitted hand-offs, by the neutral title.
import Link from 'next/link';
import { RecentAttempts } from '@/components/learner/RecentAttempts';
import { ScenarioList } from '@/components/learner/ScenarioList';
import { db } from '@/lib/db';
import { requirePageSession } from '@/lib/page-session';
import { listOwnAttempts } from '@/lib/results';
import { listScenarios } from '@/lib/scenarios';

export const metadata = { title: 'Learner — ShiftReady' };
export const dynamic = 'force-dynamic';

export default async function LearnPage() {
  const session = await requirePageSession('learner');
  const { unitName, scenarios } = await listScenarios(db(), session);
  const attempts = await listOwnAttempts(db(), session);
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">{unitName}</p>
        <h1>Learner practice</h1>
        <p>
          {session.isGuest
            ? `You are signed in as a guest learner on ${unitName} (synthetic unit).`
            : `You are signed in as a learner on ${unitName} (synthetic unit).`}
        </p>
      </header>
      <ScenarioList unitName={unitName} scenarios={scenarios} />
      <RecentAttempts attempts={attempts} />
      <p className="page-actions">
        <Link href="/limitations">Limits and assumptions</Link> · <Link href="/login">Back to sign-in</Link>
      </p>
    </main>
  );
}
