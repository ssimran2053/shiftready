// Ticket E5 (REQ-FUNC-084, 086, 087, 089, 090, 125). Presentational: every value comes from the stored
// snapshot through lib/warning/load.ts and display.ts. Group-level data only: no names, no rankings.
import Link from 'next/link';
import { StateIcon } from '@/components/ui/StateIcon';
import { GROUP_TOO_SMALL, type FamilyView, type UnitWarningView } from '@/lib/warning/display';
import type { CueFamily } from '@/lib/warning/types';
import { aboutPercent, asOfLabel, LEVEL_ICON, LEVEL_LABEL, num, REVIEW_EVIDENCE, SIGNAL_STATE_LABEL } from './labels';

export type SuppressedCard = { unitName: string; note: string };

function practiceLine(f: FamilyView): string {
  const cues = f.signalA.cues;
  if (cues.length === 0) return 'Practice results: no critical cue is scored for this family.';
  const shown = cues.filter((c) => c.shown === true);
  const firing = shown.find((c) => c.fires) ?? shown[0];
  if (!firing) return `Practice results: ${GROUP_TOO_SMALL}`;
  return `Practice results: ${aboutPercent(firing.missedPercent)} of ${firing.activeLearners} active learners missed a critical cue in the practice window.`;
}

function incidentLine(f: FamilyView): string {
  const b = f.signalB;
  if (b.state === 'unavailable') return `Incident reports: ${SIGNAL_STATE_LABEL.unavailable.toLowerCase()}.`;
  if (b.baselineMean === null || b.threshold === null) return `Incident reports this week: ${b.thisWeek}. ${SIGNAL_STATE_LABEL.insufficient_baseline}.`;
  return `Incident reports this week: ${b.thisWeek} (baseline weekly mean ${num(b.baselineMean)}, threshold ${num(b.threshold)}).`;
}

export function EducatorDashboard({
  view,
  warningIds,
  timezone,
  isDemoDate,
  suppressedCard,
}: {
  view: UnitWarningView;
  warningIds: Readonly<Record<CueFamily, string>>;
  timezone: string;
  isDemoDate: boolean;
  suppressedCard: SuppressedCard | null;
}) {
  const family = (cf: CueFamily) => view.families.find((f) => f.cueFamily === cf)!;
  return (
    <section className="dashboard-preview" aria-labelledby="unit-warning-title">
      <WarningLabels syntheticLabel={view.syntheticLabel} asOf={view.asOf} timezone={timezone} isDemoDate={isDemoDate} disclaimer={view.disclaimer} />

      {view.missingFeedsNotice ? (
        <p className="surface detail-section status-with-icon" role="status">
          <StateIcon name="info" />
          {view.missingFeedsNotice}
        </p>
      ) : null}

      <h2 id="unit-warning-title">Unit Early Warning: {view.unitName}</h2>

      {view.banners.length === 0 ? (
        <div className="warning-banner warning-banner--none">
          <div className="warning-banner__icon" aria-hidden="true">
            <StateIcon name="none" />
          </div>
          <div>
            <p className="eyebrow">{view.unitName}</p>
            <h3>No Alert</h3>
            <p>No cue family has two signals above threshold at this date.</p>
          </div>
        </div>
      ) : (
        view.banners.map((b) => {
          const f = family(b.cueFamily);
          return (
            <div className="warning-banner warning-banner--alert" key={b.cueFamily}>
              <div className="warning-banner__icon" aria-hidden="true">
                <StateIcon name="alert" />
              </div>
              <div>
                <p className="eyebrow">
                  {view.unitName} · {f.label}
                </p>
                <h3>Alert</h3>
                <p>{b.text}</p>
                <p>{incidentLine(f)}</p>
                <p className="page-actions">
                  <Link className="button button--primary" href={`/educator/alerts/${warningIds[b.cueFamily]}`}>
                    {REVIEW_EVIDENCE}
                  </Link>
                </p>
              </div>
            </div>
          );
        })
      )}

      {view.overflowAlerts.length > 0 ? (
        <p role="status">More Alerts are in the list below: {view.overflowAlerts.map((cf) => family(cf).label).join(', ')}.</p>
      ) : null}

      <div className="section-heading">
        <div>
          <p className="eyebrow">Group-level view</p>
          <h2>Cue families</h2>
        </div>
        <span className="group-label status-with-icon">
          <StateIcon name="group" />
          Group data only
        </span>
      </div>

      <ul className="cue-family-list">
        {view.families.map((f) => (
          <li className="cue-family-card" key={f.cueFamily}>
            <div className={`level-marker level-marker--${f.level}`} aria-hidden="true">
              <StateIcon name={LEVEL_ICON[f.level]} />
            </div>
            <div className="cue-family-card__body">
              <h3>{f.label}</h3>
              <p>{practiceLine(f)}</p>
              <p>{incidentLine(f)}</p>
              {f.recommendation ? (
                <p>
                  {f.recommendation.role}: {f.recommendation.action}
                </p>
              ) : null}
              <p>
                <Link href={`/educator/alerts/${warningIds[f.cueFamily]}`} aria-label={`View details for ${f.label}`}>
                  View details
                </Link>
              </p>
            </div>
            <span className={`level-chip level-chip--${f.level} status-with-icon`}>
              <StateIcon name={LEVEL_ICON[f.level]} />
              {LEVEL_LABEL[f.level]}
            </span>
          </li>
        ))}
      </ul>

      {suppressedCard ? (
        <>
          <div className="section-heading">
            <div>
              <p className="eyebrow">Other demo unit</p>
              <h2>{suppressedCard.unitName}</h2>
            </div>
          </div>
          <p className="surface detail-section status-with-icon" data-suppressed-card="">
            <StateIcon name="group" />
            {suppressedCard.note}
          </p>
        </>
      ) : null}
    </section>
  );
}

