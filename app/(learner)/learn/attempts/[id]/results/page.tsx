// Ticket B5 (REQ-FUNC-034, 035, 036, 067). The caller's own scored hand-off: counts, item feedback and the
// chart. readResults applies the learner, notice, unit and ownership checks; a malformed id, another
// learner's attempt, a seeded attempt and an attempt that is not submitted and scored are all a 404.
// Read-only: this page makes no model call and writes nothing.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { scenarioHref } from '@/components/learner/labels';
import { CexComments } from '@/components/results/CexComments';
import { CountsHeader } from '@/components/results/CountsHeader';
import { RESULTS_EYEBROW, START_NEW_ATTEMPT, SUBMITTED_TEXT_HEADING } from '@/components/results/labels';
import { ResultsBoard } from '@/components/results/ResultsBoard';
import { NotReviewedBadge } from '@/components/shared/NotReviewedBadge';
import { SyntheticBanner } from '@/components/shared/SyntheticBanner';
import { db } from '@/lib/db';
import { requirePageSession } from '@/lib/page-session';
import { readResults } from '@/lib/results';

export const metadata = { title: 'Results — ShiftReady' };
export const dynamic = 'force-dynamic';

export default async function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageSession('learner');
  const { id } = await params;
  const read = await readResults(db(), session, id);
  if (read.status === 'not_found') notFound();
  const { results } = read;
  return (
    <main className="page-shell app-shell results-page">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">
          {results.unitName} · {RESULTS_EYEBROW}
        </p>
        <h1>{results.title}</h1>
        <p>{results.patientName}</p>
      </header>
      <SyntheticBanner />
      <p>
        <NotReviewedBadge />
      </p>
      <CountsHeader counts={results.view.counts} fake={results.view.fake} />
      <ResultsBoard view={results.view} lines={results.lines}>
        <CexComments comments={results.view.cexComments} />
      </ResultsBoard>
      <section className="surface results-handoff" aria-labelledby="results-handoff-title">
        <h2 id="results-handoff-title">{SUBMITTED_TEXT_HEADING}</h2>
        <p className="handoff-locked-text">{results.transcript}</p>
      </section>
      <p className="page-actions">
        <Link href={scenarioHref(results.scenarioId)}>{START_NEW_ATTEMPT}</Link> · <Link href="/learn">Back to scenarios</Link> ·{' '}
        <Link href="/limitations">Limits and assumptions</Link>
      </p>
    </main>
  );
}
