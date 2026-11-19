// Ticket E4 (REQ-FUNC-125; reads REQ-FUNC-077, 078, 083, 087, 089). Source: SDD §9.3, CHANGELOG 2026-11-13 (E4).
//
// Two sides, kept apart on purpose:
//   Compute: `pnpm seed` builds the inputs from the database at DEMO_AS_OF, runs the pure rule, and stores one
//            snapshot per cue family in `unit_warnings`. Nothing else computes a warning.
//   Read:    the API and the educator pages read those stored snapshots. A read never evaluates and never writes.
//
// This file must not import lib/api.ts: the seed script loads it. The route wiring is in lib/warning/api.ts.

import { createHash } from 'node:crypto';
import type postgres from 'postgres';
import { C } from '@/lib/config/constants';
import { isUuid, type Session } from '@/lib/auth';
import { formatPercent, GROUP_TOO_SMALL, NOT_FOR_EMPLOYMENT, toView, type FamilyView, type UnitWarningView } from './display';
import { evaluateUnitWarning, RULE_VERSION } from './evaluate';
import {
  CUE_FAMILIES,
  type CueFamily,
  type FamilyResult,
  type FeedName,
  type SignalState,
  type UnitWarningInputs,
  type UnitWarningResult,
  type Verdict,
  type WarningLevel,
} from './types';

type Sql = ReturnType<typeof postgres>;

/** Fixed server configuration for the extra suppressed card on the educator page (Sim, Nov 13). Never from a request. */
export const DEMO_SUPPRESSED_UNIT = '3 North Telemetry';

export const WARNINGS_UNAVAILABLE = 'Early warning data is not available yet.';

/** The fixed demo evaluation instant (REQ-FUNC-125). No default: an unset or invalid value is an error. */
export function demoAsOf(env: Record<string, string | undefined> = process.env): Date {
  const raw = env.DEMO_AS_OF;
  if (!raw || raw.trim() === '') throw new Error('DEMO_AS_OF is not set (see .env.example).');
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) throw new Error('DEMO_AS_OF is not a valid timestamp.');
  return d;
}

/**
 * Why a whole unit view is withheld.
 * - `group_below_minimum`: the unit's training roster is under MIN_GROUP_SIZE (REQ-FUNC-087).
 * - `no_applicable_key`: the roster is large enough, but no approved hand-off key belongs to the unit, so
 *   nothing was measured. This is not "group too small" and is never shown as that.
 */
export type Suppression = 'group_below_minimum' | 'no_applicable_key' | null;

export type UnitMeta = {
  asOf: string;
  timezone: string;
  stale: boolean;
  missingFeeds: FeedName[];
  /**
   * Training roster: profiles with role `learner` assigned to the unit, not counting temporary guest
   * profiles (rows in `guest_profiles`). Seeded fixtures count whether or not they have attempts.
   */
  rosterLearners: number;
  /** Critical items of approved hand-off keys on approved scenarios that belong to this unit. */
  applicableCues: number;
  suppression: Suppression;
};

const THRESHOLDS = Object.freeze({
  WEIGHT_CRITICAL: C.WEIGHT_CRITICAL,
  CVI_THRESHOLD: C.CVI_THRESHOLD,
  CVI_WINDOW_DAYS: C.CVI_WINDOW_DAYS,
  MIN_GROUP_SIZE: C.MIN_GROUP_SIZE,
  INCIDENT_BASELINE_WEEKS: C.INCIDENT_BASELINE_WEEKS,
  INCIDENT_SD_MULTIPLIER: C.INCIDENT_SD_MULTIPLIER,
  INCIDENT_MIN_SD: C.INCIDENT_MIN_SD,
  INCIDENT_MIN_COUNT: C.INCIDENT_MIN_COUNT,
  ALERT_PAIRING_DAYS: C.ALERT_PAIRING_DAYS,
  ALERT_COOLDOWN_DAYS: C.ALERT_COOLDOWN_DAYS,
  FEED_STALE_DAYS: C.FEED_STALE_DAYS,
});

