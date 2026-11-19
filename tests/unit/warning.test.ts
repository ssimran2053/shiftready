import { describe, expect, it } from 'vitest';
import { evaluateUnitWarning } from '@/lib/warning/evaluate';
import { weekKey, weekStartInstant } from '@/lib/warning/time';
import type { UnitWarningInputs, Verdict } from '@/lib/warning/types';

const TZ = 'America/Los_Angeles';
const AS_OF = new Date('2026-11-19T18:00:00-08:00'); // Thursday
const iso = (d: Date) => d.toISOString();
const daysBefore = (n: number) => new Date(AS_OF.getTime() - n * 86_400_000);

function learners(total: number, missing: number, opts: { pending?: number; partial?: number; at?: Date } = {}) {
  const at = iso(opts.at ?? daysBefore(1));
  const rows: UnitWarningInputs['cues'][number]['latestByLearner'] = [];
  for (let n = 0; n < total; n++) {
    let verdict: Verdict = 'covered';
    if (n < missing) verdict = 'missed';
    else if (n < missing + (opts.partial ?? 0)) verdict = 'partial';
    rows.push({ pseudonymId: `L${n}`, submittedAt: at, verdict, pendingReview: n >= total - (opts.pending ?? 0) });
  }
  return rows;
}

/** Weekly incident counts, oldest first, ending with the current week. One report mid-week each. */
function incidentsByWeek(counts: number[]) {
  const cur = weekKey(AS_OF.getTime(), TZ);
  const out: UnitWarningInputs['incidents'] = [];
  counts.forEach((n, idx) => {
    const k = cur - (counts.length - 1 - idx);
    const start = weekStartInstant(k, TZ);
    for (let j = 0; j < n; j++) {
      // Current week: report on Monday so it's before asOf (Thursday).
      const t = new Date(start + 12 * 3_600_000 + j * 60_000);
      out.push({ reportedAt: iso(t), occurredAt: iso(new Date(t.getTime() - 6 * 3_600_000)), cueFamily: 'deterioration_recognition' });
    }
  });
  return out;
}

function inputs(over: Partial<UnitWarningInputs> = {}): UnitWarningInputs {
  return {
    unitId: '4-west',
    cues: [{ cueItemId: 'H-K-PENDING', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: learners(12, 9) }],
    incidents: incidentsByWeek([1, 0, 1, 1, 0, 1, 1, 0, 5]),
    timezone: TZ,
    feeds: {
      simulationLastAt: iso(daysBefore(1)),
      incident: { coverageStart: '2026-01-01T00:00:00-08:00', lastHeartbeatAt: iso(daysBefore(1)) },
    },
    priorSignals: [],
    priorBanners: [],
    ...over,
  };
}
const det = (r: ReturnType<typeof evaluateUnitWarning>) => r.families.find((f) => f.cueFamily === 'deterioration_recognition')!;

