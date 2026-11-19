// No ticket (UI only, ported from the Nov 13 frontend preview; shows figures E5 already shows, REQ-FUNC-085, 086).
// Presentational: the stored weekly incident counts of one snapshot as bars. Nothing is computed beyond the bar
// heights. No bars are drawn when the feed is missing or the baseline is incomplete: zero is never assumed.
import { weekKey, weekStartInstant } from '@/lib/warning/time';
import type { SignalBEvidence } from '@/lib/warning/load';
import { formatDay } from './labels';

export function IncidentChart({ evidence: b, timezone }: { evidence: SignalBEvidence; timezone: string }) {
  const complete = b.state !== 'unavailable' && b.baselineMean !== null && b.threshold !== null;
  if (!complete) {
    return (
      <div className="incident-chart incident-chart--empty">
        <p>Incident comparison unavailable</p>
        <p className="muted-text">
          {b.state === 'unavailable'
            ? 'The incident feed is missing or stale. Zero activity cannot be assumed.'
            : 'Not enough historical coverage to compare complete weeks.'}
        </p>
      </div>
    );
  }

  const key = weekKey(Date.parse(b.weekStart), timezone);
  const weeks = b.baselineWeeklyCounts.map((count, i) => ({
    count,
    label: `W${i + 1}`,
    date: formatDay(new Date(weekStartInstant(key - b.baselineWeeklyCounts.length + i, timezone)).toISOString(), timezone),
  }));
  const bars = [...weeks.map((w) => ({ ...w, current: false })), { count: b.count, label: 'Current', date: '', current: true }];
  const max = Math.max(1, ...bars.map((x) => x.count));

  return (
    <>
      <figure className="incident-chart" aria-label="Related incident report counts by week">
        <div className="incident-chart__bars">
          {bars.map((bar) => (
            <div className={`incident-chart__col${bar.current ? ' incident-chart__col--current' : ''}`} key={bar.label}>
              <div className="incident-chart__bar" style={{ height: `${(bar.count / max) * 100}%` }}>
                <span>{bar.count}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="incident-chart__labels" aria-hidden="true">
          {bars.map((bar) => (
            <span key={bar.label}>{bar.label}</span>
          ))}
        </div>
        <figcaption>
          Previous {weeks.length} complete weeks, then the current week. Counts are reports, not scores. The current week may be
          incomplete.
        </figcaption>
      </figure>
      <details className="incident-chart__table">
        <summary>See dates and report counts</summary>
        <table>
          <caption>Related reports by unit week; 0 means no reports counted.</caption>
          <thead>
            <tr>
              <th scope="col">Week starting</th>
              <th scope="col">Reports</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.label}>
                <th scope="row">{w.date}</th>
                <td>{w.count}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">{formatDay(b.weekStart, timezone)} (so far)</th>
              <td>{b.count}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </>
  );
}