/** What `unit_warnings.summary_json` holds. Aggregates only: no learner id or name (REQ-FUNC-089). */
export type WarningSnapshot = {
  family: FamilyResult;
  unit: UnitMeta;
  thresholds: Record<string, number>;
  /** SHA-256 of the canonical JSON of rule version, family, unit and thresholds. */
  evidenceHash: string;
};

/** JSON with object keys sorted at every depth, so equal evidence always gives equal text. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(',')}}`;
}

export function evidenceHash(s: Pick<WarningSnapshot, 'family' | 'unit' | 'thresholds'>): string {
  return createHash('sha256')
    .update(canonicalJson({ ruleVersion: RULE_VERSION, family: s.family, unit: s.unit, thresholds: s.thresholds }))
    .digest('hex');
}

// ---------------------------------------------------------------------------------------------------------
// Compute side
// ---------------------------------------------------------------------------------------------------------

type InputRow = {
  name: string;
  timezone: string;
  is_demo: boolean;
  roster: number;
  cues: Array<{ id: string; family: CueFamily }>;
  results: Array<{ item: string; learner: string; at: string; verdict: Verdict; pending: boolean }>;
  sim_last: Date | null;
  incidents: Array<{ reported: string; occurred: string; family: CueFamily }>;
  feed: { coverage: string; heartbeat: string } | null;
  prior: Array<{ family: CueFamily; level: WarningLevel; as_of: string; a: string; b: string; shown: string | null }>;
};

const iso = (t: string | Date): string => {
  const d = t instanceof Date ? t : new Date(t);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid timestamp from the database: ${String(t)}`);
  return d.toISOString();
};

export type BuiltInputs = { inputs: UnitWarningInputs; unitName: string; isDemo: boolean; rosterLearners: number };

/**
 * Builds the rule's inputs for one unit. Everything is read in ONE statement, so all parts come from the
 * same database snapshot.
 *
 * - Cues: critical items of approved hand-off keys whose scenario is approved and belongs to this unit.
 *   A unit never borrows another unit's key.
 * - Results: submitted, scored hand-off attempts on those scenarios by the unit's learners, at or before `asOf`.
 *   Demo units read only `is_synthetic_seed` attempts, so guest practice can't move the demo Alert (SDD §9.3).
 * - pendingReview: `needs_review and reviewed_at is null` (REQ-FUNC-078).
 * - simulationLastAt: the latest `submitted_at` among those same attempts, or null.
 * - The incident feed row is passed through as stored. A heartbeat after `asOf`, or no row, is not turned into
 *   valid history: the rule counts it as a missing feed (KNOWN_ISSUES R01, C01).
 * - Prior signals and banners: only snapshots with an earlier `as_of`.
 */