describe('Signal A (CVI)', () => {
  it('demo check: 9 of 12 missed gives CVI 1.50 and fires', () => {
    const f = det(evaluateUnitWarning(inputs(), AS_OF));
    expect(f.signalA.cues[0]!.cvi).toBeCloseTo(1.5);
    expect(f.signalA.state).toBe('fires');
  });
  it('fires only strictly above 1.20: 6 of 10 is exactly 1.20 and stays quiet', () => {
    const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: learners(10, 6) }] }), AS_OF));
    expect(f.signalA.cues[0]!.cvi).toBeCloseTo(1.2);
    expect(f.signalA.state).toBe('quiet');
  });
  it('7 of 10 (1.40) fires', () => {
    const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: learners(10, 7) }] }), AS_OF));
    expect(f.signalA.state).toBe('fires');
  });
  it('needs at least 10 active learners: 9 of 9 missed does not fire', () => {
    const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: learners(9, 9) }] }), AS_OF));
    expect(f.signalA.cues[0]!.belowMinGroup).toBe(true);
    expect(f.signalA.state).toBe('insufficient_baseline');
  });
  it('partial is not a miss and is counted separately', () => {
    const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: learners(12, 6, { partial: 5 }) }] }), AS_OF));
    expect(f.signalA.cues[0]).toMatchObject({ misses: 6, partials: 5, active: 12, fires: false });
  });
  it('a blocked cue counts as a miss, among the results the warning includes (K12, F077, F078)', () => {
    // The seeded Bed 12 shape: parent missed by 9, partial for 1, covered by 2; the dependent cue blocked for the same 9.
    const parent = learners(12, 9, { partial: 1 });
    const child = parent.map((r) => ({ ...r, verdict: (r.verdict === 'missed' ? 'blocked_by_unrecognized_cue' : 'covered') as Verdict }));
    const cue = (id: string, rows: typeof parent) => ({ cueItemId: id, cueFamily: 'deterioration_recognition' as const, critical: true, latestByLearner: rows });
    const f = det(evaluateUnitWarning(inputs({ cues: [cue('parent', parent), cue('child', child)] }), AS_OF));
    const [p, c] = f.signalA.cues;
    expect([p!.active, p!.misses, p!.partials]).toEqual([12, 9, 1]);
    expect([c!.active, c!.misses, c!.partials]).toEqual([12, 9, 0]);
    expect(c!.cvi).toBeCloseTo(p!.cvi!);
    expect(c!.fires).toBe(true);

    // Not every blocked result enters the calculation: one awaiting review, one outside the window,
    // and one replaced by the same learner's later attempt are all left out of the misses.
    const rows = learners(12, 0);
    rows[0] = { ...rows[0]!, verdict: 'blocked_by_unrecognized_cue', pendingReview: true };
    rows[1] = { ...rows[1]!, verdict: 'blocked_by_unrecognized_cue', submittedAt: iso(daysBefore(8)) };
    rows.push({ pseudonymId: 'L2', submittedAt: iso(daysBefore(3)), verdict: 'blocked_by_unrecognized_cue', pendingReview: false });
    rows[3] = { ...rows[3]!, verdict: 'blocked_by_unrecognized_cue' };
    const g = det(evaluateUnitWarning(inputs({ cues: [cue('child', rows)] }), AS_OF)).signalA.cues[0]!;
    expect([g.active, g.misses, g.excludedPendingReview]).toEqual([10, 1, 1]);
  });
  it('pending-review rows are excluded and reported', () => {
    // 12 learners, 9 missed, last 3 pending (all covered) -> active 9, below min group
    const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: learners(12, 9, { pending: 3 }) }] }), AS_OF));
    expect(f.signalA.cues[0]).toMatchObject({ active: 9, excludedPendingReview: 3, fires: false });
  });
  it('uses only the latest attempt per learner', () => {
    const rows = learners(12, 9);
    // Each missing learner later covers it
    for (let n = 0; n < 9; n++) rows.push({ pseudonymId: `L${n}`, submittedAt: iso(daysBefore(0.5)), verdict: 'covered', pendingReview: false });
    const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: rows }] }), AS_OF));
    expect(f.signalA.cues[0]!.misses).toBe(0);
  });
  it('window is (asOf-7d, asOf]: exactly 7 days old is out, future is out', () => {
    const old = learners(12, 12, { at: daysBefore(7) });
    const future = learners(12, 12, { at: new Date(AS_OF.getTime() + 1000) });
    for (const rows of [old, future]) {
      const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: true, latestByLearner: rows }] }), AS_OF));
      expect(f.signalA.cues[0]!.active).toBe(0);
    }
  });
  it('non-critical cues never drive Signal A', () => {
    const f = det(evaluateUnitWarning(inputs({ cues: [{ cueItemId: 'x', cueFamily: 'deterioration_recognition', critical: false, latestByLearner: learners(12, 12) }] }), AS_OF));
    expect(f.signalA.cues).toHaveLength(0);
  });
});

