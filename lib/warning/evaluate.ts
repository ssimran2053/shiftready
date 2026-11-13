// evaluateUnitWarning: the pure early-warning rule. Source: SDD §9.2, SRS §4.9.
// REQ-FUNC-075 to 083, 091. No model, clock, or database access (see .claude/rules/safety-logic.md).

import { C } from '@/lib/config/constants';
import { DAYS, parseInstant, weekKey, weekStartInstant } from './time';
import {
  CUE_FAMILIES,
  type CueFamily,
  type CueResult,
  type FamilyResult,
  type FeedName,
  type SignalBResult,
  type SignalState,
  type UnitWarningInputs,
  type UnitWarningResult,
  type WarningLevel,
} from './types';

export const RULE_VERSION = 'uew-1.0';

const MISS_VERDICTS = new Set(['missed', 'blocked_by_unrecognized_cue']);

export function evaluateUnitWarning(i: UnitWarningInputs, asOf: Date): UnitWarningResult {
  const now = asOf.getTime();
  if (Number.isNaN(now)) throw new Error('asOf is not a valid date');
  const tz = i.timezone;

  // Feed freshness. A feed is missing when it has never reported, or last reported over 14 days ago.
  // A timestamp after asOf isn't data available at asOf (REQ-FUNC-102), so it also counts as missing.
  const missingFeeds: FeedName[] = [];
  const simLast = i.feeds.simulationLastAt ? parseInstant(i.feeds.simulationLastAt) : null;
  const simMissing = simLast === null || simLast > now || now - simLast > DAYS(C.FEED_STALE_DAYS);
  if (simMissing) missingFeeds.push('simulation');
  const hb = i.feeds.incident.lastHeartbeatAt ? parseInstant(i.feeds.incident.lastHeartbeatAt) : null;
  const incidentMissing = hb === null || hb > now || now - hb > DAYS(C.FEED_STALE_DAYS);
  if (incidentMissing) missingFeeds.push('incident');
  const stale = missingFeeds.length > 0;

  const curWeek = weekKey(now, tz);
  const curWeekStart = weekStartInstant(curWeek, tz);
  const firstBaselineWeekStart = weekStartInstant(curWeek - C.INCIDENT_BASELINE_WEEKS, tz);
  const coverageStart = i.feeds.incident.coverageStart ? parseInstant(i.feeds.incident.coverageStart) : null;

  // Only data available at asOf is used (REQ-FUNC-102).
  const windowStart = now - DAYS(C.CVI_WINDOW_DAYS);
  const pairingStart = now - DAYS(C.ALERT_PAIRING_DAYS);
  const cooldownStart = now - DAYS(C.ALERT_COOLDOWN_DAYS);

  const families: FamilyResult[] = CUE_FAMILIES.map((family) => {
    // ---- Signal A: simulation cue misses ----
    const cueResults: CueResult[] = i.cues
      .filter((c) => c.cueFamily === family && c.critical)
      .map((c) => evaluateCue(c, windowStart, now));
    // SDD §9.2: A is computed from the rows whatever the feed status; a stale feed only caps the level.
    let aState: SignalState;
    if (cueResults.some((r) => r.fires)) aState = 'fires';
    else if (cueResults.some((r) => !r.belowMinGroup)) aState = 'quiet';
    else aState = 'insufficient_baseline';

    // ---- Signal B: synthetic incident reports ----
    const signalB = evaluateSignalB(i, family, {
      now,
      tz,
      curWeek,
      curWeekStart,
      firstBaselineWeekStart,
      coverageStart,
      incidentMissing,
    });

    const firedRecently = (sig: 'A' | 'B') =>
      i.priorSignals.some(
        (p) =>
          p.cueFamily === family &&
          p.signal === sig &&
          parseInstant(p.firedAt) > pairingStart &&
          parseInstant(p.firedAt) <= now,
      );
    const aFires = aState === 'fires';
    const bFires = signalB.state === 'fires';
    const aRecent = aFires || firedRecently('A');
    const bRecent = bFires || firedRecently('B');

    let level: WarningLevel = 'none';
    if (!stale && aRecent && bRecent) level = 'alert';
    else if (aFires || bFires) level = 'watch';
    if (stale && level === 'alert') level = 'watch'; // REQ-FUNC-083

    const bannerInCooldown = i.priorBanners.some(
      (b) =>
        b.cueFamily === family &&
        b.level === 'alert' &&
        parseInstant(b.shownAt) > cooldownStart &&
        parseInstant(b.shownAt) <= now,
    );
    const banner = level === 'alert' && !bannerInCooldown;

    return { cueFamily: family, level, signalA: { state: aState, cues: cueResults }, signalB, aRecent, bRecent, banner };
  });

  return { unitId: i.unitId, asOf: asOf.toISOString(), ruleVersion: RULE_VERSION, stale, missingFeeds, families };
}

