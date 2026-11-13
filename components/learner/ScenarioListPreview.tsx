import { NotReviewedBadge } from '@/components/shared/NotReviewedBadge';

export type ScenarioSummary = {
  id: string;
  title: string;
  patientLabel: string;
  setting: string;
};

export function ScenarioListPreview({ scenarios }: { scenarios: readonly ScenarioSummary[] }) {
  return (
    <section className="scenario-preview" aria-labelledby="scenario-list-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Practice library</p>
          <h2 id="scenario-list-title">Scenarios</h2>
        </div>
      </div>
      <div className="scenario-grid">
        {scenarios.map((scenario, index) => (
          <article className="surface scenario-card" key={scenario.id}>
            <div className="scenario-card__number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</div>
            <div>
              <NotReviewedBadge />
              <h3>{scenario.title}</h3>
              <p>{scenario.patientLabel}</p>
              <p className="muted-text">{scenario.setting}</p>
            </div>
            <button className="button button--secondary" type="button">View scenario</button>
          </article>
        ))}
      </div>
    </section>
  );
}
