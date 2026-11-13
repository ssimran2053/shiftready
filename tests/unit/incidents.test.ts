// E1: seeded incident generator. REQ-FUNC-070, 071, 073, 074; demo values from 06a §7.
// Thresholds are asserted on the output of the existing rule (evaluateUnitWarning), never recomputed here.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { C } from '@/lib/config/constants';
import { GROUP_TOO_SMALL, toView } from '@/lib/warning/display';
import { evaluateUnitWarning } from '@/lib/warning/evaluate';
import { CATEGORY_FAMILY, CUE_FAMILIES, type CueFamily, type UnitWarningInputs, type Verdict } from '@/lib/warning/types';
import { generateIncidents, loadPlan, validatePlan, weeklyCounts, type IncidentPlan, type UnitIncidents } from '@/scripts/incidents';

// 06a §7 and SDD §4: the fixed demo evaluation instant.
const DEMO_AS_OF = new Date('2026-11-19T18:00:00-08:00');
const plan = loadPlan();
const units = generateIncidents(plan, DEMO_AS_OF);
const west = units.find((u) => u.unitName === '4-West Med-Surg')!;
const north = units.find((u) => u.unitName === '3 North Telemetry')!;
const clone = (): IncidentPlan => structuredClone(plan);

/** Latest H4-style results: `missed` missed, then `partial` partial, the rest covered. All inside the 7-day window. */
function learners(total: number, missed: number, partial: number) {
  const rows: UnitWarningInputs['cues'][number]['latestByLearner'] = [];
  for (let n = 0; n < total; n++) {
    const verdict: Verdict = n < missed ? 'missed' : n < missed + partial ? 'partial' : 'covered';
    rows.push({ pseudonymId: `P${n}`, submittedAt: '2026-11-17T12:00:00-08:00', verdict, pendingReview: false });
  }
  return rows;
}

function inputs(unit: UnitIncidents, cueRows: ReturnType<typeof learners>, feed = unit.feed): UnitWarningInputs {
  return {
    unitId: 'unit-under-test',
    cues: [
      { cueItemId: 'H4', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: cueRows },
      { cueItemId: 'H8', cueFamily: 'fall_safety', critical: false, latestByLearner: cueRows },
    ],
    incidents: unit.incidents.map((i) => ({ reportedAt: i.reported_at, occurredAt: i.occurred_at, cueFamily: i.cue_family })),
    timezone: plan.timezone,
    feeds: {
      simulationLastAt: '2026-11-18T12:00:00-08:00',
      incident: { coverageStart: feed.coverage_start, lastHeartbeatAt: feed.last_heartbeat_at },
    },
    priorSignals: [],
    priorBanners: [],
  };
}

const family = (r: ReturnType<typeof evaluateUnitWarning>, f: CueFamily) => r.families.find((x) => x.cueFamily === f)!;
const westResult = evaluateUnitWarning(inputs(west, learners(12, 9, 1)), DEMO_AS_OF);
const northResult = evaluateUnitWarning(inputs(north, learners(6, 5, 0)), DEMO_AS_OF);

afterEach(() => vi.useRealTimers());

describe('generateIncidents: reproducibility (REQ-FUNC-074)', () => {
  it('gives identical rows for the same plan and asOf', () => {
    expect(generateIncidents(plan, DEMO_AS_OF)).toEqual(units);
  });
  it('does not depend on the real clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2031-03-03T10:00:00Z'));
    expect(generateIncidents(plan, DEMO_AS_OF)).toEqual(units);
  });
  it('a different seed moves timestamps but keeps the pinned 4-West weekly totals', () => {
    const other = clone();
    other.seed = 7;
    const w = generateIncidents(other, DEMO_AS_OF)[0]!;
    expect(w.incidents.map((i) => i.reported_at)).not.toEqual(west.incidents.map((i) => i.reported_at));
    expect(weeklyCounts(w, other)).toEqual(weeklyCounts(west, plan));
    expect(w.incidents.every((i) => i.generator_seed === 7)).toBe(true);
  });
  it('uses seed 2026 from the plan', () => {
    expect(plan.seed).toBe(2026);
    expect(west.incidents.every((i) => i.generator_seed === 2026)).toBe(true);
  });
});

