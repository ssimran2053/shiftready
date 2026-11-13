// E1: seeded synthetic incident reports for the demo units.
// Source: SRS §6.4, §6.5 (REQ-FUNC-070, 071, 073, 074), 06a §7.2. No learner or patient identity, no free text.
// Weekly totals come from content/incidents/plan.json. The seed drives timestamps, baseline categories,
// severity, and (through the timestamp) shift. Thresholds are never computed here: lib/warning/evaluate.ts owns them.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { C } from '@/lib/config/constants';
import { weekKey, weekStartInstant } from '@/lib/warning/time';
import { CATEGORY_FAMILY, CUE_FAMILIES, type CueFamily, type IncidentCategory } from '@/lib/warning/types';
import { rng, type Rng } from './backtest/generate';

export const INCIDENT_GENERATOR_VERSION = 'inc-gen-1.0';
export const DEFAULT_PLAN_PATH = 'content/incidents/plan.json';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** Hours between an incident and its report. Synthetic choice. */
const REPORT_DELAY_HOURS: [number, number] = [1, 48];
/** Demo seed has no `severe` rows (Sim, Nov 12). The back-test generator keeps its own severe events. */
const SEVERITY_WEIGHTS: Array<[Severity, number]> = [
  ['no_harm', 0.55],
  ['minor', 0.35],
  ['moderate', 0.1],
];

export type Severity = 'no_harm' | 'minor' | 'moderate' | 'severe';
export type Shift = 'day' | 'night';

/** One row of `incident_reports` minus `id` and `unit_id` (SRS §6.5). */
export type IncidentRow = {
  occurred_at: string;
  reported_at: string;
  category: IncidentCategory;
  cue_family: CueFamily;
  severity: Severity;
  shift: Shift;
  is_synthetic: true;
  generator_seed: number;
  source: 'seed';
};

export type UnitIncidents = {
  unitName: string;
  feed: { coverage_start: string; last_heartbeat_at: string };
  incidents: IncidentRow[];
};

type WeeklyPlan = { baseline: number[]; current: number };
type PinnedUnit = {
  name: string;
  mode: 'pinned';
  weekly: Record<CueFamily, WeeklyPlan>;
  currentCategories?: Partial<Record<CueFamily, Partial<Record<IncidentCategory, number>>>>;
};
type SeededUnit = { name: string; mode: 'seeded'; maxPerFamilyPerWeek: number };
export type IncidentPlan = {
  seed: number;
  timezone: string;
  coverageStartLocalDate: string;
  baselineWeekStarts: string[];
  currentWeekStart: string;
  units: Array<PinnedUnit | SeededUnit>;
};

const CATEGORIES_BY_FAMILY = Object.fromEntries(
  CUE_FAMILIES.map((f) => [f, (Object.keys(CATEGORY_FAMILY) as IncidentCategory[]).filter((c) => CATEGORY_FAMILY[c] === f)]),
) as Record<CueFamily, IncidentCategory[]>;

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Week key of a local calendar date `YYYY-MM-DD`. Throws unless the date is a Monday. */
function mondayWeekKey(localDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!m) throw new Error(`Incident plan: "${localDate}" is not a YYYY-MM-DD date`);
  const dayIndex = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS);
  if ((dayIndex + 3) % 7 !== 0) throw new Error(`Incident plan: ${localDate} is not a Monday`);
  return (dayIndex + 3) / 7;
}