export async function buildWarningInputs(sql: Sql, unitId: string, asOf: Date): Promise<BuiltInputs> {
  const rows = await sql<InputRow[]>`
    with unit as (select id, name, timezone, is_demo from units where id = ${unitId}),
    cue as (
      select k.id, k.cue_family, sk.scenario_id
        from scoring_key_items k
        join scoring_keys sk on sk.id = k.key_id
        join scenarios s on s.id = sk.scenario_id
       where k.critical and sk.purpose = 'handoff' and sk.status = 'approved'
         and s.status = 'approved' and s.unit_id = ${unitId}
    ),
    att as (
      select a.id, a.learner_id, a.submitted_at
        from attempts a
        join profiles p on p.id = a.learner_id
        join unit u on true
       where p.role = 'learner' and p.unit_id = ${unitId}
         and a.kind = 'handoff' and a.status = 'submitted' and a.scoring_status = 'succeeded'
         and a.submitted_at <= ${asOf}
         and a.scenario_id in (select scenario_id from cue)
         and (a.is_synthetic_seed or not u.is_demo)
    )
    select u.name, u.timezone, u.is_demo,
      (select count(*)::int from profiles p
        where p.role = 'learner' and p.unit_id = ${unitId}
          and not exists (select 1 from guest_profiles g where g.profile_id = p.id)) as roster,
      (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'family', c.cue_family) order by c.id), '[]'::jsonb) from cue c) as cues,
      (select coalesce(jsonb_agg(jsonb_build_object(
                'item', fi.key_item_id, 'learner', a.learner_id, 'at', a.submitted_at,
                'verdict', fi.verdict, 'pending', (fi.needs_review and fi.reviewed_at is null))), '[]'::jsonb)
         from att a
         join feedback f on f.attempt_id = a.id
         join feedback_items fi on fi.feedback_id = f.id
        where fi.key_item_id in (select id from cue)) as results,
      (select max(a.submitted_at) from att a) as sim_last,
      (select coalesce(jsonb_agg(jsonb_build_object('reported', i.reported_at, 'occurred', i.occurred_at, 'family', i.cue_family)), '[]'::jsonb)
         from incident_reports i where i.unit_id = ${unitId} and i.reported_at <= ${asOf}) as incidents,
      (select jsonb_build_object('coverage', s.coverage_start, 'heartbeat', s.last_heartbeat_at)
         from incident_feed_status s where s.unit_id = ${unitId}) as feed,
      (select coalesce(jsonb_agg(jsonb_build_object(
                'family', w.cue_family, 'level', w.level, 'as_of', w.as_of,
                'a', w.signal_a, 'b', w.signal_b, 'shown', w.banner_shown_at)), '[]'::jsonb)
         from unit_warnings w
        where w.unit_id = ${unitId} and w.rule_version = ${RULE_VERSION} and w.as_of < ${asOf}) as prior
    from unit u`;
  const r = rows[0];
  if (!r) throw new Error(`Unknown unit ${unitId}`);

  const priorSignals: UnitWarningInputs['priorSignals'] = [];
  const priorBanners: UnitWarningInputs['priorBanners'] = [];
  for (const p of r.prior) {
    if (p.a === 'fires') priorSignals.push({ cueFamily: p.family, signal: 'A', firedAt: iso(p.as_of) });
    if (p.b === 'fires') priorSignals.push({ cueFamily: p.family, signal: 'B', firedAt: iso(p.as_of) });
    // Only a recorded display event counts as a shown banner. The seed never records one.
    if (p.shown && p.level !== 'none') priorBanners.push({ cueFamily: p.family, level: p.level, shownAt: iso(p.shown) });
  }

  const inputs: UnitWarningInputs = {
    unitId,
    cues: r.cues.map((c) => ({
      cueItemId: c.id,
      cueFamily: c.family,
      critical: true,
      latestByLearner: r.results
        .filter((x) => x.item === c.id)
        .map((x) => ({ pseudonymId: x.learner, submittedAt: iso(x.at), verdict: x.verdict, pendingReview: x.pending })),
    })),
    incidents: r.incidents.map((i) => ({ reportedAt: iso(i.reported), occurredAt: iso(i.occurred), cueFamily: i.family })),
    timezone: r.timezone,
    feeds: {
      simulationLastAt: r.sim_last ? iso(r.sim_last) : null,
      incident: { coverageStart: r.feed ? iso(r.feed.coverage) : null, lastHeartbeatAt: r.feed ? iso(r.feed.heartbeat) : null },
    },
    priorSignals,
    priorBanners,
  };
  return { inputs, unitName: r.name, isDemo: r.is_demo, rosterLearners: r.roster };
}

/** Pure: the four snapshots for one unit from its built inputs. */
export function snapshotsFor(built: BuiltInputs, asOf: Date): { result: UnitWarningResult; snapshots: WarningSnapshot[] } {
  const result = evaluateUnitWarning(built.inputs, asOf);
  const applicableCues = built.inputs.cues.length;
  const suppression: Suppression =
    built.rosterLearners < C.MIN_GROUP_SIZE ? 'group_below_minimum' : applicableCues === 0 ? 'no_applicable_key' : null;
  const unit: UnitMeta = {
    asOf: result.asOf,
    timezone: built.inputs.timezone,
    stale: result.stale,
    missingFeeds: result.missingFeeds,
    rosterLearners: built.rosterLearners,
    applicableCues,
    suppression,
  };
  const snapshots = result.families.map((family) => {
    const body = { family, unit, thresholds: { ...THRESHOLDS } };
    return { ...body, evidenceHash: evidenceHash(body) };
  });
  return { result, snapshots };
}