function evaluateCue(c: UnitWarningInputs['cues'][number], windowStart: number, now: number): CueResult {
  // Latest submitted attempt per learner inside (asOf − 7d, asOf] (REQ-FUNC-077).
  const latest = new Map<string, (typeof c.latestByLearner)[number]>();
  for (const row of c.latestByLearner) {
    const t = parseInstant(row.submittedAt);
    if (t <= windowStart || t > now) continue;
    const prev = latest.get(row.pseudonymId);
    if (!prev || parseInstant(prev.submittedAt) < t) latest.set(row.pseudonymId, row);
  }
  let active = 0;
  let misses = 0;
  let partials = 0;
  let excludedPendingReview = 0;
  for (const row of latest.values()) {
    if (row.pendingReview) {
      excludedPendingReview++; // REQ-FUNC-078
      continue;
    }
    active++;
    if (MISS_VERDICTS.has(row.verdict)) misses++;
    else if (row.verdict === 'partial') partials++;
  }
  const cvi = active === 0 ? null : (misses / active) * C.WEIGHT_CRITICAL;
  const belowMinGroup = active < C.MIN_GROUP_SIZE;
  const fires = !belowMinGroup && cvi !== null && cvi > C.CVI_THRESHOLD; // REQ-FUNC-079, strictly above
  return { cueItemId: c.cueItemId, active, misses, partials, excludedPendingReview, cvi, fires, belowMinGroup };
}

function evaluateSignalB(
  i: UnitWarningInputs,
  family: CueFamily,
  ctx: {
    now: number;
    tz: string;
    curWeek: number;
    curWeekStart: number;
    firstBaselineWeekStart: number;
    coverageStart: number | null;
    incidentMissing: boolean;
  },
): SignalBResult {
  const base: SignalBResult = {
    state: 'unavailable',
    weekStart: new Date(ctx.curWeekStart).toISOString(),
    count: 0,
    baselineWeeklyCounts: [],
    baselineMean: null,
    baselineSd: null,
    threshold: null,
  };

  // Weekly counting uses reported_at (SRS §6.5). Only reports known by asOf count.
  const weekCounts = new Map<number, number>();
  for (const inc of i.incidents) {
    if (inc.cueFamily !== family) continue;
    const r = parseInstant(inc.reportedAt);
    if (r > ctx.now) continue;
    const k = weekKey(r, ctx.tz);
    weekCounts.set(k, (weekCounts.get(k) ?? 0) + 1);
  }
  const count = weekCounts.get(ctx.curWeek) ?? 0;
  base.count = count;

  if (ctx.incidentMissing) return base; // unavailable
  // Coverage comes from feed metadata, not incident rows: need 8 complete prior weeks.
  if (ctx.coverageStart === null || ctx.coverageStart > ctx.firstBaselineWeekStart) {
    return { ...base, state: 'insufficient_baseline' }; // REQ-FUNC-081
  }

  const prior: number[] = [];
  for (let k = ctx.curWeek - C.INCIDENT_BASELINE_WEEKS; k < ctx.curWeek; k++) prior.push(weekCounts.get(k) ?? 0);
  const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
  const sd = Math.sqrt(prior.reduce((a, b) => a + (b - mean) ** 2, 0) / prior.length); // population SD
  const threshold = mean + C.INCIDENT_SD_MULTIPLIER * Math.max(sd, C.INCIDENT_MIN_SD);
  const fires = count >= C.INCIDENT_MIN_COUNT && count > threshold; // REQ-FUNC-080
  return {
    ...base,
    state: fires ? 'fires' : 'quiet',
    baselineWeeklyCounts: prior,
    baselineMean: mean,
    baselineSd: sd,
    threshold,
  };
}
