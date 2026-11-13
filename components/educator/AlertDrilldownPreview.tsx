import { StateIcon } from '@/components/ui/StateIcon';

export type AlertSignal = {
  label: string;
  weeks: string;
  baseline: string;
  threshold: string;
};

export function AlertDrilldownPreview({
  title,
  signals,
  recommendation,
  responsibleRole,
  huddleText,
}: {
  title: string;
  signals: readonly [AlertSignal, AlertSignal];
  recommendation: string;
  responsibleRole: string;
  huddleText: string;
}) {
  return (
    <section className="drilldown-preview" aria-labelledby="alert-detail-title">
      <header className="warning-banner warning-banner--alert">
        <StateIcon name="alert" />
        <div>
          <p className="eyebrow">Alert drill-down</p>
          <h2 id="alert-detail-title">{title}</h2>
        </div>
      </header>

      <section className="surface detail-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Two signals</p>
            <h3>Why it fired</h3>
          </div>
        </div>
        <div className="signal-grid">
          {signals.map((signal) => (
            <article className="signal-card" key={signal.label}>
              <h4>{signal.label}</h4>
              <dl className="metric-list">
                <div><dt>Weeks</dt><dd>{signal.weeks}</dd></div>
                <div><dt>Baseline</dt><dd>{signal.baseline}</dd></div>
                <div><dt>Threshold</dt><dd>{signal.threshold}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <div className="recommendation-grid">
        <section className="surface detail-section">
          <p className="eyebrow">Recommendation</p>
          <p className="detail-callout">{recommendation}</p>
        </section>
        <section className="surface detail-section">
          <p className="eyebrow">Responsible role</p>
          <p className="detail-callout status-with-icon"><StateIcon name="group" />{responsibleRole}</p>
        </section>
      </div>

      <section className="surface huddle-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">110 words maximum</p>
            <h3>Huddle text</h3>
          </div>
        </div>
        <textarea className="huddle-textarea" rows={6} defaultValue={huddleText} aria-label="Huddle text" />
        <div className="button-row">
          <button className="button button--secondary" type="button">Edit</button>
          <button className="button button--primary" type="button">Approve</button>
        </div>
      </section>
    </section>
  );
}
