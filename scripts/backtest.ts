// pnpm backtest --seed 2026
// Runs in memory, with no database or model calls. Writes a versioned run record (REQ-FUNC-107).

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_CONFIG, GENERATOR_VERSION, generate, type BacktestConfig } from '@/scripts/backtest/generate';
import { applyMode, MODES, replay, type MissingMode } from '@/scripts/backtest/replay';
import { aggregate, dataLatencyHours, scoreTimeline, type ModeMetrics, type TimelineScore } from '@/scripts/backtest/score';
import { RULE_VERSION } from '@/lib/warning/evaluate';
import { C } from '@/lib/config/constants';

export const SHARED_ASSUMPTIONS =
  'The generator and alert rule share assumptions. This tests the logic, not real-world prediction.';

export type BacktestRun = {
  runId: string;
  createdAt: string;
  seed: number;
  ruleVersion: string;
  generatorVersion: string;
  config: BacktestConfig;
  thresholds: Record<string, number>;
  dataLatency: { medianHours: number; maxHours: number };
  modes: Record<MissingMode, { metrics: ModeMetrics; timelines: TimelineScore[] }>;
  targets: { sensitivity: number; ppv: number; falseAlarmsPer26: number; leadTimeWeeks: number };
  statement: string;
};

export function runBacktest(seed: number, now = new Date(), overrides: Partial<Pick<BacktestConfig, 'learners'>> = {}): BacktestRun {
  const config: BacktestConfig = { ...DEFAULT_CONFIG, ...overrides, seed };
  const { timelines, truth } = generate(config);
  const modes = {} as BacktestRun['modes'];
  for (const mode of MODES) {
    const scores = timelines.map((t, i) => scoreTimeline(replay(applyMode(t, mode, seed), config.timezone), truth[i]!));
    modes[mode] = { metrics: aggregate(scores, config.weeks), timelines: scores };
  }
  return {
    runId: `${now.toISOString().replace(/[:.]/g, '-')}-seed${seed}`,
    createdAt: now.toISOString(),
    seed,
    ruleVersion: RULE_VERSION,
    generatorVersion: GENERATOR_VERSION,
    config,
    thresholds: {
      WEIGHT_CRITICAL: C.WEIGHT_CRITICAL, CVI_THRESHOLD: C.CVI_THRESHOLD, MIN_GROUP_SIZE: C.MIN_GROUP_SIZE,
      INCIDENT_BASELINE_WEEKS: C.INCIDENT_BASELINE_WEEKS, INCIDENT_SD_MULTIPLIER: C.INCIDENT_SD_MULTIPLIER,
      INCIDENT_MIN_SD: C.INCIDENT_MIN_SD, INCIDENT_MIN_COUNT: C.INCIDENT_MIN_COUNT,
      ALERT_PAIRING_DAYS: C.ALERT_PAIRING_DAYS, ALERT_COOLDOWN_DAYS: C.ALERT_COOLDOWN_DAYS, FEED_STALE_DAYS: C.FEED_STALE_DAYS,
    },
    dataLatency: dataLatencyHours(timelines),
    modes,
    targets: { sensitivity: 0.8, ppv: 0.6, falseAlarmsPer26: 1, leadTimeWeeks: 1 },
    statement: SHARED_ASSUMPTIONS,
  };
}

const pct = (x: number | null) => (x === null ? 'n/a' : `${Math.round(x * 100)}%`);
const f2 = (x: number) => x.toFixed(2);
const MODE_LABEL: Record<MissingMode, string> = {
  full: 'Full data',
  drop10: '10% of inputs removed',
  drop30: '30% of inputs removed',
  signalB_outage: 'Incident feed (Signal B) fully down',
};

