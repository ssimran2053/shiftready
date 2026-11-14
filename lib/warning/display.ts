// Display layer for the Unit Early Warning. Source: SDD §9.3, SRS REQ-FUNC-084 to 090, REQ-NONFUNC-016 to 018.
// Only aggregates leave this module: no learner IDs, names, or rankings (REQ-FUNC-089).

import { C } from '@/lib/config/constants';
import type { CueFamily, FamilyResult, UnitWarningResult, WarningLevel } from './types';

export const NOT_FOR_EMPLOYMENT = 'Not for employment, evaluation, or disciplinary use.';
export const GROUP_TOO_SMALL = 'Not shown: group too small';

export const FAMILY_LABEL: Readonly<Record<CueFamily, string>> = Object.freeze({
  deterioration_recognition: 'Recognizing deterioration',
  handoff_completeness: 'Hand-off completeness',
  fall_safety: 'Fall safety',
  medication_safety: 'Medication safety',
});

const SIGNAL_B_LABEL: Readonly<Record<CueFamily, string>> = Object.freeze({
  deterioration_recognition: 'delayed-escalation and missed-lab reports',
  handoff_completeness: 'hand-off omission reports',
  fall_safety: 'fall reports',
  medication_safety: 'medication event reports',
});

/** Round a 0-1 proportion to the nearest 5% with the "under 5%" and "over 95%" bands (REQ-FUNC-088). */
export function formatPercent(p: number): string {
  if (!Number.isFinite(p) || p < 0 || p > 1) throw new Error(`Proportion out of range: ${p}`);
  const pct = p * 100;
  if (pct < C.PERCENT_ROUNDING) return 'under 5%';
  if (pct > 100 - C.PERCENT_ROUNDING) return 'over 95%';
  return `${Math.round(pct / C.PERCENT_ROUNDING) * C.PERCENT_ROUNDING}%`;
}

export type CueView =
  // A hidden cue carries no count at all, not even the pending-review count (REQ-FUNC-087).
  | { cueItemId: string; shown: false; note: typeof GROUP_TOO_SMALL }
  | {
      cueItemId: string;
      shown: true;
      activeLearners: number;
      missedPercent: string;
      partialPercent: string;
      excludedPendingReview: number;
      cvi: number;
      fires: boolean;
    };

export type FamilyView = {
  cueFamily: CueFamily;
  label: string;
  level: WarningLevel;
  signalA: { state: FamilyResult['signalA']['state']; cues: CueView[] };
  signalB: {
    state: FamilyResult['signalB']['state'];
    description: string;
    thisWeek: number;
    baselineMean: number | null;
    threshold: number | null;
    weekStart: string;
  };
  recommendation: { role: string; action: string } | null;
};

export type BannerView = { cueFamily: CueFamily; text: string };

export type UnitWarningView = {
  unitId: string;
  unitName: string;
  asOf: string;
  ruleVersion: string;
  disclaimer: typeof NOT_FOR_EMPLOYMENT;
  syntheticLabel: string;
  missingFeedsNotice: string | null;
  banners: BannerView[]; // at most 2
  /** Alerts beyond the two-banner cap appear here instead (REQ-NONFUNC-018). */
  overflowAlerts: CueFamily[];
  families: FamilyView[];
};

const LEVEL_ORDER: Record<WarningLevel, number> = { alert: 0, watch: 1, none: 2 };

export function toView(r: UnitWarningResult, unitName: string, opts: { synthetic: boolean }): UnitWarningView {
  const families: FamilyView[] = r.families.map((f) => ({
    cueFamily: f.cueFamily,
    label: FAMILY_LABEL[f.cueFamily],
    level: f.level,
    signalA: {
      state: f.signalA.state,
      cues: f.signalA.cues.map((c): CueView =>
        c.belowMinGroup || c.cvi === null
          ? { cueItemId: c.cueItemId, shown: false, note: GROUP_TOO_SMALL }
          : {
              cueItemId: c.cueItemId,
              shown: true,
              activeLearners: c.active,
              missedPercent: formatPercent(c.misses / c.active),
              partialPercent: formatPercent(c.partials / c.active),
              excludedPendingReview: c.excludedPendingReview,
              cvi: Math.round(c.cvi * 100) / 100,
              fires: c.fires,
            },
      ),
    },
    signalB: {
      state: f.signalB.state,
      description: SIGNAL_B_LABEL[f.cueFamily],
      thisWeek: f.signalB.count,
      baselineMean: f.signalB.baselineMean,
      threshold: f.signalB.threshold,
      weekStart: f.signalB.weekStart,
    },
    // REQ-FUNC-086: name the responsible role and a proportionate action.
    recommendation:
      f.level === 'alert'
        ? { role: 'Unit nurse educator', action: 'Review the evidence, then run a pre-shift huddle on this cue.' }
        : f.level === 'watch'
          ? { role: 'Unit nurse educator', action: 'Keep watching. No action needed unless a second signal appears.' }
          : null,
  }));
  families.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);

  const alerting = r.families.filter((f) => f.banner);
  const bannerFamilies = alerting.slice(0, 2);
  const banners = bannerFamilies.map((f) => ({ cueFamily: f.cueFamily, text: bannerText(f, unitName, opts.synthetic) }));
  const overflowAlerts = alerting.slice(2).map((f) => f.cueFamily);

  const missing = r.missingFeeds.map((m) => (m === 'simulation' ? 'simulation practice results' : 'incident reports'));
  return {
    unitId: r.unitId,
    unitName,
    asOf: r.asOf,
    ruleVersion: r.ruleVersion,
    disclaimer: NOT_FOR_EMPLOYMENT,
    syntheticLabel: opts.synthetic ? 'Synthetic data. Not real patients, staff, or incidents.' : '',
    missingFeedsNotice: missing.length
      ? `Missing or stale feed: ${missing.join(' and ')}. Alerts are paused; the most this view can show is Watch.`
      : null,
    banners,
    overflowAlerts,
    families,
  };
}

function bannerText(f: FamilyResult, unitName: string, synthetic: boolean): string {
  // Highest-miss displayable cue drives the percentage.
  const shown = f.signalA.cues.filter((c) => !c.belowMinGroup && c.active > 0);
  const top = shown.sort((a, b) => b.misses / b.active - a.misses / a.active)[0];
  const pct = top ? formatPercent(top.misses / top.active) : null;
  const where = synthetic ? `${unitName}, synthetic data` : unitName;
  const cue = `a critical ${FAMILY_LABEL[f.cueFamily].toLowerCase()} cue`;
  const recent = `in the past ${C.ALERT_PAIRING_DAYS} days`;
  // An Alert can pair a signal firing now with one that fired earlier in the pairing window (REQ-FUNC-082).
  // The earlier one is described in the past tense and without today's numbers.
  const first =
    f.signalA.state !== 'fires'
      ? `the miss rate for ${cue} was above the threshold ${recent}`
      : pct
        ? `about ${pct} of new nurses missed ${cue} this week`
        : `new nurses missed ${cue} this week`;
  const second =
    f.signalB.state === 'fires'
      ? `${SIGNAL_B_LABEL[f.cueFamily]} are above baseline`
      : `${SIGNAL_B_LABEL[f.cueFamily]} were above baseline ${recent}`;
  return `Unit Alert (${where}): ${first}, and ${second}.`;
}