/** The labels every early warning view carries: synthetic data, the fixed date (REQ-FUNC-125), and the REQ-FUNC-090 sentence. */
export function WarningLabels({
  syntheticLabel,
  asOf,
  timezone,
  isDemoDate,
  disclaimer,
}: {
  syntheticLabel: string;
  asOf: string;
  timezone: string;
  isDemoDate: boolean;
  disclaimer: string;
}) {
  return (
    <div className="surface detail-section" role="note">
      {syntheticLabel ? (
        <p className="status-with-icon">
          <StateIcon name="info" />
          {syntheticLabel}
        </p>
      ) : null}
      <p>{asOfLabel(asOf, timezone, isDemoDate)}</p>
      <p>
        <strong>{disclaimer}</strong>
      </p>
    </div>
  );
}

/**
 * The educator's own unit is withheld (REQ-FUNC-087): the labels and the fixed note, and nothing else.
 * No level, count, percentage, family or link is rendered.
 */
export function SuppressedUnit({
  view,
  timezone,
  isDemoDate,
  message,
}: {
  view: Pick<UnitWarningView, 'unitName' | 'asOf' | 'syntheticLabel' | 'disclaimer'>;
  timezone: string;
  isDemoDate: boolean;
  message: string;
}) {
  return (
    <section className="dashboard-preview" aria-label={`Unit Early Warning: ${view.unitName}`}>
      <WarningLabels syntheticLabel={view.syntheticLabel} asOf={view.asOf} timezone={timezone} isDemoDate={isDemoDate} disclaimer={view.disclaimer} />
      <WarningNotice title={view.unitName} message={message} />
    </section>
  );
}

/** Shown when the unit view itself is withheld (REQ-FUNC-087) or nothing is stored yet. */
export function WarningNotice({ title, message }: { title: string; message: string }) {
  return (
    <section className="surface detail-section" role="status" aria-label={title}>
      <p className="eyebrow">{title}</p>
      <p className="detail-callout status-with-icon">
        <StateIcon name="info" />
        {message}
      </p>
    </section>
  );
}