describe('Signal B (incidents)', () => {
  it('fires when count >= 2 and above mean + 2*max(SD,1)', () => {
    const f = det(evaluateUnitWarning(inputs(), AS_OF));
    // baseline [1,0,1,1,0,1,1,0]: mean 0.625, SD ~0.484 -> threshold 0.625 + 2 = 2.625
    expect(f.signalB.threshold).toBeCloseTo(2.625);
    expect(f.signalB.state).toBe('fires');
  });
  it('a count equal to the threshold does not fire', () => {
    // baseline all 1s: mean 1, SD 0 -> threshold 1 + 2*1 = 3; count 3 does not fire, 4 does
    expect(det(evaluateUnitWarning(inputs({ incidents: incidentsByWeek([1, 1, 1, 1, 1, 1, 1, 1, 3]) }), AS_OF)).signalB.state).toBe('quiet');
    expect(det(evaluateUnitWarning(inputs({ incidents: incidentsByWeek([1, 1, 1, 1, 1, 1, 1, 1, 4]) }), AS_OF)).signalB.state).toBe('fires');
  });
  it('needs a minimum count of 2 even with a zero baseline', () => {
    // baseline 0: threshold 2; count 1 can't fire, count 2 is not strictly above 2
    expect(det(evaluateUnitWarning(inputs({ incidents: incidentsByWeek([0, 0, 0, 0, 0, 0, 0, 0, 1]) }), AS_OF)).signalB.state).toBe('quiet');
    expect(det(evaluateUnitWarning(inputs({ incidents: incidentsByWeek([0, 0, 0, 0, 0, 0, 0, 0, 3]) }), AS_OF)).signalB.state).toBe('fires');
  });
  it('insufficient_baseline when feed coverage is under 8 complete weeks', () => {
    const cur = weekKey(AS_OF.getTime(), TZ);
    const sevenWeeks = new Date(weekStartInstant(cur - 7, TZ)).toISOString();
    const r = det(evaluateUnitWarning(inputs({ feeds: { simulationLastAt: iso(daysBefore(1)), incident: { coverageStart: sevenWeeks, lastHeartbeatAt: iso(daysBefore(1)) } } }), AS_OF));
    expect(r.signalB.state).toBe('insufficient_baseline');
    const eightWeeks = new Date(weekStartInstant(cur - 8, TZ)).toISOString();
    const r8 = det(evaluateUnitWarning(inputs({ feeds: { simulationLastAt: iso(daysBefore(1)), incident: { coverageStart: eightWeeks, lastHeartbeatAt: iso(daysBefore(1)) } } }), AS_OF));
    expect(r8.signalB.state).toBe('fires');
  });
  it('reports filed after asOf are ignored', () => {
    const late = incidentsByWeek([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    for (let j = 0; j < 5; j++) late.push({ reportedAt: iso(new Date(AS_OF.getTime() + 3_600_000)), occurredAt: iso(daysBefore(1)), cueFamily: 'deterioration_recognition' });
    expect(det(evaluateUnitWarning(inputs({ incidents: late }), AS_OF)).signalB.count).toBe(0);
  });
});

describe('levels, staleness, and banners', () => {
  it('both signals in the same family give Alert with a banner', () => {
    const f = det(evaluateUnitWarning(inputs(), AS_OF));
    expect(f.level).toBe('alert');
    expect(f.banner).toBe(true);
  });
  it('one signal gives Watch and never a banner', () => {
    const f = det(evaluateUnitWarning(inputs({ incidents: incidentsByWeek([1, 0, 1, 1, 0, 1, 1, 0, 0]) }), AS_OF));
    expect(f.level).toBe('watch');
    expect(f.banner).toBe(false);
  });
  it('pairs with a prior signal inside 7 days, not outside', () => {
    const noB = incidentsByWeek([1, 0, 1, 1, 0, 1, 1, 0, 0]);
    const within = det(evaluateUnitWarning(inputs({ incidents: noB, priorSignals: [{ cueFamily: 'deterioration_recognition', signal: 'B', firedAt: iso(daysBefore(6)) }] }), AS_OF));
    expect(within.level).toBe('alert');
    const outside = det(evaluateUnitWarning(inputs({ incidents: noB, priorSignals: [{ cueFamily: 'deterioration_recognition', signal: 'B', firedAt: iso(daysBefore(7)) }] }), AS_OF));
    expect(outside.level).toBe('watch');
  });
  it('a stale incident feed caps the level at Watch and names the feed', () => {
    const r = evaluateUnitWarning(inputs({ feeds: { simulationLastAt: iso(daysBefore(1)), incident: { coverageStart: '2026-01-01T00:00:00Z', lastHeartbeatAt: iso(daysBefore(15)) } } }), AS_OF);
    expect(r.missingFeeds).toEqual(['incident']);
    expect(det(r).signalB.state).toBe('unavailable');
    expect(det(r).level).toBe('watch');
  });
  it.each(['simulation', 'incident'] as const)('a %s feed timestamp at asOf is fresh; 1 ms after asOf is missing', (feed) => {
    const withFeedAt = (at: Date) => {
      const i = inputs();
      if (feed === 'simulation') i.feeds.simulationLastAt = iso(at);
      else i.feeds.incident.lastHeartbeatAt = iso(at);
      return evaluateUnitWarning(i, AS_OF);
    };
    const atAsOf = withFeedAt(AS_OF);
    expect(atAsOf.missingFeeds).toEqual([]);
    expect(det(atAsOf).level).toBe('alert');
    const future = withFeedAt(new Date(AS_OF.getTime() + 1));
    expect(future.missingFeeds).toEqual([feed]);
    expect(det(future).level).toBe('watch');
    expect(det(future).banner).toBe(false);
  });
  it('a stale simulation feed caps the level at Watch but A is still computed (SDD §9.2)', () => {
    const r = evaluateUnitWarning(inputs({ feeds: { simulationLastAt: null, incident: { coverageStart: '2026-01-01T00:00:00Z', lastHeartbeatAt: iso(daysBefore(1)) } } }), AS_OF);
    expect(r.stale).toBe(true);
    expect(r.missingFeeds).toEqual(['simulation']);
    expect(det(r).signalA.state).toBe('fires');
    expect(det(r).signalB.state).toBe('fires');
    expect(det(r).level).toBe('watch');
    expect(det(r).banner).toBe(false);
  });
  it('no new banner within the 7-day cooldown', () => {
    const f = det(evaluateUnitWarning(inputs({ priorBanners: [{ cueFamily: 'deterioration_recognition', level: 'alert', shownAt: iso(daysBefore(3)) }] }), AS_OF));
    expect(f.level).toBe('alert');
    expect(f.banner).toBe(false);
  });
  it('an earlier Watch banner record does not block a new Alert banner', () => {
    const f = det(evaluateUnitWarning(inputs({ priorBanners: [{ cueFamily: 'deterioration_recognition', level: 'watch', shownAt: iso(daysBefore(1)) }] }), AS_OF));
    expect(f.banner).toBe(true);
  });
  it('is deterministic and does not mutate inputs', () => {
    const inp = inputs();
    const snapshot = JSON.stringify(inp);
    expect(evaluateUnitWarning(inp, AS_OF)).toEqual(evaluateUnitWarning(inp, AS_OF));
    expect(JSON.stringify(inp)).toBe(snapshot);
  });
});

describe('unit weeks', () => {
  it('weeks start on local Monday and survive the DST change', () => {
    // 2026-11-01 is the US fall-back Sunday. Monday Nov 2 00:00 PST starts a new week.
    const k = weekKey(Date.parse('2026-11-02T00:00:00-08:00'), TZ);
    expect(weekKey(Date.parse('2026-11-01T23:59:59-08:00'), TZ)).toBe(k - 1);
    expect(new Date(weekStartInstant(k, TZ)).toISOString()).toBe('2026-11-02T08:00:00.000Z');
    // Week before spans the change; its start is Monday Oct 26 00:00 PDT
    expect(new Date(weekStartInstant(k - 1, TZ)).toISOString()).toBe('2026-10-26T07:00:00.000Z');
  });
});
