// G2: week-by-week replay with missing-data modes. Source: SDD §11 (REQ-FUNC-102, 103, 104).
// Replay sees only a Timeline (observable data). It never receives Truth.

import { evaluateUnitWarning } from '@/lib/warning/evaluate';
import { CUE_FAMILIES, type CueFamily, type UnitWarningInputs, type UnitWarningResult } from '@/lib/warning/types';
import { rng, type Timeline } from './generate';

export type MissingMode = 'full' | 'drop10' | 'drop30' | 'signalB_outage';
export const MODES: MissingMode[] = ['full', 'drop10', 'drop30', 'signalB_outage'];

export type WeekResult = { week: number; asOf: number; result: UnitWarningResult };

/** Remove inputs for a missing-data mode. Deterministic for a given seed. */
export function applyMode(t: Timeline, mode: MissingMode, seed: number): Timeline & { incidentFeedDown: boolean } {
  if (mode === 'full') return { ...t, incidentFeedDown: false };
  if (mode === 'signalB_outage') return { ...t, incidents: [], incidentFeedDown: true };
  const frac = mode === 'drop10' ? 0.1 : 0.3;
  const r = rng(seed ^ hash(t.id + mode));
  return {
    ...t,
    attempts: t.attempts.filter(() => r.next() >= frac),
    incidents: t.incidents.filter(() => r.next() >= frac),
    incidentFeedDown: false,
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Evaluate at a fixed point near the end of each week (Sunday 18:00 local = 6 days 18 hours after start). */
export const EVAL_OFFSET_MS = (6 * 24 + 18) * 3_600_000;

export function replay(t: Timeline & { incidentFeedDown: boolean }, timezone: string): WeekResult[] {
  const out: WeekResult[] = [];
  const priorSignals: UnitWarningInputs['priorSignals'] = [];
  const priorBanners: UnitWarningInputs['priorBanners'] = [];
  for (let w = 1; w < t.weekStarts.length; w++) {
    const asOf = t.weekStarts[w - 1]! + EVAL_OFFSET_MS;
    const inputs = buildInputs(t, asOf, timezone, priorSignals, priorBanners);
    const result = evaluateUnitWarning(inputs, new Date(asOf));
    out.push({ week: w, asOf, result });
    for (const f of result.families) {
      const at = new Date(asOf).toISOString();
      if (f.signalA.state === 'fires') priorSignals.push({ cueFamily: f.cueFamily, signal: 'A', firedAt: at });
      if (f.signalB.state === 'fires') priorSignals.push({ cueFamily: f.cueFamily, signal: 'B', firedAt: at });
      if (f.banner) priorBanners.push({ cueFamily: f.cueFamily, level: 'alert', shownAt: at });
    }
  }
  return out;
}

/** Build rule inputs using only data known at asOf (REQ-FUNC-102). */
export function buildInputs(
  t: Timeline & { incidentFeedDown: boolean },
  asOf: number,
  timezone: string,
  priorSignals: UnitWarningInputs['priorSignals'],
  priorBanners: UnitWarningInputs['priorBanners'],
): UnitWarningInputs {
  const known = t.attempts.filter((a) => a.submittedAt <= asOf);
  const cues = CUE_FAMILIES.map((family: CueFamily) => ({
    cueItemId: `${family}-critical`,
    cueFamily: family,
    critical: true,
    latestByLearner: known
      .filter((a) => a.cueFamily === family)
      .map((a) => ({ pseudonymId: a.learner, submittedAt: new Date(a.submittedAt).toISOString(), verdict: a.verdict, pendingReview: false })),
  }));
  const simLast = known.reduce((m, a) => Math.max(m, a.submittedAt), -Infinity);
  return {
    unitId: t.id,
    cues,
    incidents: t.incidents
      .filter((i) => i.reportedAt <= asOf)
      .map((i) => ({ reportedAt: new Date(i.reportedAt).toISOString(), occurredAt: new Date(i.occurredAt).toISOString(), cueFamily: i.cueFamily })),
    timezone,
    feeds: {
      simulationLastAt: Number.isFinite(simLast) ? new Date(simLast).toISOString() : null,
      incident: t.incidentFeedDown
        ? { coverageStart: new Date(t.coverageStart).toISOString(), lastHeartbeatAt: null }
        : { coverageStart: new Date(t.coverageStart).toISOString(), lastHeartbeatAt: new Date(asOf - 3_600_000).toISOString() },
    },
    priorSignals: priorSignals.filter((p) => Date.parse(p.firedAt) < asOf),
    priorBanners: priorBanners.filter((b) => Date.parse(b.shownAt) < asOf),
  };
}
