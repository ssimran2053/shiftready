// G3: score replay against hidden truth. Definitions from SDD §11.

import type { CueFamily } from '@/lib/warning/types';
import type { Timeline, Truth } from './generate';
import type { WeekResult } from './replay';

export const WARMUP_WEEKS = 8;

export type Episode = { family: CueFamily; startWeek: number; endWeek: number };

/** Consecutive Alert weeks in one family form one episode. */
export function alertEpisodes(weeks: WeekResult[]): Episode[] {
  const eps: Episode[] = [];
  const open = new Map<CueFamily, Episode>();
  for (const { week, result } of weeks) {
    for (const f of result.families) {
      const cur = open.get(f.cueFamily);
      if (f.level === 'alert') {
        if (cur && cur.endWeek === week - 1) cur.endWeek = week;
        else {
          const e = { family: f.cueFamily, startWeek: week, endWeek: week };
          eps.push(e);
          open.set(f.cueFamily, e);
        }
      }
    }
  }
  return eps;
}

export type TimelineScore = {
  id: string;
  kind: Truth['kind'];
  episodes: Episode[];
  detected: boolean;
  firstTrueAlertWeek: number | null;
  leadTimeWeeks: number | null;
  truePositiveEpisodes: number;
  falseEpisodes: number;
  /** Of the false episodes: same injected family, starting in or after the severe-event week (problem still ongoing). */
  postEventSameProblemEpisodes: number;
  /** Of the false episodes: same injected family, alerting in the event week itself (detected, but zero lead time). */
  eventWeekEpisodes: number;
  /** Weeks with any Alert, after the warm-up. Used for the control false-alarm rate. */
  alertWeeksAfterWarmup: number;
  alertWeeksAll: number;
};

export function scoreTimeline(weeks: WeekResult[], truth: Truth): TimelineScore {
  const episodes = alertEpisodes(weeks);
  let tp = 0;
  let fp = 0;
  let postEvent = 0;
  let eventWeek = 0;
  let first: number | null = null;
  for (const e of episodes) {
    if (truth.kind === 'injected' && e.family === truth.family) {
      if (e.startWeek === truth.eventWeek) eventWeek++;
      else if (e.startWeek > truth.eventWeek!) postEvent++;
    }
    // True positive: the injected family alerts after onset and before the severe event week.
    const isTrue =
      truth.kind === 'injected' &&
      e.family === truth.family &&
      e.startWeek >= truth.onsetWeek! &&
      e.startWeek < truth.eventWeek!;
    if (isTrue) {
      tp++;
      if (first === null || e.startWeek < first) first = e.startWeek;
    } else fp++;
  }
  const alertWeeks = new Set<number>();
  for (const w of weeks) if (w.result.families.some((f) => f.level === 'alert')) alertWeeks.add(w.week);
  const detected = first !== null;
  return {
    id: truth.id,
    kind: truth.kind,
    episodes,
    detected,
    firstTrueAlertWeek: first,
    leadTimeWeeks: detected ? truth.eventWeek! - first! : null,
    truePositiveEpisodes: detected ? 1 : 0, // repeat Alerts in one problem count once
    falseEpisodes: fp, // repeat episodes of the true problem inside its window count as neither TP nor FP
    postEventSameProblemEpisodes: postEvent,
    eventWeekEpisodes: eventWeek,
    alertWeeksAfterWarmup: [...alertWeeks].filter((w) => w > WARMUP_WEEKS).length,
    alertWeeksAll: alertWeeks.size,
  };
}

export type ModeMetrics = {
  sensitivity: { detected: number; injected: number; value: number };
  ppv: { truePositive: number; allAlerts: number; value: number | null };
  falseAlarms: {
    controlAlertWeeks: number;
    eligibleControlWeeks: number;
    per26ControlUnitWeeks: number;
    controlAlertWeeksRaw: number;
    rawControlWeeks: number;
    per26Raw: number;
  };
  leadTimeWeeks: { median: number | null; min: number | null; max: number | null; values: number[] };
  totalAlertEpisodes: number;
  /** Secondary breakdown of false episodes; the strict spec metrics above are the headline. */
  falseBreakdown: {
    controlEpisodes: number;
    injectedOtherFamilyOrPreOnset: number;
    eventWeekSameProblem: number;
    postEventSameProblem: number;
  };
  /** Injected units where the rule alerted for the right family by the event week (lead time ≥ 0). */
  detectedByEventWeek: number;
};

export function aggregate(scores: TimelineScore[], weeksPerTimeline: number): ModeMetrics {
  const injected = scores.filter((s) => s.kind === 'injected');
  const controls = scores.filter((s) => s.kind === 'control');
  const detected = injected.filter((s) => s.detected).length;
  const tp = injected.reduce((a, s) => a + s.truePositiveEpisodes, 0);
  const all = scores.reduce((a, s) => a + s.truePositiveEpisodes + s.falseEpisodes, 0);
  const eligible = controls.length * (weeksPerTimeline - WARMUP_WEEKS);
  const raw = controls.length * weeksPerTimeline;
  const ctrlAfter = controls.reduce((a, s) => a + s.alertWeeksAfterWarmup, 0);
  const ctrlAll = controls.reduce((a, s) => a + s.alertWeeksAll, 0);
  const leads = injected.map((s) => s.leadTimeWeeks).filter((x): x is number => x !== null).sort((a, b) => a - b);
  return {
    sensitivity: { detected, injected: injected.length, value: injected.length ? detected / injected.length : 0 },
    ppv: { truePositive: tp, allAlerts: all, value: all ? tp / all : null },
    falseAlarms: {
      controlAlertWeeks: ctrlAfter,
      eligibleControlWeeks: eligible,
      per26ControlUnitWeeks: eligible ? (ctrlAfter / eligible) * 26 : 0,
      controlAlertWeeksRaw: ctrlAll,
      rawControlWeeks: raw,
      per26Raw: raw ? (ctrlAll / raw) * 26 : 0,
    },
    leadTimeWeeks: {
      median: leads.length ? median(leads) : null,
      min: leads[0] ?? null,
      max: leads.at(-1) ?? null,
      values: leads,
    },
    totalAlertEpisodes: all,
    falseBreakdown: {
      controlEpisodes: controls.reduce((a, s) => a + s.falseEpisodes, 0),
      injectedOtherFamilyOrPreOnset: injected.reduce((a, s) => a + s.falseEpisodes - s.postEventSameProblemEpisodes - s.eventWeekEpisodes, 0),
      eventWeekSameProblem: injected.reduce((a, s) => a + s.eventWeekEpisodes, 0),
      postEventSameProblem: injected.reduce((a, s) => a + s.postEventSameProblemEpisodes, 0),
    },
    detectedByEventWeek: injected.filter((s) => s.detected || s.eventWeekEpisodes > 0).length,
  };
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function dataLatencyHours(timelines: Timeline[]): { medianHours: number; maxHours: number } {
  const lat = timelines.flatMap((t) => t.incidents.map((i) => (i.reportedAt - i.occurredAt) / 3_600_000));
  return { medianHours: lat.length ? median(lat) : 0, maxHours: lat.length ? Math.max(...lat) : 0 };
}