export function toMarkdown(run: BacktestRun): string {
  const lines: string[] = [];
  lines.push(`# Unit Early Warning back-test`, '');
  lines.push(`> ${run.statement}`, '');
  lines.push(`Run \`${run.runId}\` · seed ${run.seed} · rule ${run.ruleVersion} · generator ${run.generatorVersion}`, '');
  lines.push(
    `Setup: ${run.config.timelines} synthetic units × ${run.config.weeks} weeks × ${run.config.learners} learners. ` +
      `${run.config.injected} units get an injected rising problem (onset week ${run.config.onsetWeekRange.join('-')}, ` +
      `${run.config.rampWeeksRange.join('-')}-week ramp, severe event ${run.config.eventDelayRange.join('-')} weeks after onset); ` +
      `${run.config.timelines - run.config.injected} are controls. Base miss rate ${pct(run.config.baseMissRate)}, ` +
      `about ${run.config.baseIncidentsPerWeek} incident per family per week.`,
    '',
  );
  lines.push('| Mode | Sensitivity | PPV | False Alerts per 26 control unit-weeks | Median lead time | Alert episodes |');
  lines.push('|---|---|---|---|---|---|');
  for (const m of MODES) {
    const x = run.modes[m].metrics;
    lines.push(
      `| ${MODE_LABEL[m]} | ${pct(x.sensitivity.value)} (${x.sensitivity.detected}/${x.sensitivity.injected}) | ` +
        `${pct(x.ppv.value)} (${x.ppv.truePositive}/${x.ppv.allAlerts}) | ` +
        `${f2(x.falseAlarms.per26ControlUnitWeeks)} (${x.falseAlarms.controlAlertWeeks}/${x.falseAlarms.eligibleControlWeeks} weeks; raw ${f2(x.falseAlarms.per26Raw)}) | ` +
        `${x.leadTimeWeeks.median === null ? 'n/a' : `${x.leadTimeWeeks.median} wk`} | ${x.totalAlertEpisodes} |`,
    );
  }
  lines.push('');
  const full = run.modes.full.metrics;
  lines.push('## Against design targets (full data)', '');
  lines.push('| Metric | Design target | Measured | Met? |', '|---|---|---|---|');
  lines.push(`| Sensitivity | ≥ 80% | ${pct(full.sensitivity.value)} | ${full.sensitivity.value >= 0.8 ? 'Yes' : 'No'} |`);
  lines.push(`| PPV | ≥ 60% | ${pct(full.ppv.value)} | ${full.ppv.value !== null && full.ppv.value >= 0.6 ? 'Yes' : 'No'} |`);
  lines.push(`| False Alerts per 26 control unit-weeks | ≤ 1 | ${f2(full.falseAlarms.per26ControlUnitWeeks)} | ${full.falseAlarms.per26ControlUnitWeeks <= 1 ? 'Yes' : 'No'} |`);
  lines.push(`| Median lead time | ≥ 1 week | ${full.leadTimeWeeks.median ?? 'n/a'} | ${full.leadTimeWeeks.median !== null && full.leadTimeWeeks.median >= 1 ? 'Yes' : 'No'} |`);
  const outage = run.modes.signalB_outage.metrics.totalAlertEpisodes;
  lines.push(`| Alerts during full incident-feed outage | 0 | ${outage} | ${outage === 0 ? 'Yes' : 'No'} |`);
  lines.push('');
  const fb = full.falseBreakdown;
  lines.push('## Where the false Alerts came from (full data)', '');
  lines.push('The strict definitions above are the headline. This breakdown explains them.', '');
  lines.push('| Source | Episodes |', '|---|---|');
  lines.push(`| Control units (no injected problem) | ${fb.controlEpisodes} |`);
  lines.push(`| Injected units, other family or before onset | ${fb.injectedOtherFamilyOrPreOnset} |`);
  lines.push(`| Right problem, but alerted in the severe-event week (lead time 0) | ${fb.eventWeekSameProblem} |`);
  lines.push(`| Right problem, re-alerting after the event (problem still running) | ${fb.postEventSameProblem} |`);
  lines.push('');
  lines.push(`Injected units flagged for the right family by the event week: ${full.detectedByEventWeek}/${full.sensitivity.injected}.`, '');
  lines.push('## Data latency (incident occurred → reported)', '');
  lines.push(`Median ${f2(run.dataLatency.medianHours)} h, maximum ${f2(run.dataLatency.maxHours)} h. Weekly counts use the reported time.`, '');
  lines.push('## Definitions', '');
  lines.push('- **True positive:** first Alert episode for the injected cue family that starts on or after onset and before the severe-event week. Repeat Alerts for the same problem count once.');
  lines.push('- **False Alert:** any Alert episode in a control unit, or in an injected unit outside that window or in another family.');
  lines.push('- **False-alarm rate:** control weeks with an Alert ÷ control weeks after the 8-week warm-up × 26. Raw rate over all weeks shown in brackets.');
  lines.push('- **Lead time:** severe-event week minus first true Alert week.');
  lines.push('- **Missing-data modes:** inputs dropped at random with a fixed seed; the outage mode removes every incident report and the feed heartbeat.');
  lines.push('');
  lines.push('## Per unit (full data)', '');
  lines.push('| Unit | Kind | Alert episodes | Detected | Lead time |', '|---|---|---|---|---|');
  for (const t of run.modes.full.timelines) {
    lines.push(`| ${t.id} | ${t.kind} | ${t.episodes.map((e) => `${e.family} wk ${e.startWeek}${e.endWeek > e.startWeek ? `-${e.endWeek}` : ''}`).join('; ') || 'none'} | ${t.kind === 'injected' ? (t.detected ? 'yes' : 'no') : '-'} | ${t.leadTimeWeeks ?? '-'} |`);
  }
  lines.push('');
  lines.push('_All data is synthetic. Numbers are modeled, not measured on real units._');
  return lines.join('\n');
}