export type StoredWarning = { unitId: string; cueFamily: CueFamily; id: string; level: WarningLevel; change: 'inserted' | 'unchanged' | 'updated' };

/** Thrown when a reseed would change evidence that a huddle already points at. No snapshot is changed. */
export class WarningSnapshotConflict extends Error {
  constructor(public readonly conflicts: Array<{ warningId: string; huddleId: string; huddleStatus: string }>) {
    super(
      `Warning evidence changed, but ${conflicts.length} huddle(s) point at the stored snapshot: ` +
        conflicts.map((c) => `warning ${c.warningId} <- huddle ${c.huddleId} (${c.huddleStatus})`).join('; ') +
        '. No warning snapshot was changed, so the stored snapshots are now older than the seed data. ' +
        'Decide what happens to those huddles, then run the seed again.',
    );
  }
}

/** One lock for every snapshot computation, so two seeds can't both create the first rows. */
export const COMPUTE_LOCK = 'shiftready:unit_warnings:compute';

type ExistingRow = { id: string; unit_id: string; cue_family: CueFamily; summary_json: Partial<WarningSnapshot> | null };

/**
 * Computes and stores the snapshots for all given units in ONE transaction.
 *
 * Order inside the transaction:
 *  1. Advisory lock: serializes every computation, first-time creation included.
 *  2. `select … for update` on the existing rows. A huddle insert holds a key-share lock on its warning row
 *     through the foreign key, which conflicts with `for update`: a concurrent attach has either committed
 *     before step 4 looks, or waits until this transaction ends.
 *  3. Read the inputs (one statement per unit) and evaluate.
 *  4. If any row whose evidence would change has a huddle, throw. Nothing has been written.
 *  5. Insert missing rows, leave identical rows alone, update changed rows in place. Ids never change.
 *
 * `banner_shown_at` is never written here: computing a snapshot is not showing a banner.
 */
export async function computeAndStoreUnitWarnings(sql: Sql, unitIds: string[], asOf: Date): Promise<StoredWarning[]> {
  if (Number.isNaN(asOf.getTime())) throw new Error('asOf is not a valid date');
  if (unitIds.length === 0) return [];
  const out = await sql.begin(async (txn) => {
    const tx = txn as unknown as Sql;
    await tx`select pg_advisory_xact_lock(hashtextextended(${COMPUTE_LOCK}, 0))`;
    const existing = await tx<ExistingRow[]>`
      select id, unit_id, cue_family, summary_json from unit_warnings
       where unit_id in ${tx(unitIds)} and as_of = ${asOf} and rule_version = ${RULE_VERSION}
       order by id
       for update`;
    const find = (unitId: string, family: CueFamily) => existing.find((e) => e.unit_id === unitId && e.cue_family === family);

    const plan: Array<{ unitId: string; snap: WarningSnapshot; row: ExistingRow | undefined }> = [];
    for (const unitId of unitIds) {
      const built = await buildWarningInputs(tx, unitId, asOf);
      for (const snap of snapshotsFor(built, asOf).snapshots) plan.push({ unitId, snap, row: find(unitId, snap.family.cueFamily) });
    }

    // Identical means the stored body itself hashes to the new evidence, not only that its hash field matches.
    const same = (row: ExistingRow, snap: WarningSnapshot): boolean => {
      const s = row.summary_json;
      if (!s || !s.family || !s.unit || !s.thresholds || s.evidenceHash !== snap.evidenceHash) return false;
      return evidenceHash(s as WarningSnapshot) === snap.evidenceHash;
    };
    const changed = plan.filter((p) => p.row && !same(p.row, p.snap));
    if (changed.length > 0) {
      const huddles = await tx<{ id: string; warning_id: string; status: string }[]>`
        select id, warning_id, status from preceptor_weekly_digests
         where warning_id in ${tx(changed.map((p) => p.row!.id))} order by id`;
      if (huddles.length > 0) {
        throw new WarningSnapshotConflict(huddles.map((h) => ({ warningId: h.warning_id, huddleId: h.id, huddleStatus: h.status })));
      }
    }

    const stored: StoredWarning[] = [];
    for (const p of plan) {
      const f = p.snap.family;
      const json = tx.json(p.snap as unknown as Parameters<Sql['json']>[0]);
      if (!p.row) {
        const [ins] = await tx<{ id: string }[]>`
          insert into unit_warnings (unit_id, cue_family, level, as_of, rule_version, summary_json, signal_a, signal_b)
          values (${p.unitId}, ${f.cueFamily}, ${f.level}, ${asOf}, ${RULE_VERSION}, ${json}, ${f.signalA.state}, ${f.signalB.state})
          returning id`;
        stored.push({ unitId: p.unitId, cueFamily: f.cueFamily, id: ins!.id, level: f.level, change: 'inserted' });
      } else if (same(p.row, p.snap)) {
        stored.push({ unitId: p.unitId, cueFamily: f.cueFamily, id: p.row.id, level: f.level, change: 'unchanged' });
      } else {
        await tx`
          update unit_warnings
             set level = ${f.level}, signal_a = ${f.signalA.state}, signal_b = ${f.signalB.state}, summary_json = ${json}
           where id = ${p.row.id}`;
        stored.push({ unitId: p.unitId, cueFamily: f.cueFamily, id: p.row.id, level: f.level, change: 'updated' });
      }
    }
    return stored;
  });
  return out as StoredWarning[];
}

