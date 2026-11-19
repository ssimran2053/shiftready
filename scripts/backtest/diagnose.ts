// pnpm tsx scripts/backtest/diagnose.ts
// Explains the multi-seed back-test (REQ-FUNC-107): why affected units were missed and what kind of
// false Alert episodes occurred. Read-only analysis of the same rule, generator, replay and seeds as
// `pnpm backtest --multi`; it changes no metric. Writes submission/backtest/DIAGNOSTIC.md.

import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_CONFIG, GENERATOR_VERSION, generate, type BacktestConfig } from '@/scripts/backtest/generate';
import { applyMode, replay } from '@/scripts/backtest/replay';
import { aggregate, alertEpisodes, scoreTimeline } from '@/scripts/backtest/score';
import { RULE_VERSION } from '@/lib/warning/evaluate';

export const DIAGNOSTIC_SEEDS = [2026, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export type Diagnostic = {
  injected: number;
  detectedBeforeEvent: number;
  flaggedByEventWeek: number;
  /** Missed units, by which signal fired at a weekly check from onset to the week before the event. */
  missed: { neither: number; practiceOnly: number; incidentsOnly: number; bothAdjacentWeeks: number; bothFurtherApart: number };
  /** False Alert episodes under the strict back-test definition, split by kind. */
  falseEpisodes: { control: number; wrongFamilyOrBeforeOnset: number; lateFirstEventWeek: number; lateFirstAfterEvent: number; repeatAfterEarlierAlert: number };
};

export function diagnose(seeds: number[]): Diagnostic {
  const d: Diagnostic = {
    injected: 0,
    detectedBeforeEvent: 0,
    flaggedByEventWeek: 0,
    missed: { neither: 0, practiceOnly: 0, incidentsOnly: 0, bothAdjacentWeeks: 0, bothFurtherApart: 0 },
    falseEpisodes: { control: 0, wrongFamilyOrBeforeOnset: 0, lateFirstEventWeek: 0, lateFirstAfterEvent: 0, repeatAfterEarlierAlert: 0 },
  };
  let strictDetected = 0;
  let strictFalse = 0;
  for (const seed of seeds) {
    const config: BacktestConfig = { ...DEFAULT_CONFIG, seed };
    const { timelines, truth } = generate(config);
    const scores = timelines.map((t, i) => {
      const tr = truth[i]!;
      const weeks = replay(applyMode(t, 'full', seed), config.timezone);
      const episodes = alertEpisodes(weeks);
      if (tr.kind === 'control') d.falseEpisodes.control += episodes.length;
      else {
        d.injected++;
        // Episodes for the injected family from onset on, earliest first.
        const own = episodes.filter((e) => e.family === tr.family && e.startWeek >= tr.onsetWeek!).sort((a, b) => a.startWeek - b.startWeek);
        d.falseEpisodes.wrongFamilyOrBeforeOnset += episodes.length - own.length;
        const detected = own.some((e) => e.startWeek < tr.eventWeek!);
        if (detected) d.detectedBeforeEvent++;
        if (own.some((e) => e.startWeek <= tr.eventWeek!)) d.flaggedByEventWeek++;
        own.forEach((e, k) => {
          if (e.startWeek < tr.eventWeek!) return; // before the event: the true positive, or a repeat that counts as neither
          if (k > 0) d.falseEpisodes.repeatAfterEarlierAlert++;
          else if (e.startWeek === tr.eventWeek) d.falseEpisodes.lateFirstEventWeek++;
          else d.falseEpisodes.lateFirstAfterEvent++;
        });
        if (!detected) {
          const a: number[] = [];
          const b: number[] = [];
          for (const w of weeks) {
            if (w.week < tr.onsetWeek! || w.week >= tr.eventWeek!) continue;
            const f = w.result.families.find((x) => x.cueFamily === tr.family)!;
            if (f.signalA.state === 'fires') a.push(w.week);
            if (f.signalB.state === 'fires') b.push(w.week);
          }
          if (!a.length && !b.length) d.missed.neither++;
          else if (!b.length) d.missed.practiceOnly++;
          else if (!a.length) d.missed.incidentsOnly++;
          else if (a.some((x) => b.some((y) => Math.abs(x - y) === 1))) d.missed.bothAdjacentWeeks++;
          else d.missed.bothFurtherApart++;
        }
      }
      return scoreTimeline(weeks, tr);
    });
    const m = aggregate(scores, config.weeks);
    strictDetected += m.sensitivity.detected;
    strictFalse += m.ppv.allAlerts - m.ppv.truePositive;
  }
  // The breakdown must add up to the headline back-test counts, or it explains something else.
  const missedTotal = Object.values(d.missed).reduce((x, y) => x + y, 0);
  const falseTotal = Object.values(d.falseEpisodes).reduce((x, y) => x + y, 0);
  if (d.detectedBeforeEvent !== strictDetected || missedTotal !== d.injected - strictDetected || falseTotal !== strictFalse) {
    throw new Error('diagnostic does not reconcile with the back-test scores');
  }
  return d;
}

export function diagnosticMarkdown(d: Diagnostic, seeds: number[], revision: string): string {
  const missed = d.injected - d.detectedBeforeEvent;
  const f = d.falseEpisodes;
  const falseTotal = f.control + f.wrongFamilyOrBeforeOnset + f.lateFirstEventWeek + f.lateFirstAfterEvent + f.repeatAfterEarlierAlert;
  return [
    '# Back-test diagnostic: missed units and false Alert episodes',
    '',
    '> The generator and alert rule share assumptions. This tests the logic, not real-world prediction.',
    '',
    `Command: \`pnpm tsx scripts/backtest/diagnose.ts\` · seeds ${seeds.join(', ')} · full data · rule ${RULE_VERSION} · generator ${GENERATOR_VERSION} · code revision ${revision}`,
    '',
    'Counts are pooled over the seeds, from the same weekly replay and strict definitions as `MULTI_SEED.md`. The script stops if they do not add up to the back-test scores. All data is synthetic; numbers are modeled.',
    '',
    `Affected units: ${d.injected}. First Alert before the event week: ${d.detectedBeforeEvent}. Missed: ${missed}. Flagged for the correct family by the event week (includes that week): ${d.flaggedByEventWeek}.`,
    '',
    `## Why ${missed} affected units were missed`,
    '',
    'Which signal fired for the affected cue family at a weekly check, from onset to the week before the event.',
    '',
    '| What fired before the event | Units |',
    '|---|---|',
    `| Only practice misses (Signal A) | ${d.missed.practiceOnly} |`,
    `| Neither signal | ${d.missed.neither} |`,
    `| Only incident reports (Signal B) | ${d.missed.incidentsOnly} |`,
    `| Both, in adjacent weeks | ${d.missed.bothAdjacentWeeks} |`,
    `| Both, two or more weeks apart | ${d.missed.bothFurtherApart} |`,
    '',
    `At most one of the two signals fired in ${d.missed.practiceOnly + d.missed.neither + d.missed.incidentsOnly} of ${missed} missed units.`,
    '',
    `## Where ${falseTotal} false Alert episodes came from`,
    '',
    '| Kind | Episodes |',
    '|---|---|',
    `| First Alert for the correct problem, in the event week | ${f.lateFirstEventWeek} |`,
    `| First Alert for the correct problem, after the event week | ${f.lateFirstAfterEvent} |`,
    `| Repeat after an earlier Alert for the same problem | ${f.repeatAfterEarlierAlert} |`,
    `| Control unit | ${f.control} |`,
    `| Affected unit, other family or before onset | ${f.wrongFamilyOrBeforeOnset} |`,
    '',
    `Late first Alerts for the correct problem: ${f.lateFirstEventWeek + f.lateFirstAfterEvent} of ${falseTotal}.`,
    '',
  ].join('\n');
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const sh = (cmd: string) => execSync(cmd, { encoding: 'utf8' }).trim();
  const dirty = sh('git status --porcelain -- lib scripts').split('\n').some((l) => l !== '' && !l.endsWith('.DS_Store'));
  const revision = `\`${sh('git rev-parse --short HEAD')}\`${dirty ? ' with uncommitted changes under lib/ or scripts/' : ''}`;
  const md = diagnosticMarkdown(diagnose(DIAGNOSTIC_SEEDS), DIAGNOSTIC_SEEDS, revision);
  writeFileSync(path.resolve('submission/backtest/DIAGNOSTIC.md'), md);
  console.log(md);
}