/** Fails closed on any plan that doesn't line up with the rule's baseline length or the category map. */
export function validatePlan(plan: IncidentPlan): { coverageWeek: number } {
  const weeks = C.INCIDENT_BASELINE_WEEKS;
  if (!Number.isInteger(plan.seed)) throw new Error('Incident plan: seed must be an integer');
  const coverageWeek = mondayWeekKey(plan.coverageStartLocalDate);
  if (plan.baselineWeekStarts.length !== weeks) throw new Error(`Incident plan: need ${weeks} baselineWeekStarts`);
  plan.baselineWeekStarts.forEach((d, i) => {
    if (mondayWeekKey(d) !== coverageWeek + i) throw new Error(`Incident plan: baselineWeekStarts[${i}] = ${d} is out of sequence`);
  });
  if (mondayWeekKey(plan.currentWeekStart) !== coverageWeek + weeks) throw new Error('Incident plan: currentWeekStart must follow the baseline weeks');
  if (plan.units.length === 0) throw new Error('Incident plan: no units');

  for (const u of plan.units) {
    if (u.mode === 'seeded') {
      // A family can only fire at INCIDENT_MIN_COUNT or more, so stay strictly below it.
      if (!isCount(u.maxPerFamilyPerWeek) || u.maxPerFamilyPerWeek >= C.INCIDENT_MIN_COUNT) {
        throw new Error(`Incident plan: ${u.name} maxPerFamilyPerWeek must be below ${C.INCIDENT_MIN_COUNT}`);
      }
      continue;
    }
    for (const f of CUE_FAMILIES) {
      const w = u.weekly[f];
      if (!w || w.baseline.length !== weeks || !w.baseline.every(isCount) || !isCount(w.current)) {
        throw new Error(`Incident plan: ${u.name} ${f} needs ${weeks} baseline counts and a current count`);
      }
    }
    for (const [f, split] of Object.entries(u.currentCategories ?? {}) as Array<[CueFamily, Partial<Record<IncidentCategory, number>>]>) {
      let total = 0;
      for (const [cat, n] of Object.entries(split) as Array<[IncidentCategory, number]>) {
        if (CATEGORY_FAMILY[cat] !== f) throw new Error(`Incident plan: ${cat} does not belong to ${f}`);
        if (!isCount(n)) throw new Error(`Incident plan: ${u.name} ${cat} count is invalid`);
        total += n;
      }
      if (total !== u.weekly[f]?.current) throw new Error(`Incident plan: ${u.name} ${f} category split does not add up to the current count`);
    }
  }
  return { coverageWeek };
}

function localHour(instantMs: number, tz: string): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(instantMs)));
}

function pickSeverity(r: Rng): Severity {
  let x = r.next();
  for (const [s, w] of SEVERITY_WEIGHTS) {
    if (x < w) return s;
    x -= w;
  }
  return SEVERITY_WEIGHTS[0]![0];
}

/**
 * Pure and reproducible: same plan and asOf give the same rows (REQ-FUNC-074).
 * `asOf` is the demo evaluation instant (DEMO_AS_OF). It must fall in the plan's current week,
 * and no report is dated after it. The real clock is never read.
 */
export function generateIncidents(plan: IncidentPlan, asOf: Date): UnitIncidents[] {
  const now = asOf.getTime();
  if (Number.isNaN(now)) throw new Error('asOf is not a valid date');
  const { coverageWeek } = validatePlan(plan);
  const tz = plan.timezone;
  const weeks = C.INCIDENT_BASELINE_WEEKS;
  const currentWeek = coverageWeek + weeks;
  if (weekKey(now, tz) !== currentWeek) {
    throw new Error(`asOf ${asOf.toISOString()} is not in the plan's current week (starting ${plan.currentWeekStart})`);
  }
  const feed = {
    coverage_start: new Date(weekStartInstant(coverageWeek, tz)).toISOString(),
    last_heartbeat_at: asOf.toISOString(),
  };

  return plan.units.map((u, unitIndex) => {
    const r = rng(plan.seed + unitIndex); // one stream per unit, so editing one unit never shifts another
    const incidents: IncidentRow[] = [];
    for (let w = 0; w <= weeks; w++) {
      const start = weekStartInstant(coverageWeek + w, tz);
      const isCurrent = w === weeks;
      // Reports land inside their planned week. In the current week they stop at asOf.
      const end = isCurrent ? now : weekStartInstant(coverageWeek + w + 1, tz);
      for (const f of CUE_FAMILIES) {
        const n = u.mode === 'seeded' ? r.int(0, u.maxPerFamilyPerWeek) : isCurrent ? u.weekly[f].current : u.weekly[f].baseline[w]!;
        const split = u.mode === 'pinned' && isCurrent ? u.currentCategories?.[f] : undefined;
        const pinned: IncidentCategory[] = split
          ? (Object.entries(split) as Array<[IncidentCategory, number]>).flatMap(([cat, k]) => Array<IncidentCategory>(k).fill(cat))
          : [];
        for (let j = 0; j < n; j++) {
          const reportedAt = start + Math.floor((r.next() * (end - start)) / MINUTE_MS) * MINUTE_MS;
          const occurredAt = reportedAt - r.int(...REPORT_DELAY_HOURS) * HOUR_MS;
          const category = pinned[j] ?? r.pick(CATEGORIES_BY_FAMILY[f]);
          const hour = localHour(occurredAt, tz);
          incidents.push({
            occurred_at: new Date(occurredAt).toISOString(),
            reported_at: new Date(reportedAt).toISOString(),
            category,
            cue_family: f,
            severity: pickSeverity(r),
            shift: hour >= 7 && hour < 19 ? 'day' : 'night',
            is_synthetic: true,
            generator_seed: plan.seed,
            source: 'seed',
          });
        }
      }
    }
    incidents.sort((a, b) => a.reported_at.localeCompare(b.reported_at));
    return { unitName: u.name, feed, incidents };
  });
}

