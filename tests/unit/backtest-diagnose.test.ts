// The diagnostic must explain the back-test's own counts, not a different set (REQ-FUNC-107).
import { describe, expect, it } from 'vitest';
import { diagnose } from '@/scripts/backtest/diagnose';
import { runBacktest } from '@/scripts/backtest';

describe('back-test diagnostic', () => {
  it('adds up to the seed 2026 back-test scores', () => {
    const d = diagnose([2026]);
    const m = runBacktest(2026).modes.full.metrics;
    const missed = Object.values(d.missed).reduce((a, b) => a + b, 0);
    const falseTotal = Object.values(d.falseEpisodes).reduce((a, b) => a + b, 0);
    expect(d.injected).toBe(m.sensitivity.injected);
    expect(d.detectedBeforeEvent).toBe(m.sensitivity.detected);
    expect(missed).toBe(m.sensitivity.injected - m.sensitivity.detected);
    expect(falseTotal).toBe(m.ppv.allAlerts - m.ppv.truePositive);
    expect(d.flaggedByEventWeek).toBe(m.detectedByEventWeek);
    expect(d.falseEpisodes.control).toBe(m.falseBreakdown.controlEpisodes);
  });

  it('is deterministic for the same seeds', () => {
    expect(diagnose([1, 2])).toEqual(diagnose([1, 2]));
  });
});
