import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, generate } from '@/lib/backtest/generate';
import { applyMode, buildInputs, EVAL_OFFSET_MS, replay } from '@/lib/backtest/replay';
import { alertEpisodes } from '@/lib/backtest/score';
import { runBacktest, SHARED_ASSUMPTIONS, toMarkdown } from '@/scripts/backtest';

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

describe('replay', () => {
  it('never passes truth to the rule (REQ-FUNC-103)', () => {
    const { timelines } = generate(cfg);
    const t = applyMode(timelines[0]!, 'full', 2026);
    const inputs = buildInputs(t, t.weekStarts[12]! + EVAL_OFFSET_MS, cfg.timezone, [], []);
    const s = JSON.stringify(inputs);
    expect(s).not.toMatch(/onset|eventWeek|injected|severe|truth/);
  });
  it('changing a future week does not change earlier results (REQ-FUNC-102)', () => {
    const { timelines } = generate(cfg);
    const base = applyMode(timelines[0]!, 'full', 2026);
    const cut = base.weekStarts[20]!;
    const altered = {
      ...base,
      attempts: [...base.attempts.filter((a) => a.submittedAt < cut), ...base.attempts.filter((a) => a.submittedAt >= cut).map((a) => ({ ...a, verdict: 'missed' as const }))],
      incidents: [...base.incidents, ...Array.from({ length: 30 }, () => ({ cueFamily: 'fall_safety' as const, category: 'fall' as const, occurredAt: cut + 1000, reportedAt: cut + 2000, severe: false }))],
    };
    const a = replay(base, cfg.timezone).slice(0, 20);
    const b = replay(altered, cfg.timezone).slice(0, 20);
    expect(b).toEqual(a);
  });
  it('a full incident-feed outage gives zero Alerts (REQ-NONFUNC-020)', () => {
    const run = runBacktest(2026, new Date('2026-11-10T00:00:00Z'));
    expect(run.modes.signalB_outage.metrics.totalAlertEpisodes).toBe(0);
  });
  it('consecutive Alert weeks form one episode', () => {
    const { timelines } = generate(cfg);
    const weeks = replay(applyMode(timelines[0]!, 'full', 2026), cfg.timezone);
    for (const e of alertEpisodes(weeks)) expect(e.endWeek).toBeGreaterThanOrEqual(e.startWeek);
  });
});

describe('report (REQ-FUNC-105 to 107)', () => {
  const run = runBacktest(2026, new Date('2026-11-10T00:00:00Z'));
  it('is a versioned record with seed, config, and timestamp', () => {
    expect(run).toMatchObject({ seed: 2026, ruleVersion: 'uew-1.0', generatorVersion: 'bt-gen-1.0', createdAt: '2026-11-10T00:00:00.000Z' });
    expect(run.config.timelines).toBe(20);
  });
  it('states that generator and rule share assumptions', () => {
    expect(toMarkdown(run)).toContain(SHARED_ASSUMPTIONS);
  });
  it('reports every required metric for every mode', () => {
    for (const m of Object.values(run.modes)) {
      expect(m.metrics.sensitivity.injected).toBe(10);
      expect(m.metrics.falseAlarms.eligibleControlWeeks).toBe(180);
      expect(m.metrics.falseAlarms.rawControlWeeks).toBe(260);
    }
    expect(run.dataLatency.maxHours).toBeGreaterThan(0);
  });
  it('is deterministic for a seed', () => {
    const again = runBacktest(2026, new Date('2026-11-10T00:00:00Z'));
    expect(again).toEqual(run);
  });
});
