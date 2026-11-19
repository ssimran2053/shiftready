// Ticket A3 (REQ-FUNC-009, 010). The learner's scenario list. Takes only ScenarioSummary fields.
import Link from 'next/link';
import { NO_SCENARIOS, OPEN_CHART, scenarioHref } from '@/components/learner/labels';
import { NotReviewedBadge } from '@/components/shared/NotReviewedBadge';
import { SyntheticBanner } from '@/components/shared/SyntheticBanner';
import { StateIcon } from '@/components/ui/StateIcon';
import type { ScenarioSummary } from '@/lib/scenarios';

export function ScenarioList({ unitName, scenarios }: { unitName: string; scenarios: readonly ScenarioSummary[] }) {
  return (
    <section className="scenario-preview" aria-labelledby="scenario-list-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Practice library</p>
          <h2 id="scenario-list-title">Scenarios</h2>
        </div>
      </div>
      {/* Each card names a patient, so the banner belongs on this screen too (REQ-FUNC-007). */}
      {scenarios.length > 0 ? <SyntheticBanner /> : null}
      {scenarios.length === 0 ? (
        <p className="muted-text">{NO_SCENARIOS}</p>
      ) : (
        <div className="scenario-grid">
          {scenarios.map((scenario) => (
            <article className="surface scenario-card" key={scenario.id}>
              <div className="scenario-illustration" aria-hidden="true">
                <StateIcon name="chart" />
              </div>
              <div>
                <NotReviewedBadge />
                <h3>{scenario.title}</h3>
                <p>{scenario.patientName}</p>
                <p className="muted-text">{unitName}</p>
              </div>
              <Link className="button button--primary" href={scenarioHref(scenario.id)}>
                {OPEN_CHART}
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
