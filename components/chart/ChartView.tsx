// Ticket A3 (REQ-FUNC-007, 009, 012, 013, 014). The patient chart a learner reads before the hand-off.
// It takes only the fields listed in ChartLineView. No line is highlighted or marked: before submission
// a highlight would be a hint (CLAUDE.md §6).
import { NotReviewedBadge } from '@/components/shared/NotReviewedBadge';
import { SyntheticBanner } from '@/components/shared/SyntheticBanner';
import type { ChartLineView } from '@/lib/scenarios';

/** REQ-FUNC-014 format: "FHIR R4 Observation/obs-k-31 | LOINC 2823-3". The LOINC part only when a code is stored. */
export function fhirBadgeText(fhirRef: string, loincCode: string | null): string {
  return loincCode ? `FHIR R4 ${fhirRef} | LOINC ${loincCode}` : `FHIR R4 ${fhirRef}`;
}

export function FhirBadge({ fhirRef, loincCode }: { fhirRef: string; loincCode: string | null }) {
  return <span className="fhir-badge">{fhirBadgeText(fhirRef, loincCode)}</span>;
}

/** The one visible number of a line: "#1" to "#20" (REQ-FUNC-013). */
export const lineNumberLabel = (lineNo: number): string => `#${lineNo}`;

export function ChartLine({ line }: { line: ChartLineView }) {
  return (
    <li className="chart-line">
      <span className="chart-line__number">{lineNumberLabel(line.lineNo)}</span>
      <span className="chart-line__label">
        <span className="chart-line__section">{line.section}</span>
        <span>{line.label}</span>
      </span>
      <span className="chart-line__value">
        <span>{line.value}</span>
        {line.fhirRef ? <FhirBadge fhirRef={line.fhirRef} loincCode={line.loincCode} /> : null}
      </span>
    </li>
  );
}

export function ChartView({ patientName, lines }: { patientName: string; lines: readonly ChartLineView[] }) {
  return (
    <section className="chart-preview" aria-labelledby="chart-title">
      <SyntheticBanner />
      <header className="surface chart-header">
        <div>
          <p className="eyebrow">Patient chart</p>
          <h2 id="chart-title">{patientName}</h2>
        </div>
        <NotReviewedBadge />
      </header>
      {/* A plain list: the only numbering is the "#n" text in each line. */}
      <ul className="chart-lines">
        {lines.map((line) => (
          <ChartLine key={line.lineNo} line={line} />
        ))}
      </ul>
    </section>
  );
}
