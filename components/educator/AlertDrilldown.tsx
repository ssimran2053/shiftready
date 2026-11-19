// Ticket E5 (REQ-FUNC-085, 086, 090, 125). Presentational: one stored snapshot from readWarningDetail.
// Shows why the level was reached: signals, unit, time window, baseline, threshold and assumptions.
// Ticket E6: an Alert shows the huddle editor; any other level says a huddle is drafted only from an Alert.
import Link from 'next/link';
import { StateIcon } from '@/components/ui/StateIcon';
import { WarningLabels } from './EducatorDashboard';
import { HuddleEditor } from './HuddleEditor';
import { IncidentChart } from './IncidentChart';
import { FAMILY_LABEL, GROUP_TOO_SMALL } from '@/lib/warning/display';
import { HUDDLE_NOT_ALERT, type EducatorHuddle } from '@/lib/huddle-shared';
import type { WarningDetail } from '@/lib/warning/load';
import {
  aboutPercent,
  BLOCKED_COUNTS_AS_MISS,
  CUE_NAMES_NOTE,
  formatDay,
  formatInstant,
  LEVEL_ICON,
  LEVEL_LABEL,
  NO_APPLICABLE_KEY,
  num,
  SIGNAL_STATE_LABEL,
} from './labels';

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** `huddle` and `isGuest` come from the page (E6). Without them the section is read-only text. */
export function AlertDrilldown({ detail, huddle = null, isGuest = false, demoAccount = false }: { detail: WarningDetail; huddle?: EducatorHuddle | null; isGuest?: boolean; demoAccount?: boolean }) {
  const t = detail.thresholds;
  const ev = detail.evidence;
  const level = ev?.family.level ?? null;
  const name = ev?.family.label ?? FAMILY_LABEL[detail.cueFamily];

  return (
    <section className="drilldown-preview" aria-labelledby="alert-detail-title">
      <header className={`warning-banner warning-banner--${level ?? 'none'}`}>
        <StateIcon name={level ? LEVEL_ICON[level] : 'info'} />
        <div>
          <p className="eyebrow">{detail.unitName} · Early warning evidence</p>
          <h2 id="alert-detail-title">{level ? `${name}: ${LEVEL_LABEL[level]}` : name}</h2>
          {ev?.bannerText ? <p>{ev.bannerText}</p> : null}
        </div>
      </header>

      <WarningLabels syntheticLabel={detail.syntheticLabel} asOf={detail.asOf} timezone={detail.timezone} isDemoDate={detail.isDemoDate} disclaimer={detail.disclaimer} />

      {detail.missingFeedsNotice ? (
        <p className="surface detail-section status-with-icon" role="status">
          <StateIcon name="info" />
          {detail.missingFeedsNotice}
        </p>
      ) : null}

      {!ev ? (
        <p className="surface detail-section detail-callout status-with-icon" role="status">
          <StateIcon name="group" />
          {detail.suppression === 'group_below_minimum' ? GROUP_TOO_SMALL : NO_APPLICABLE_KEY}
        </p>
      ) : (
        <>
          <section className="surface detail-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Two signals</p>
                <h3>Why this level</h3>
              </div>
              <span className="group-label status-with-icon">
                <StateIcon name="group" />
                Group data only
              </span>
            </div>
            <p>
              Alert needs both signals above threshold within {num(t.ALERT_PAIRING_DAYS!)} days. One signal alone is Watch.
            </p>
            <div className="signal-grid">
              <article className="signal-card">
                <h4>Signal A: practice results</h4>
                <p className="status-with-icon">
                  <StateIcon name={ev.family.signalA.state === 'fires' ? 'alert' : 'info'} />
                  {SIGNAL_STATE_LABEL[ev.family.signalA.state]}
                </p>
                <p>
                  Window: the {num(t.CVI_WINDOW_DAYS!)} days ending {formatInstant(detail.asOf, detail.timezone)}. Each learner&apos;s latest
                  submitted hand-off counts once.
                </p>
                {ev.family.signalA.cues.length === 0 ? <p>No critical cue is scored for this family.</p> : null}
                {ev.family.signalA.cues.length > 0 && detail.cueNames ? <p className="muted-text">{CUE_NAMES_NOTE}</p> : null}
                {ev.family.signalA.cues.map((c, i) => {
                  const named = detail.cueNames?.[c.cueItemId];
                  const title = named?.label ?? `Critical cue ${i + 1}`;
                  return (
                  <dl className="metric-list" key={c.cueItemId} aria-label={title}>
                    <Metric label={title} value={c.shown ? (c.fires ? 'Above threshold' : 'Not above threshold') : c.note} />
                    {named?.dependsOn ? <Metric label="Depends on" value={`${named.dependsOn}. ${BLOCKED_COUNTS_AS_MISS}`} /> : null}
                    {c.shown ? (
                      <>
                        <Metric label="Active learners" value={String(c.activeLearners)} />
                        <Metric label="Missed" value={aboutPercent(c.missedPercent)} />
                        <Metric label="Partly covered" value={aboutPercent(c.partialPercent)} />
                        <Metric label="Weighted miss index (CVI)" value={`${num(c.cvi)} (threshold: above ${num(t.CVI_THRESHOLD!)})`} />
                        <Metric label="Left out, waiting for review" value={String(c.excludedPendingReview)} />
                      </>
                    ) : null}
                  </dl>
                  );
                })}
              </article>

              <article className="signal-card">
                <h4>Signal B: incident reports</h4>
                <p className="status-with-icon">
                  <StateIcon name={ev.signalB.state === 'fires' ? 'alert' : 'info'} />
                  {SIGNAL_STATE_LABEL[ev.signalB.state]}
                </p>
                <p>
                  Window: the unit week starting {formatDay(ev.signalB.weekStart, detail.timezone)}, through the date above, compared with
                  the {num(t.INCIDENT_BASELINE_WEEKS!)} weeks before it. Counts: {ev.family.signalB.description}.
                </p>
                <IncidentChart evidence={ev.signalB} timezone={detail.timezone} />
                <dl className="metric-list">
                  <Metric label="This week" value={String(ev.signalB.count)} />
                  {ev.signalB.baselineMean !== null && ev.signalB.baselineSd !== null && ev.signalB.threshold !== null ? (
                    <>
                      <Metric label="Baseline weeks, oldest first" value={ev.signalB.baselineWeeklyCounts.join(', ')} />
                      <Metric label="Baseline weekly mean" value={num(ev.signalB.baselineMean)} />
                      <Metric label="Baseline SD" value={num(ev.signalB.baselineSd)} />
                      <Metric label="Threshold" value={`above ${num(ev.signalB.threshold)}`} />
                    </>
                  ) : (
                    <Metric label="Baseline" value={SIGNAL_STATE_LABEL[ev.signalB.state]} />
                  )}
                </dl>
              </article>
            </div>
          </section>

          <section className="surface detail-section">
            <p className="eyebrow">Assumptions</p>
            <ul>
              <li>Rule version {detail.ruleVersion}. The figures on this page were stored when the rule ran and are not recomputed.</li>
              <li>
                Signal A: a missed critical cue is weighted {num(t.WEIGHT_CRITICAL!)}; the index must be above {num(t.CVI_THRESHOLD!)} with at
                least {num(t.MIN_GROUP_SIZE!)} active learners.
              </li>
              <li>
                Signal B: this week&apos;s count must be at least {num(t.INCIDENT_MIN_COUNT!)} and above the baseline mean plus{' '}
                {num(t.INCIDENT_SD_MULTIPLIER!)} SD, with the SD taken as at least {num(t.INCIDENT_MIN_SD!)}.
              </li>
              <li>A feed with no data for {num(t.FEED_STALE_DAYS!)} days counts as missing, and the level is then capped at Watch.</li>
              <li>Percentages are rounded. Groups under {num(t.MIN_GROUP_SIZE!)} active learners are not shown.</li>
              <li>All learners, patients and incident reports are synthetic. The clinical content is not clinically reviewed.</li>
            </ul>
            <p>
              <Link href="/limitations">Limits and assumptions</Link>
            </p>
          </section>

          <div className="recommendation-grid">
            <section className="surface detail-section">
              <p className="eyebrow">Recommendation</p>
              <p className="detail-callout">{ev.family.recommendation?.action ?? 'No action is recommended at this level.'}</p>
            </section>
            <section className="surface detail-section">
              <p className="eyebrow">Responsible role</p>
              <p className="detail-callout status-with-icon">
                <StateIcon name="group" />
                {ev.family.recommendation?.role ?? 'None at this level'}
              </p>
            </section>
          </div>

          <section className="surface detail-section">
            <p className="eyebrow">Huddle</p>
            {level === 'alert' ? <HuddleEditor warningId={detail.id} initial={huddle} isGuest={isGuest} demoAccount={demoAccount} /> : <p>{HUDDLE_NOT_ALERT}</p>}
          </section>
        </>
      )}

      <p className="page-actions">
        <Link href="/educator">Back to the dashboard</Link>
      </p>
    </section>
  );
}