// ---------------------------------------------------------------------------------------------------------
// Read side: stored snapshots only. No evaluation, no write.
// ---------------------------------------------------------------------------------------------------------

/** SDD §5.6. */
export type WarningSummary = {
  id: string;
  cueFamily: CueFamily;
  level: WarningLevel;
  displayPercent: string | null;
  incidentTrend: { current: number; baselineMean: number } | null;
  limitedBy: Array<'simulation_feed' | 'incident_feed'>;
};
export type UnitWarningsRes = {
  asOf: string;
  isDemoDate: boolean;
  suppressed: boolean;
  banners: WarningSummary[];
  others: WarningSummary[];
};

export type UnavailableReason = 'not_configured' | 'not_demo_unit' | 'not_computed' | 'incomplete_snapshot';
export type UnitWarningsRead =
  | { status: 'unavailable'; reason: UnavailableReason }
  | {
      status: 'ok';
      /** The API body. */
      res: UnitWarningsRes;
      /** The E3 view built from the same snapshot, for the educator page (banner text comes from display.ts). */
      view: UnitWarningView;
      suppression: Suppression;
      warningIds: Record<CueFamily, string>;
      /** The unit's IANA zone from the stored snapshot, for labeling `asOf` (REQ-FUNC-125). */
      timezone: string;
    };

export class WarningAccessError extends Error {}

/** Every read starts here: an educator who accepted the notice and has a unit. Callers can't pass a unit id. */
function educatorUnit(session: Session): string {
  if (session.role !== 'educator' || !session.noticeAccepted || !session.unitId) {
    throw new WarningAccessError('Early warning views need an educator session with the notice accepted.');
  }
  return session.unitId;
}

type SnapRow = { id: string; cue_family: CueFamily; level: WarningLevel; summary_json: WarningSnapshot };

/** The four stored snapshots of a unit at `asOf`, or null when any is missing, altered or inconsistent. */
async function storedSnapshots(sql: Sql, unitId: string, asOf: Date): Promise<SnapRow[] | null> {
  const rows = await sql<SnapRow[]>`
    select id, cue_family, level, summary_json from unit_warnings
     where unit_id = ${unitId} and as_of = ${asOf} and rule_version = ${RULE_VERSION}`;
  const ordered: SnapRow[] = [];
  for (const family of CUE_FAMILIES) {
    const row = rows.find((r) => r.cue_family === family);
    const s = row?.summary_json;
    if (!row || !s || !s.family || !s.unit || !s.thresholds || typeof s.evidenceHash !== 'string') return null;
    if (s.family.cueFamily !== family || s.family.level !== row.level) return null;
    if (evidenceHash(s) !== s.evidenceHash) return null;
    ordered.push(row);
  }
  const unitText = canonicalJson(ordered[0]!.summary_json.unit);
  if (ordered.some((r) => canonicalJson(r.summary_json.unit) !== unitText)) return null;
  return ordered;
}

