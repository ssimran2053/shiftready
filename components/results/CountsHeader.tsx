// Ticket B5 (REQ-FUNC-034, 067). Stored counts as plain numbers. Held items appear here as a count only.
import { FAKE_SCORING } from '@/components/handoff/labels';
import type { ResultCounts } from '@/lib/results';
import { COUNT_BLOCKED, COUNT_COVERED, COUNT_MISSED, COUNT_PARTIAL, headline, SOURCE_NOTE, UNDER_REVIEW, underReviewNote } from './labels';

export function CountsHeader({ counts, fake }: { counts: ResultCounts; fake: boolean }) {
  const rows: [string, number, string][] = [
    [COUNT_COVERED, counts.covered, 'covered'],
    [COUNT_PARTIAL, counts.partial, 'partial'],
    [COUNT_MISSED, counts.missed, 'missed'],
    [COUNT_BLOCKED, counts.blocked, 'neutral'],
    [UNDER_REVIEW, counts.underReview, 'neutral'],
  ];
  return (
    <section className="surface results-counts" aria-labelledby="results-headline">
      {fake ? <p className="message results-fake">{FAKE_SCORING}</p> : null}
      <h2 id="results-headline" className="results-headline">
        {headline(counts)}
      </h2>
      <dl className="results-count-list">
        {rows.map(([label, n, tone]) => (
          <div key={label} className={`results-count results-count--${tone}`}>
            <dt>{label}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      {counts.underReview > 0 ? <p className="results-review-note">{underReviewNote(counts.underReview)}</p> : null}
      <p className="muted-text results-source-note">{SOURCE_NOTE}</p>
    </section>
  );
}
