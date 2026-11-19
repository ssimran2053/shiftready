// Ticket A3 (REQ-FUNC-010, 011). Approved scenarios of the learner's own unit. Read-only.
// The unit comes from the session, never from the request.
// Ticket E6 (F098): UnitHuddles shows only approved unit huddles; a guest educator's private huddle is never listed.
// Ticket B5 (C18): RecentAttempts lists only the caller's own submitted hand-offs, by the neutral title.
import Link from 'next/link';
import { RecentAttempts } from '@/components/learner/RecentAttempts';
import { ScenarioList } from '@/components/learner/ScenarioList';
import { UnitHuddles } from '@/components/learner/UnitHuddles';
import { db } from '@/lib/db';
import { listLearnerHuddles } from '@/lib/huddle';
import { requirePageSession } from '@/lib/page-session';
import { listOwnAttempts } from '@/lib/results';
import { listScenarios } from '@/lib/scenarios';

export const metadata = { title: 'Learner — ShiftReady' };
export const dynamic = 'force-dynamic';

export default async function LearnPage() {
  const session = await requirePageSession('learner');
  const { unitName, scenarios } = await listScenarios(db(), session);
  const attempts = await listOwnAttempts(db(), session);
  const huddles = await listLearnerHuddles(db(), session);
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">{unitName}</p>
        <h1>Learner practice</h1>
        <p>
          {session.username
            ? `You are signed in as ${session.username} (demo account), a learner on ${unitName} (synthetic unit).`
            : session.isGuest
            ? `You are signed in as a guest learner on ${unitName} (synthetic unit).`
            : `You are signed in as a learner on ${unitName} (synthetic unit).`}
        </p>
      </header>
      {/* UI only (no ticket): the three steps of a practice session, beside the list on a wide screen. */}
      <div className="practice-layout">
        <ScenarioList unitName={unitName} scenarios={scenarios} />
        <aside className="surface practice-guide" aria-labelledby="practice-guide-title">
          <h2 id="practice-guide-title">Your practice session</h2>
          <ol className="practice-steps">
            <li>
              <strong>Read the chart</strong>
              <span>Open a scenario and review the patient information.</span>
            </li>
            <li>
              <strong>Give your hand-off</strong>
              <span>Write what you would tell the incoming nurse.</span>
            </li>
            <li>
              <strong>Review your feedback</strong>
              <span>When a result is ready, open it from your submitted hand-offs on this page.</span>
            </li>
          </ol>
        </aside>
      </div>
      <UnitHuddles huddles={huddles} />
      <RecentAttempts attempts={attempts} />
      <p className="page-actions">
        <Link href="/limitations">Limits and assumptions</Link> · <Link href="/login">Back to sign-in</Link>
      </p>
    </main>
  );
}
