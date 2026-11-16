// Ticket A3 (REQ-FUNC-011, 012, 013, 014). One approved scenario of the learner's own unit and its chart.
// readScenarioChart applies the learner, notice and unit checks; a malformed id, an unknown id, another
// unit's scenario and an unapproved scenario are all a 404. The hand-off panel is ticket A5.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChartView } from '@/components/chart/ChartView';
import { HANDOFF_NOT_AVAILABLE, READ_THE_CHART } from '@/components/learner/labels';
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
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">{chart.unitName}</p>
        <h1>{chart.title}</h1>
        <p>{READ_THE_CHART}</p>
      </header>
      <ChartView patientName={chart.patientName} lines={chart.lines} />
      <section className="surface" aria-labelledby="handoff-title">
        <h2 id="handoff-title">Hand-off</h2>
        <p>{HANDOFF_NOT_AVAILABLE}</p>
      </section>
      <p className="page-actions">
        <Link href="/learn">Back to scenarios</Link> · <Link href="/limitations">Limits and assumptions</Link>
      </p>
    </main>
  );
}