function summarize(row: SnapRow): WarningSummary {
  const f = row.summary_json.family;
  const u = row.summary_json.unit;
  let displayPercent: string | null = null;
  if (u.suppression === null) {
    const shown = f.signalA.cues.filter((c) => !c.belowMinGroup && c.active > 0);
    const top = [...shown].sort((a, b) => b.misses / b.active - a.misses / a.active)[0];
    if (top) {
      const p = formatPercent(top.misses / top.active);
      displayPercent = /^\d/.test(p) ? `about ${p}` : p;
    }
  }
  return {
    id: row.id,
    cueFamily: f.cueFamily,
    level: f.level,
    displayPercent,
    incidentTrend: f.signalB.baselineMean === null ? null : { current: f.signalB.count, baselineMean: f.signalB.baselineMean },
    limitedBy: u.missingFeeds.map((m) => (m === 'simulation' ? 'simulation_feed' : 'incident_feed')),
  };
}

type Current =
  | { status: 'unavailable'; reason: UnavailableReason }
  | { status: 'ok'; unitName: string; isDemo: boolean; rows: SnapRow[]; meta: UnitMeta; view: UnitWarningView };

/** The unit's four valid stored snapshots at DEMO_AS_OF and the E3 view built from them. Read-only. */
async function currentSnapshots(sql: Sql, unitId: string, env: Record<string, string | undefined>): Promise<Current> {
  const [unit] = await sql<{ name: string; is_demo: boolean }[]>`select name, is_demo from units where id = ${unitId}`;
  // Only demo units have a computation in this build (the seed). Anything else has no stored result.
  if (!unit || !unit.is_demo) return { status: 'unavailable', reason: 'not_demo_unit' };
  let asOf: Date;
  try {
    asOf = demoAsOf(env);
  } catch {
    return { status: 'unavailable', reason: 'not_configured' };
  }
  const rows = await storedSnapshots(sql, unitId, asOf);
  if (!rows) return { status: 'unavailable', reason: 'not_computed' };

  const meta = rows[0]!.summary_json.unit;
  const result: UnitWarningResult = {
    unitId,
    asOf: meta.asOf,
    ruleVersion: RULE_VERSION,
    stale: meta.stale,
    missingFeeds: meta.missingFeeds,
    families: rows.map((r) => r.summary_json.family),
  };
  return { status: 'ok', unitName: unit.name, isDemo: unit.is_demo, rows, meta, view: toView(result, unit.name, { synthetic: true }) };
}

/** The educator's own unit, from the stored snapshot at DEMO_AS_OF. */
export async function readUnitWarnings(
  sql: Sql,
  session: Session,
  env: Record<string, string | undefined> = process.env,
): Promise<UnitWarningsRead> {
  const unitId = educatorUnit(session);
  const cur = await currentSnapshots(sql, unitId, env);
  if (cur.status !== 'ok') return cur;
  const { rows, meta, view } = cur;
  const byFamily = new Map(rows.map((r) => [r.cue_family, summarize(r)]));
  const bannerFamilies = new Set(view.banners.map((b) => b.cueFamily));
  const res: UnitWarningsRes = {
    asOf: meta.asOf,
    isDemoDate: cur.isDemo,
    suppressed: meta.suppression !== null,
    banners: view.banners.map((b) => byFamily.get(b.cueFamily)!),
    others: view.families.filter((f) => !bannerFamilies.has(f.cueFamily)).map((f) => byFamily.get(f.cueFamily)!),
  };
  const warningIds = Object.fromEntries(rows.map((r) => [r.cue_family, r.id])) as Record<CueFamily, string>;
  return { status: 'ok', res, view, suppression: meta.suppression, warningIds, timezone: meta.timezone };
}

// ---------------------------------------------------------------------------------------------------------
// Drill-down (ticket E5, REQ-FUNC-085, 086). One stored snapshot by id. No evaluation, no write.
// ---------------------------------------------------------------------------------------------------------

