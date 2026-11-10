import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, generate } from '@/scripts/backtest/generate';

const cfg = { ...DEFAULT_CONFIG, seed: 2026 };

describe('generator (REQ-FUNC-100, 101)', () => {
  it('makes 20 timelines of 26 weeks, 10 injected and 10 controls', () => {
    const { timelines, truth } = generate(cfg);
    expect(timelines).toHaveLength(20);
    expect(timelines[0]!.weekStarts).toHaveLength(27);
    expect(truth.filter((t) => t.kind === 'injected')).toHaveLength(10);
    for (const t of truth.filter((x) => x.kind === 'injected')) {
      expect(t.onsetWeek).toBeGreaterThanOrEqual(10);
      expect(t.onsetWeek).toBeLessThanOrEqual(18);
      expect(t.eventWeek! - t.onsetWeek!).toBeGreaterThanOrEqual(2);
    }
  });
  it('is reproducible from the seed (REQ-FUNC-074)', () => {
    expect(generate(cfg)).toEqual(generate(cfg));
    expect(generate({ ...cfg, seed: 1 })).not.toEqual(generate(cfg));
  });
});

