// Ticket A3 (REQ-FUNC-011, 012, 013, 014). One approved scenario of the learner's own unit and its chart.
// readScenarioChart applies the learner, notice and unit checks; a malformed id, an unknown id, another
// unit's scenario and an unapproved scenario are all a 404.
// Ticket A5 (REQ-FUNC-018, 019, 021, 037): the hand-off panel. The page passes it the caller's open
// attempt id and the caller's own profile id (the key for drafts kept in the browser), nothing else.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChartView } from '@/components/chart/ChartView';
import { HandoffPanel } from '@/components/handoff/HandoffPanel';
import { READ_THE_CHART } from '@/components/learner/labels';
import { readOpenAttempt } from '@/lib/attempts';
import { db } from '@/lib/db';
import { requirePageSession } from '@/lib/page-session';
import { readScenarioChart } from '@/lib/scenarios';

export const metadata = { title: 'Scenario — ShiftReady' };
export const dynamic = 'force-dynamic';

export default async function ScenarioPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageSession('learner');
  const { id } = await params;
  const read = await readScenarioChart(db(), session, id);
  if (read.status === 'not_found') notFound();
  const { chart } = read;
  const openAttemptId = chart.type === 'handoff' ? await readOpenAttempt(db(), session, chart.id) : null;
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">{chart.unitName}</p>
        <h1>{chart.title}</h1>
        <p>{READ_THE_CHART}</p>
      </header>
      {/* UI only (no ticket): on a wide screen the hand-off sits beside the chart and stays in view. */}
      {chart.type === 'handoff' ? (
        <a className="jump-handoff" href="#handoff-title">
          Go to hand-off
        </a>
      ) : null}
      <div className="chart-workspace">
        <ChartView patientName={chart.patientName} lines={chart.lines} />
        <section className="surface detail-section handoff-composer" aria-labelledby="handoff-title">
          <h2 id="handoff-title">Hand-off</h2>
          {chart.type === 'handoff' ? <HandoffPanel scenarioId={chart.id} profileId={session.profileId} openAttemptId={openAttemptId} /> : null}
        </section>
      </div>
      <p className="page-actions">
        <Link href="/learn">Back to scenarios</Link> · <Link href="/limitations">Limits and assumptions</Link>
      </p>
    </main>
  );
}
