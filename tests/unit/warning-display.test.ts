import { describe, expect, it } from 'vitest';
import { formatPercent, GROUP_TOO_SMALL, NOT_FOR_EMPLOYMENT, toView } from '@/lib/warning/display';
import type { FamilyResult, UnitWarningResult } from '@/lib/warning/types';

describe('formatPercent', () => {
  it.each([
    [0, 'under 5%'], [0.049, 'under 5%'], [0.05, '5%'], [0.074, '5%'], [0.075, '10%'],
    [0.75, '75%'], [0.95, '95%'], [0.951, 'over 95%'], [1, 'over 95%'],
  ])('%s -> %s', (p, s) => expect(formatPercent(p)).toBe(s));
  it('rejects out-of-range input', () => expect(() => formatPercent(1.2)).toThrow());
});

function fam(over: Partial<FamilyResult> & Pick<FamilyResult, 'cueFamily'>): FamilyResult {
  return {
    level: 'none',
    signalA: { state: 'quiet', cues: [] },
    signalB: { state: 'quiet', weekStart: '2026-11-16T08:00:00.000Z', count: 0, baselineWeeklyCounts: [], baselineMean: 0.5, baselineSd: 0.5, threshold: 2.5 },
    aRecent: false, bRecent: false, banner: false,
    ...over,
  };
}
const alertFam = (f: FamilyResult['cueFamily']) =>
  fam({ cueFamily: f, level: 'alert', banner: true, signalA: { state: 'fires', cues: [{ cueItemId: `${f}-1`, active: 12, misses: 9, partials: 1, excludedPendingReview: 0, cvi: 1.5, fires: true, belowMinGroup: false }] } });

function result(families: FamilyResult[], missing: UnitWarningResult['missingFeeds'] = []): UnitWarningResult {
  return { unitId: 'u1', asOf: '2026-11-20T02:00:00.000Z', ruleVersion: 'uew-1.0', stale: missing.length > 0, missingFeeds: missing, families };
}

describe('toView', () => {
  it('builds the spec banner text and always carries the disclaimer', () => {
    const v = toView(result([alertFam('deterioration_recognition')]), '4-West Med-Surg', { synthetic: true });
    expect(v.banners[0]!.text).toBe(
      'Unit Alert (4-West Med-Surg, synthetic data): about 75% of new nurses missed a critical recognizing deterioration cue this week, and delayed-escalation and missed-lab reports are above baseline.',
    );
    expect(v.disclaimer).toBe(NOT_FOR_EMPLOYMENT);
    expect(v.families[0]!.recommendation?.role).toBe('Unit nurse educator');
  });
  it('caps banners at two and lists the rest', () => {
    const v = toView(result([alertFam('deterioration_recognition'), alertFam('fall_safety'), alertFam('medication_safety')]), 'U', { synthetic: true });
    expect(v.banners).toHaveLength(2);
    expect(v.overflowAlerts).toEqual(['medication_safety']);
  });
  it('Watch never produces a banner', () => {
    const v = toView(result([fam({ cueFamily: 'fall_safety', level: 'watch' })]), 'U', { synthetic: true });
    expect(v.banners).toHaveLength(0);
  });
  it('suppresses cues under the minimum group size', () => {
    const v = toView(result([fam({ cueFamily: 'fall_safety', signalA: { state: 'insufficient_baseline', cues: [{ cueItemId: 'c', active: 6, misses: 6, partials: 0, excludedPendingReview: 0, cvi: 2, fires: false, belowMinGroup: true }] } })]), '3 North', { synthetic: true });
    const cue = v.families[0]!.signalA.cues[0]!;
    expect(cue.shown).toBe(false);
    expect(cue).toMatchObject({ note: GROUP_TOO_SMALL });
    expect(JSON.stringify(cue)).not.toMatch(/"misses"|"active"/);
  });
  it('names the missing feed', () => {
    const v = toView(result([], ['incident']), 'U', { synthetic: true });
    expect(v.missingFeedsNotice).toMatch(/incident reports/);
  });
  it('contains no learner identifiers', () => {
    const v = toView(result([alertFam('deterioration_recognition')]), 'U', { synthetic: true });
    expect(JSON.stringify(v)).not.toMatch(/pseudonym|learner_id|L\d+"/);
  });
});