export function loadPlan(planPath: string = DEFAULT_PLAN_PATH): IncidentPlan {
  return JSON.parse(readFileSync(planPath, 'utf8')) as IncidentPlan;
}

type Sql = ReturnType<typeof postgres>;

/**
 * Replaces the unit's seeded incident rows and upserts its feed status in one transaction. Idempotent.
 * Back-test rows (`source = 'backtest'`) are left alone. Returns the number of rows written.
 */
export async function writeIncidents(sql: Sql, unitId: string, unit: UnitIncidents): Promise<number> {
  return sql.begin(async (tx) => {
    await tx`delete from incident_reports where unit_id = ${unitId} and source = 'seed'`;
    if (unit.incidents.length > 0) {
      const rows = unit.incidents.map((i) => ({ unit_id: unitId, ...i }));
      await tx`insert into incident_reports ${tx(rows, 'unit_id', 'occurred_at', 'reported_at', 'category', 'cue_family', 'severity', 'shift', 'is_synthetic', 'generator_seed', 'source')}`;
    }
    await tx`
      insert into incident_feed_status (unit_id, coverage_start, last_heartbeat_at)
      values (${unitId}, ${unit.feed.coverage_start}, ${unit.feed.last_heartbeat_at})
      on conflict (unit_id) do update set
        coverage_start = excluded.coverage_start,
        last_heartbeat_at = excluded.last_heartbeat_at`;
    return unit.incidents.length;
  }) as Promise<number>;
}

/** Weekly report counts per family, oldest week first, current week last. For the CLI and tests. */
export function weeklyCounts(unit: UnitIncidents, plan: IncidentPlan): Record<CueFamily, number[]> {
  const first = mondayWeekKey(plan.coverageStartLocalDate);
  const out = Object.fromEntries(CUE_FAMILIES.map((f) => [f, Array<number>(C.INCIDENT_BASELINE_WEEKS + 1).fill(0)])) as Record<CueFamily, number[]>;
  for (const i of unit.incidents) out[i.cue_family][weekKey(Date.parse(i.reported_at), plan.timezone) - first]!++;
  return out;
}

// CLI (dry run, no database): tsx scripts/incidents.ts [--as-of <ISO>] [--plan <path>]
// The database write happens in the seed script (A2), which knows the unit ids.
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : undefined;
  };
  const asOfRaw = arg('--as-of') ?? process.env.DEMO_AS_OF;
  if (!asOfRaw) throw new Error('Pass --as-of <ISO timestamp> or set DEMO_AS_OF');
  const plan = loadPlan(arg('--plan') ?? DEFAULT_PLAN_PATH);
  for (const unit of generateIncidents(plan, new Date(asOfRaw))) {
    console.log(`${unit.unitName}: ${unit.incidents.length} synthetic reports, seed ${plan.seed}, coverage from ${unit.feed.coverage_start}`);
    for (const [family, counts] of Object.entries(weeklyCounts(unit, plan))) {
      console.log(`  ${family.padEnd(26)} ${counts.slice(0, -1).join(',')} | current ${counts.at(-1)}`);
    }
  }
}