/** Signal B exactly as stored. Incident counts only: no learner data. */
export type SignalBEvidence = {
  state: SignalState;
  weekStart: string;
  count: number;
  /** Oldest first. Empty unless the stored state is `fires` or `quiet`. */
  baselineWeeklyCounts: number[];
  baselineMean: number | null;
  baselineSd: number | null;
  threshold: number | null;
};

export type WarningDetail = {
  id: string;
  cueFamily: CueFamily;
  unitName: string;
  asOf: string;
  isDemoDate: boolean;
  /** From the row's `rule_version` column. */
  ruleVersion: string;
  timezone: string;
  /** The constants stored with the snapshot when it was computed, never the current ones. */
  thresholds: Record<string, number>;
  disclaimer: typeof NOT_FOR_EMPLOYMENT;
  syntheticLabel: string;
  missingFeedsNotice: string | null;
  suppression: Suppression;
  /**
   * Null whenever the unit view is suppressed: then no level, count, percentage or incident figure leaves this
   * function. Otherwise `family` is the E3 view (rounded, per-cue suppression applied; a cue under the minimum
   * group carries no counts), and `signalB` holds the stored incident figures.
   */
  evidence: { family: FamilyView; signalB: SignalBEvidence; bannerText: string | null } | null;
  /**
   * K12 (REQ-FUNC-085). Scoring-key labels for the cues in `evidence`, by `cueItemId`, with the parent cue's
   * label when the cue depends on one. Read when the page is opened, never stored in the snapshot. Absent when
   * the unit view is suppressed or the evidence lists no cue; a cue with no key item has no entry.
   */
  cueNames?: Record<string, { label: string; dependsOn: string | null }>;
};

export type WarningDetailRead =
  | { status: 'ok'; detail: WarningDetail }
  | { status: 'not_found' }
  | { status: 'unavailable'; reason: UnavailableReason };

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const count = (v: unknown): v is number => finite(v) && Number.isInteger(v) && v >= 0;
const SIGNAL_STATES: readonly SignalState[] = ['fires', 'quiet', 'insufficient_baseline', 'unavailable'];

/** The stored Signal B, or null when a field its stored state requires is missing or malformed. */
function storedSignalB(snap: WarningSnapshot): SignalBEvidence | null {
  const b = snap.family.signalB as Partial<FamilyResult['signalB']> | undefined;
  if (!b || !SIGNAL_STATES.includes(b.state as SignalState)) return null;
  if (typeof b.weekStart !== 'string' || Number.isNaN(Date.parse(b.weekStart)) || !count(b.count)) return null;
  if (!Array.isArray(b.baselineWeeklyCounts) || !b.baselineWeeklyCounts.every(count)) return null;
  if (b.state === 'fires' || b.state === 'quiet') {
    // A computed baseline: every figure must be there, with as many weeks as the stored rule constant says.
    if (b.baselineWeeklyCounts.length !== snap.thresholds.INCIDENT_BASELINE_WEEKS) return null;
    if (!finite(b.baselineMean) || !finite(b.baselineSd) || !finite(b.threshold)) return null;
  } else {
    // No baseline was computed: figures must be absent, not half-present.
    if (b.baselineWeeklyCounts.length !== 0) return null;
    if (b.baselineMean !== null || b.baselineSd !== null || b.threshold !== null) return null;
  }
  return {
    state: b.state as SignalState,
    weekStart: b.weekStart,
    count: b.count,
    baselineWeeklyCounts: [...b.baselineWeeklyCounts],
    baselineMean: b.baselineMean ?? null,
    baselineSd: b.baselineSd ?? null,
    threshold: b.threshold ?? null,
  };
}

/**
 * One warning of the educator's own unit, by id, from the stored snapshot.
 * An unknown id, a malformed id and another unit's id all answer the same `not_found`.
 */