/** Same rule and generator across many seeds, to show variance. Full-data mode only. */
export function multiSeedSummary(seeds: number[]): string {
  const rows = seeds.map((s) => ({ s, m: runBacktest(s).modes.full.metrics }));
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const sens = rows.map((r) => r.m.sensitivity.value);
  const ppv = rows.map((r) => r.m.ppv.value ?? 0);
  const fa = rows.map((r) => r.m.falseAlarms.per26ControlUnitWeeks);
  const byEvent = rows.map((r) => r.m.detectedByEventWeek / r.m.sensitivity.injected);
  const out = [
    `# Back-test across ${seeds.length} seeds (full data)`,
    '',
    `> ${SHARED_ASSUMPTIONS}`,
    '',
    '| Seed | Sensitivity | PPV | False Alerts / 26 control unit-weeks | Flagged by event week | Median lead |',
    '|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.s} | ${pct(r.m.sensitivity.value)} | ${pct(r.m.ppv.value)} | ${f2(r.m.falseAlarms.per26ControlUnitWeeks)} | ${r.m.detectedByEventWeek}/${r.m.sensitivity.injected} | ${r.m.leadTimeWeeks.median ?? 'n/a'} |`,
    ),
    `| **Mean** | **${pct(mean(sens))}** (range ${pct(Math.min(...sens))}-${pct(Math.max(...sens))}) | **${pct(mean(ppv))}** | **${f2(mean(fa))}** | **${pct(mean(byEvent))}** | |`,
    '',
  ];
  return out.join('\n');
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  if (process.argv.includes('--multi')) {
    const md = multiSeedSummary([2026, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    mkdirSync(path.resolve('submission/backtest'), { recursive: true });
    writeFileSync(path.resolve('submission/backtest/MULTI_SEED.md'), md);
    console.log(md);
    process.exit(0);
  }
  const i = process.argv.indexOf('--seed');
  const seed = i > -1 ? Number(process.argv[i + 1]) : 2026;
  if (!Number.isInteger(seed)) throw new Error('--seed must be an integer');
  const li = process.argv.indexOf('--learners');
  const learners = li > -1 ? Number(process.argv[li + 1]) : undefined;
  if (learners !== undefined && !(Number.isInteger(learners) && learners > 0)) throw new Error('--learners must be a positive integer');
  const run = runBacktest(seed, new Date(), learners ? { learners } : {});
  if (learners) run.runId += `-learners${learners}`;
  const dir = path.resolve('submission/backtest/runs');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${run.runId}.json`), JSON.stringify(run, null, 2));
  const md = toMarkdown(run);
  writeFileSync(path.join(dir, `${run.runId}.md`), md);
  // LATEST.md is always the spec configuration; cohort-size variants are sensitivity analyses only.
  if (!learners) writeFileSync(path.resolve('submission/backtest/LATEST.md'), md);
  console.log(md);
}