describe('generateIncidents: row shape (REQ-FUNC-070, 071, 073)', () => {
  const all = [...west.incidents, ...north.incidents];
  it('rows carry only the SRS §6.5 fields: no learner, patient, or free-text field', () => {
    const allowed = ['category', 'cue_family', 'generator_seed', 'is_synthetic', 'occurred_at', 'reported_at', 'severity', 'shift', 'source'];
    for (const i of all) expect(Object.keys(i).sort()).toEqual(allowed);
  });
  it('every category maps to its cue family through the fixed table', () => {
    for (const i of all) expect(CATEGORY_FAMILY[i.category]).toBe(i.cue_family);
  });
  it('every row is synthetic, from the seed source, with valid enums and no severe rows', () => {
    for (const i of all) {
      expect(i.is_synthetic).toBe(true);
      expect(i.source).toBe('seed');
      expect(['no_harm', 'minor', 'moderate']).toContain(i.severity);
      expect(['day', 'night']).toContain(i.shift);
    }
  });
  it('reports follow the event and none is dated after asOf', () => {
    for (const i of all) {
      expect(Date.parse(i.reported_at)).toBeGreaterThanOrEqual(Date.parse(i.occurred_at));
      expect(Date.parse(i.reported_at)).toBeLessThanOrEqual(DEMO_AS_OF.getTime());
    }
  });
});

describe('4-West weekly totals (06a §7.2 and approved defaults)', () => {
  it('match the plan week by week, counted by reported_at', () => {
    expect(weeklyCounts(west, plan)).toEqual({
      deterioration_recognition: [1, 0, 1, 2, 1, 1, 0, 1, 4],
      handoff_completeness: [1, 0, 1, 0, 0, 1, 0, 1, 1],
      fall_safety: [0, 1, 0, 0, 1, 0, 0, 1, 3],
      medication_safety: [0, 1, 0, 0, 1, 0, 1, 0, 0],
    });
  });
  it('current-week deterioration reports are 3 delayed_escalation and 1 missed_lab_followup', () => {
    const weekStart = Date.parse('2026-11-16T00:00:00-08:00');
    const cur = west.incidents.filter((i) => i.cue_family === 'deterioration_recognition' && Date.parse(i.reported_at) >= weekStart);
    expect(cur.filter((i) => i.category === 'delayed_escalation')).toHaveLength(3);
    expect(cur.filter((i) => i.category === 'missed_lab_followup')).toHaveLength(1);
  });
  it('feed coverage starts Mon Sep 21 local midnight and the heartbeat equals asOf', () => {
    expect(west.feed.coverage_start).toBe(new Date('2026-09-21T00:00:00-07:00').toISOString());
    expect(west.feed.last_heartbeat_at).toBe(DEMO_AS_OF.toISOString());
    expect(north.feed).toEqual(west.feed);
  });
});

describe('4-West through the existing rule uew-1.0 at DEMO_AS_OF (06a §7.2, §7.3)', () => {
  it('deterioration: the rule computes threshold 2.875 from the eight baseline weeks, and Signal B fires', () => {
    const b = family(westResult, 'deterioration_recognition').signalB;
    expect(b.baselineWeeklyCounts).toEqual([1, 0, 1, 2, 1, 1, 0, 1]);
    expect(b.baselineMean).toBe(0.875);
    expect(b.baselineSd).toBeCloseTo(0.599, 3);
    expect(b.threshold).toBe(2.875);
    expect(b.count).toBe(4);
    expect(b.state).toBe('fires');
  });
  it('fall safety: threshold 2.375, count 3, Signal B fires', () => {
    const b = family(westResult, 'fall_safety').signalB;
    expect(b.baselineMean).toBe(0.375);
    expect(b.baselineSd).toBeCloseTo(0.484, 3);
    expect(b.threshold).toBe(2.375);
    expect(b.count).toBe(3);
    expect(b.state).toBe('fires');
  });
  it('hand-off and medication stay quiet with level none', () => {
    for (const f of ['handoff_completeness', 'medication_safety'] as const) {
      expect(family(westResult, f).signalB.state).toBe('quiet');
      expect(family(westResult, f).level).toBe('none');
    }
  });
  it('deterioration is Alert with 9 of 12 missing H4 (CVI 1.50), and fall safety is Watch', () => {
    const det = family(westResult, 'deterioration_recognition');
    expect(det.signalA.cues[0]).toMatchObject({ active: 12, misses: 9, partials: 1, cvi: 1.5, fires: true });
    expect(det.level).toBe('alert');
    expect(family(westResult, 'fall_safety').level).toBe('watch');
    expect(westResult.stale).toBe(false);
  });
  it('the Alert banner names both deterioration categories', () => {
    const view = toView(westResult, west.unitName, { synthetic: true });
    expect(view.banners).toHaveLength(1);
    expect(view.banners[0]!.cueFamily).toBe('deterioration_recognition');
    expect(view.banners[0]!.text).toContain('about 75% of new nurses');
    expect(view.banners[0]!.text).toContain('delayed-escalation and missed-lab reports are above baseline');
  });
  it('one week less coverage gives insufficient_baseline, not a threshold', () => {
    const late = { ...west.feed, coverage_start: new Date('2026-09-28T00:00:00-07:00').toISOString() };
    const r = evaluateUnitWarning(inputs(west, learners(12, 9, 1), late), DEMO_AS_OF);
    expect(family(r, 'deterioration_recognition').signalB.state).toBe('insufficient_baseline');
    expect(family(r, 'deterioration_recognition').signalB.threshold).toBeNull();
  });
});