export async function readWarningDetail(
  sql: Sql,
  session: Session,
  id: string,
  env: Record<string, string | undefined> = process.env,
): Promise<WarningDetailRead> {
  const unitId = educatorUnit(session);
  if (!isUuid(id)) return { status: 'not_found' };
  const [own] = await sql<{ rule_version: string }[]>`
    select rule_version from unit_warnings where id = ${id} and unit_id = ${unitId}`;
  if (!own) return { status: 'not_found' };

  const cur = await currentSnapshots(sql, unitId, env);
  if (cur.status !== 'ok') return cur;
  const row = cur.rows.find((r) => r.id === id);
  if (!row) return { status: 'not_found' }; // the unit's row, but not a snapshot at the configured instant
  const snap = row.summary_json;
  const { meta, view } = cur;

  const incomplete: WarningDetailRead = { status: 'unavailable', reason: 'incomplete_snapshot' };
  if (typeof meta.asOf !== 'string' || Number.isNaN(Date.parse(meta.asOf)) || typeof meta.timezone !== 'string' || !meta.timezone) return incomplete;
  if (!Array.isArray(meta.missingFeeds) || ![null, 'group_below_minimum', 'no_applicable_key'].includes(meta.suppression)) return incomplete;
  const thresholds: Record<string, number> = {};
  for (const key of Object.keys(THRESHOLDS)) {
    const v = snap.thresholds[key];
    if (!finite(v)) return incomplete;
    thresholds[key] = v;
  }
  const signalB = storedSignalB(snap);
  const family = view.families.find((f) => f.cueFamily === row.cue_family);
  if (!signalB || !family || !Array.isArray(snap.family.signalA?.cues)) return incomplete;

  const detail: WarningDetail = {
    id: row.id,
    cueFamily: row.cue_family,
    unitName: cur.unitName,
    asOf: meta.asOf,
    isDemoDate: cur.isDemo,
    ruleVersion: own.rule_version,
    timezone: meta.timezone,
    thresholds,
    disclaimer: view.disclaimer,
    syntheticLabel: view.syntheticLabel,
    missingFeedsNotice: meta.suppression === null ? view.missingFeedsNotice : null,
    suppression: meta.suppression,
    evidence:
      meta.suppression === null
        ? { family, signalB, bannerText: view.banners.find((b) => b.cueFamily === row.cue_family)?.text ?? null }
        : null,
  };
  // Last, after the educator, unit and snapshot checks above, and only for the cue ids in the visible evidence.
  const cueIds = detail.evidence ? detail.evidence.family.signalA.cues.map((c) => c.cueItemId).filter(isUuid) : [];
  if (cueIds.length > 0) {
    const names = await sql<{ id: string; label: string; parent: string | null }[]>`
      select i.id, i.label, p.label as parent
        from scoring_key_items i
        left join scoring_key_items p on p.id = i.parent_cue_item_id
       where i.id in ${sql(cueIds)}`;
    detail.cueNames = Object.fromEntries(names.map((n) => [n.id, { label: n.label, dependsOn: n.parent }]));
  }
  return { status: 'ok', detail };
}

export type SuppressedDemoCard = { unitName: string; note: typeof GROUP_TOO_SMALL };

/**
 * Intentional exception to the unit guard (Sim, Nov 13): any signed-in educator may see that the fixed demo
 * unit DEMO_SUPPRESSED_UNIT is suppressed. Only the unit name and the fixed note leave this function:
 * no counts, levels, percentages or metrics. Returns null unless that unit is a demo unit whose stored
 * snapshot says its roster is below the minimum.
 */
export async function readSuppressedDemoCard(
  sql: Sql,
  session: Session,
  env: Record<string, string | undefined> = process.env,
): Promise<SuppressedDemoCard | null> {
  educatorUnit(session);
  const [unit] = await sql<{ id: string; name: string; is_demo: boolean }[]>`
    select id, name, is_demo from units where name = ${DEMO_SUPPRESSED_UNIT}`;
  if (!unit || !unit.is_demo) return null;
  let asOf: Date;
  try {
    asOf = demoAsOf(env);
  } catch {
    return null;
  }
  const rows = await storedSnapshots(sql, unit.id, asOf);
  if (!rows || rows[0]!.summary_json.unit.suppression !== 'group_below_minimum') return null;
  return { unitName: unit.name, note: GROUP_TOO_SMALL };
}
