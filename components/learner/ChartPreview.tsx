import { NotReviewedBadge } from '@/components/shared/NotReviewedBadge';
import { SyntheticBanner } from '@/components/shared/SyntheticBanner';

export type ChartLine = {
  label: string;
  value: string;
};

export function ChartPreview({
  patientLabel,
  lines,
}: {
  patientLabel: string;
  lines: readonly ChartLine[];
}) {
  return (
    <section className="chart-preview" aria-labelledby="chart-title">
      <SyntheticBanner />
      <header className="surface chart-header">
        <div>
          <p className="eyebrow">Patient chart</p>
          <h2 id="chart-title">{patientLabel}</h2>
        </div>
        <NotReviewedBadge />
      </header>
      <ol className="chart-lines">
        {lines.slice(0, 20).map((line) => (
          <li className="chart-line" key={`${line.label}-${line.value}`}>
            <span className="chart-line__label">{line.label}</span>
            <span>{line.value}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