describe('3 North (approved default: 0-1 per family per week, nothing fires)', () => {
  it('never has more than one report per family per week', () => {
    for (const counts of Object.values(weeklyCounts(north, plan))) expect(Math.max(...counts)).toBeLessThanOrEqual(1);
    expect(north.incidents.length).toBeGreaterThan(0);
  });
  it('every incident signal is quiet and every level is none', () => {
    for (const f of CUE_FAMILIES) {
      expect(family(northResult, f).signalB.state).toBe('quiet');
      expect(family(northResult, f).level).toBe('none');
    }
  });
  it('its 6 learners stay suppressed even when 5 miss the cue', () => {
    const cue = family(northResult, 'deterioration_recognition').signalA.cues[0]!;
    expect(cue.belowMinGroup).toBe(true);
    expect(cue.fires).toBe(false);
    const view = toView(northResult, north.unitName, { synthetic: true });
    expect(view.banners).toHaveLength(0);
    expect(view.families.find((f) => f.cueFamily === 'deterioration_recognition')!.signalA.cues[0]).toMatchObject({ shown: false, note: GROUP_TOO_SMALL });
  });
});

describe('plan validation fails closed', () => {
  it('rejects an asOf outside the current week', () => {
    expect(() => generateIncidents(plan, new Date('2026-11-25T12:00:00-08:00'))).toThrow(/current week/);
    expect(() => generateIncidents(plan, new Date('2026-11-15T23:59:00-08:00'))).toThrow(/current week/);
  });
  it('rejects a baseline that is not INCIDENT_BASELINE_WEEKS long', () => {
    const p = clone();
    (p.units[0] as { weekly: Record<CueFamily, { baseline: number[] }> }).weekly.fall_safety.baseline.pop();
    expect(() => validatePlan(p)).toThrow(new RegExp(`${C.INCIDENT_BASELINE_WEEKS} baseline counts`));
  });
  it('rejects a category split that does not add up or crosses families', () => {
    const p = clone();
    (p.units[0] as { currentCategories: Record<string, Record<string, number>> }).currentCategories.deterioration_recognition = { delayed_escalation: 3 };
    expect(() => validatePlan(p)).toThrow(/does not add up/);
    const q = clone();
    (q.units[0] as { currentCategories: Record<string, Record<string, number>> }).currentCategories.deterioration_recognition = { fall: 4 };
    expect(() => validatePlan(q)).toThrow(/does not belong/);
  });
  it('rejects a coverage start that is not a Monday, and a seeded unit that could fire', () => {
    const p = clone();
    p.coverageStartLocalDate = '2026-09-22';
    expect(() => validatePlan(p)).toThrow(/not a Monday/);
    const q = clone();
    (q.units[1] as { maxPerFamilyPerWeek: number }).maxPerFamilyPerWeek = C.INCIDENT_MIN_COUNT;
    expect(() => validatePlan(q)).toThrow(/must be below/);
  });
});
