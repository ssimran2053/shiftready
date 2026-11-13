import { StateIcon } from '@/components/ui/StateIcon';

export function ResultsPreview({
  covered,
  partial,
  missed,
}: {
  covered: number;
  partial: number;
  missed: number;
}) {
  const counts = [
    { label: 'Covered', value: covered, icon: 'none' as const, className: 'covered' },
    { label: 'Partial', value: partial, icon: 'watch' as const, className: 'partial' },
    { label: 'Missed', value: missed, icon: 'alert' as const, className: 'missed' },
  ];

  return (
    <section className="results-preview" aria-labelledby="results-title">
      <div className="page-heading">
        <p className="eyebrow">Practice results</p>
        <h2 id="results-title">Item counts</h2>
      </div>
      <dl className="results-grid">
        {counts.map((count) => (
          <div className={`result-card result-card--${count.className}`} key={count.label}>
            <dt className="status-with-icon"><StateIcon name={count.icon} />{count.label}</dt>
            <dd>{count.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
