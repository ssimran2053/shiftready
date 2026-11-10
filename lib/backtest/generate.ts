// G1: synthetic unit timelines with hidden truth. Source: SDD §11, SRS §4.11 (REQ-FUNC-100, 101, 103).
// Truth is returned separately from the observable data so replay can't leak it into the rule.

import { CATEGORY_FAMILY, CUE_FAMILIES, type CueFamily, type IncidentCategory, type Verdict } from '@/lib/warning/types';
import { weekStartInstant } from '@/lib/warning/time';

export const GENERATOR_VERSION = 'bt-gen-1.0';

export type BacktestConfig = {
  seed: number;
  timelines: number; // 20
  injected: number; // 10
  weeks: number; // 26
  learners: number; // 12
  attemptProbability: number; // chance a learner practises in a given week
  baseMissRate: number; // ~0.30
  peakMissRate: number; // miss rate reached after the ramp
  baseIncidentsPerWeek: number; // ~1 per family
  peakIncidentsPerWeek: number;
  onsetWeekRange: [number, number]; // inclusive, 1-based week numbers
  rampWeeksRange: [number, number];
  eventDelayRange: [number, number]; // weeks after onset
  reportDelayHoursRange: [number, number];
  timezone: string;
  startWeekKey: number; // unit week key of week 1
};

export const DEFAULT_CONFIG: Omit<BacktestConfig, 'seed'> = {
  timelines: 20,
  injected: 10,
  weeks: 26,
  learners: 12,
  attemptProbability: 0.92,
  baseMissRate: 0.3,
  peakMissRate: 0.8,
  baseIncidentsPerWeek: 1,
  peakIncidentsPerWeek: 4,
  onsetWeekRange: [10, 18],
  rampWeeksRange: [3, 5],
  eventDelayRange: [2, 4],
  reportDelayHoursRange: [1, 72],
  timezone: 'America/Los_Angeles',
  startWeekKey: 2905, // week starting Mon 2025-09-01, chosen so the run is fully in the past
};

/** Small, fast, seedable PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    poisson: (lambda: number) => {
      const L = Math.exp(-lambda);
      let k = 0;
      let p = 1;
      do {
        k++;
        p *= next();
      } while (p > L);
      return k - 1;
    },
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!,
  };
}
export type Rng = ReturnType<typeof rng>;

export type Attempt = { learner: string; cueFamily: CueFamily; submittedAt: number; verdict: Verdict };
export type Incident = { cueFamily: CueFamily; category: IncidentCategory; occurredAt: number; reportedAt: number; severe: boolean };

export type Timeline = {
  id: string;
  /** Observable data only. */
  attempts: Attempt[];
  incidents: Incident[];
  coverageStart: number;
  weekStarts: number[]; // instant each week starts, index 0 = week 1
};

export type Truth = {
  id: string;
  kind: 'injected' | 'control';
  family: CueFamily | null;
  onsetWeek: number | null; // 1-based
  rampWeeks: number | null;
  eventWeek: number | null; // 1-based week of the simulated severe event
};

const CATEGORIES_BY_FAMILY: Record<CueFamily, IncidentCategory[]> = {
  deterioration_recognition: ['delayed_escalation', 'missed_lab_followup'],
  handoff_completeness: ['handoff_omission'],
  fall_safety: ['fall'],
  medication_safety: ['medication_event'],
};

export function generate(cfg: BacktestConfig): { timelines: Timeline[]; truth: Truth[] } {
  const r = rng(cfg.seed);
  const timelines: Timeline[] = [];
  const truth: Truth[] = [];
  const weekStarts = Array.from({ length: cfg.weeks + 1 }, (_, w) => weekStartInstant(cfg.startWeekKey + w, cfg.timezone));

  for (let t = 0; t < cfg.timelines; t++) {
    const id = `T${String(t + 1).padStart(2, '0')}`;
    const injected = t < cfg.injected;
    const family = injected ? r.pick(CUE_FAMILIES) : null;
    const onsetWeek = injected ? r.int(...cfg.onsetWeekRange) : null;
    const rampWeeks = injected ? r.int(...cfg.rampWeeksRange) : null;
    const eventWeek = injected ? Math.min(cfg.weeks, onsetWeek! + r.int(...cfg.eventDelayRange)) : null;

    // Rise from base to peak over the ramp, starting at onset. Returns 0..1.
    const intensity = (week: number) => {
      if (!injected || week < onsetWeek!) return 0;
      return Math.min(1, (week - onsetWeek! + 1) / rampWeeks!);
    };

    const attempts: Attempt[] = [];
    const incidents: Incident[] = [];
    for (let w = 1; w <= cfg.weeks; w++) {
      const start = weekStarts[w - 1]!;
      const span = weekStarts[w]! - start;
      for (const f of CUE_FAMILIES) {
        const k = f === family ? intensity(w) : 0;
        const missRate = cfg.baseMissRate + k * (cfg.peakMissRate - cfg.baseMissRate);
        for (let l = 0; l < cfg.learners; l++) {
          if (r.next() > cfg.attemptProbability) continue;
          const verdict: Verdict = r.next() < missRate ? 'missed' : r.next() < 0.15 ? 'partial' : 'covered';
          attempts.push({ learner: `${id}-L${l}`, cueFamily: f, submittedAt: start + Math.floor(r.next() * span), verdict });
        }
        const lambda = cfg.baseIncidentsPerWeek + k * (cfg.peakIncidentsPerWeek - cfg.baseIncidentsPerWeek);
        const n = r.poisson(lambda);
        for (let j = 0; j < n; j++) {
          const occurredAt = start + Math.floor(r.next() * span);
          const reportedAt = occurredAt + r.int(...cfg.reportDelayHoursRange) * 3_600_000;
          incidents.push({ cueFamily: f, category: r.pick(CATEGORIES_BY_FAMILY[f]), occurredAt, reportedAt, severe: false });
        }
        if (f === family && w === eventWeek) {
          const occurredAt = start + Math.floor(span / 2);
          incidents.push({ cueFamily: f, category: CATEGORIES_BY_FAMILY[f][0]!, occurredAt, reportedAt: occurredAt + 6 * 3_600_000, severe: true });
        }
      }
    }
    for (const inc of incidents) {
      if (CATEGORY_FAMILY[inc.category] !== inc.cueFamily) throw new Error('category/family mismatch');
    }
    timelines.push({ id, attempts, incidents, coverageStart: weekStarts[0]!, weekStarts });
    truth.push({ id, kind: injected ? 'injected' : 'control', family, onsetWeek, rampWeeks, eventWeek });
  }
  return { timelines, truth };
}
