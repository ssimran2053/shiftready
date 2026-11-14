// Ticket A2 (F005, F010, F117). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Runs migrations and the seed inside a throwaway schema, so the database's public schema is untouched.
// The seed runs twice before any check: every assertion below also proves the reseed is clean.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { C } from '@/lib/config/constants';
import { evaluateUnitWarning } from '@/lib/warning/evaluate';
import { weekKey } from '@/lib/warning/time';
import type { CueFamily, UnitWarningInputs, Verdict } from '@/lib/warning/types';
import { loadPlan } from '@/scripts/incidents';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { loadScenario, loadSeedAttempts, seed, seedProfiles, SEED_MODEL, UNIT_NORTH, UNIT_WEST, type SeedSummary } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/seed.test.ts skipped: DATABASE_URL is not set (.env.local).');

const SCHEMA = `a2_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const AS_OF = new Date('2026-11-19T18:00:00-08:00'); // DEMO_AS_OF (CHANGELOG 2026-11-12)
const WINDOW_START = AS_OF.getTime() - C.CVI_WINDOW_DAYS * 86_400_000;

type ItemRow = {
  learner_id: string;
  submitted_at: Date;
  transcript: string;
  label: string;
  key_item_id: string;
  critical: boolean;
  cue_family: CueFamily;
  verdict: Verdict;
  evidence: string | null;
  evidence_char_start: number | null;
  triage_tier: string;
  needs_review: boolean;
};

describe.skipIf(!url)('A2 seed (scripts/seed.ts)', () => {
  let admin: ReturnType<typeof postgres>;
  let sql: ReturnType<typeof postgres>;
  let first: SeedSummary;
  let second: SeedSummary;
  let lineIdsFirst: string[] = [];
  let items: ItemRow[] = [];

  const count = async (table: string) => Number((await sql.unsafe<{ n: string }[]>(`select count(*) as n from ${table}`))[0]!.n);
  const byLabel = (prefix: string) => items.filter((i) => i.label.startsWith(prefix));
  const H4 = 'Reports potassium 3.1';
  const H5 = 'Links low potassium';
  const H11 = 'States what to follow up';

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(sql);
    first = await seed(sql, { asOf: AS_OF });
    lineIdsFirst = (await sql<{ id: string }[]>`select id from chart_lines order by line_no`).map((r) => r.id);
    second = await seed(sql, { asOf: AS_OF });
    items = await sql<ItemRow[]>`
      select a.learner_id, a.submitted_at, a.transcript, k.label, fi.key_item_id, k.critical, k.cue_family,
             fi.verdict, fi.evidence, fi.evidence_char_start, fi.triage_tier, fi.needs_review
      from feedback_items fi
      join feedback f on f.id = fi.feedback_id
      join attempts a on a.id = f.attempt_id
      join scoring_key_items k on k.id = fi.key_item_id
      where a.is_synthetic_seed`;
  });

  afterAll(async () => {
    await sql?.end();
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end();
  });

  it('a second run returns the same ids and adds no rows (F117)', async () => {
    expect(second).toEqual(first);
    expect(await count('units')).toBe(2);
    expect(await count('profiles')).toBe(seedProfiles().length);
    expect(await count('patients')).toBe(1);
    expect(await count('scenarios')).toBe(1);
    expect(await count('scoring_keys')).toBe(1);
    expect(await count('scoring_key_items')).toBe(11);
    expect(await count('attempts')).toBe(12);
    expect(await count('feedback')).toBe(12);
    expect(await count('feedback_items')).toBe(12 * 11);
  });

  it('stores the Unit Early Warning snapshots with the real rule and keeps their ids on a reseed (E4)', async () => {
    expect(await count('unit_warnings')).toBe(8);
    for (const unit of [UNIT_WEST, UNIT_NORTH]) {
      expect(first.warnings[unit]).toHaveLength(4);
      expect(second.warnings[unit]!.map((w) => w.id)).toEqual(first.warnings[unit]!.map((w) => w.id));
    }
    const stored = await sql<{ id: string; level: string; banner_shown_at: Date | null }[]>`select id, level, banner_shown_at from unit_warnings`;
    expect(new Set(stored.map((r) => r.id))).toEqual(new Set(Object.values(second.warnings).flat().map((w) => w.id)));
    expect(stored.every((r) => r.banner_shown_at === null)).toBe(true); // computing is not showing
    const level = (family: string) => first.warnings[UNIT_WEST]!.find((w) => w.cueFamily === family)!.level;
    expect(level('deterioration_recognition')).toBe('alert'); // 06a §7.3
    expect(level('fall_safety')).toBe('watch');
    expect(level('handoff_completeness')).toBe('none');
    expect(level('medication_safety')).toBe('none');
    expect(first.warnings[UNIT_NORTH]!.every((w) => w.level === 'none')).toBe(true);
  });

  it('seeds both demo units', async () => {
    const units = await sql<{ name: string; is_demo: boolean; timezone: string }[]>`select name, is_demo, timezone from units order by name`;
    expect(units.map((u) => u.name)).toEqual([UNIT_NORTH, UNIT_WEST]);
    expect(units.every((u) => u.is_demo && u.timezone === 'America/Los_Angeles')).toBe(true);
  });

  it('seeds the REQ-FUNC-005 accounts with stable ids and no real names', async () => {
    const rows = await sql<{ id: string; display_name: string; role: string; unit: string | null; is_synthetic: boolean }[]>`
      select p.id, p.display_name, p.role, u.name as unit, p.is_synthetic from profiles p left join units u on u.id = p.unit_id`;
    const n = (pred: (r: (typeof rows)[number]) => boolean) => rows.filter(pred).length;
    expect(n((r) => r.role === 'learner' && r.display_name.startsWith('Synthetic Learner 4W-') && r.unit === UNIT_WEST)).toBe(12);
    expect(n((r) => r.role === 'learner' && r.display_name.startsWith('Synthetic Learner 3N-') && r.unit === UNIT_NORTH)).toBe(6);
    expect(n((r) => r.role === 'learner' && r.display_name.startsWith('Judge Learner ') && r.unit === UNIT_WEST)).toBe(5);
    expect(n((r) => r.role === 'educator' && r.display_name === 'Judge Educator')).toBe(1);
    expect(n((r) => r.role === 'educator' && r.display_name === 'Demo Educator (4-West)')).toBe(1);
    expect(n((r) => r.role === 'admin')).toBe(1);
    expect(rows).toHaveLength(26);
    expect(rows.every((r) => r.is_synthetic)).toBe(true);
    expect(new Set(rows.map((r) => r.id))).toEqual(new Set(seedProfiles().map((p) => p.id)));
    // 3 North stays under MIN_GROUP_SIZE so suppression can be shown (SRS §6.7).
    expect(6).toBeLessThan(C.MIN_GROUP_SIZE);
  });

  it('keeps chart line ids across a reseed', async () => {
    const now = (await sql<{ id: string }[]>`select id from chart_lines order by line_no`).map((r) => r.id);
    expect(now).toHaveLength(20);
    expect(now).toEqual(lineIdsFirst);
  });

  it('seeds one approved Bed 12 scenario that is labeled as not clinically reviewed (F010)', async () => {
    const [s] = await sql<{ type: string; status: string; unit: string; scenario_json: Record<string, unknown> }[]>`
      select s.type, s.status, u.name as unit, s.scenario_json from scenarios s join units u on u.id = s.unit_id`;
    expect(s).toMatchObject({ type: 'handoff', status: 'approved', unit: UNIT_WEST });
    expect(s!.scenario_json.reviewStatus).toBe('DRAFT: NOT CLINICALLY REVIEWED');
  });

  it('keeps cue phrases and allowed numbers out of scenario_json', async () => {
    const [s] = await sql<{ scenario_json: unknown }[]>`select scenario_json from scenarios`;
    const text = JSON.stringify(s!.scenario_json).toLowerCase();
    for (const word of ['potassium', '3.1', 'hypotensive', 'keywords']) expect(text).not.toContain(word);
    const [sec] = await sql<{ cue_json: Record<string, string[][]>; allowed_numbers: string[] }[]>`select cue_json, allowed_numbers from scenario_secrets`;
    expect(sec!.cue_json.potassium).toEqual([['potassium', 'k', 'k plus', 'serum potassium'], ['3.1']]);
    expect(sec!.allowed_numbers).toContain('3.1');
  });

  it('seeds the 11-item hand-off key from 05a §2', async () => {
    const [key] = await sql<{ purpose: string; status: string; version: string }[]>`select purpose, status, version from scoring_keys`;
    expect(key).toEqual({ purpose: 'handoff', status: 'approved', version: '1.0' });
    const rows = await sql<{ label: string; critical: boolean; cue_family: string; urgency_class: string; sbar_section: string; line_no: number; parent: string | null; keywords: string[] }[]>`
      select k.label, k.critical, k.cue_family, k.urgency_class, k.sbar_section, l.line_no, p.label as parent, k.keywords
      from scoring_key_items k join chart_lines l on l.id = k.chart_line_id
      left join scoring_key_items p on p.id = k.parent_cue_item_id`;
    const item = (prefix: string) => rows.find((r) => r.label.startsWith(prefix))!;
    expect(item(H4)).toMatchObject({ critical: true, cue_family: 'deterioration_recognition', urgency_class: 'urgent', sbar_section: 'A', line_no: 14, parent: null });
    expect(item(H4).keywords).toEqual(['potassium', 'k', '3.1', 'bmp']);
    expect(item(H5).parent).toBe(item(H4).label);
    expect(item(H11).parent).toBe(item(H4).label);
    expect(item('Reports high fall risk')).toMatchObject({ critical: false, cue_family: 'fall_safety', line_no: 9 });
    expect(rows.filter((r) => r.critical)).toHaveLength(6); // H2, H4, H5, H6, H7, H10
    expect(rows.filter((r) => r.critical).every((r) => r.cue_family === 'deterioration_recognition')).toBe(true);
  });

  it('seeds 12 submitted 4-West attempts inside the Signal A window, and none for 3 North or judges', async () => {
    const rows = await sql<{ display_name: string; status: string; scoring_status: string; kind: string; is_synthetic_seed: boolean; submitted_at: Date }[]>`
      select p.display_name, a.status, a.scoring_status, a.kind, a.is_synthetic_seed, a.submitted_at
      from attempts a join profiles p on p.id = a.learner_id`;
    expect(rows).toHaveLength(12);
    expect(new Set(rows.map((r) => r.display_name)).size).toBe(12);
    for (const r of rows) {
      expect(r.display_name).toMatch(/^Synthetic Learner 4W-\d\d$/);
      expect(r).toMatchObject({ status: 'submitted', scoring_status: 'succeeded', kind: 'handoff', is_synthetic_seed: true });
      expect(r.submitted_at.getTime()).toBeGreaterThan(WINDOW_START);
      expect(r.submitted_at.getTime()).toBeLessThanOrEqual(AS_OF.getTime());
    }
  });

  it('reproduces the 06a §7.1 H4 split: 9 missed, 1 partial, 2 covered', () => {
    const tally = (prefix: string) => {
      const out: Record<string, number> = {};
      for (const i of byLabel(prefix)) out[i.verdict] = (out[i.verdict] ?? 0) + 1;
      return out;
    };
    expect(tally(H4)).toEqual({ missed: 9, partial: 1, covered: 2 });
    expect(tally(H5)).toEqual({ blocked_by_unrecognized_cue: 9, covered: 3 });
    expect(tally(H11)).toEqual({ blocked_by_unrecognized_cue: 9, covered: 3 });
    // H5 and H11 are blocked for exactly the learners who missed H4 (05a §4).
    const missedH4 = new Set(byLabel(H4).filter((i) => i.verdict === 'missed').map((i) => i.learner_id));
    for (const child of [H5, H11]) {
      expect(new Set(byLabel(child).filter((i) => i.verdict === 'blocked_by_unrecognized_cue').map((i) => i.learner_id))).toEqual(missedH4);
    }
  });

  it('gives every covered or partial item a quote that is in the transcript, and no quote otherwise', () => {
    expect(items).toHaveLength(12 * 11);
    for (const i of items) {
      if (i.verdict === 'covered' || i.verdict === 'partial') {
        expect(i.evidence).not.toBeNull();
        expect(i.transcript.slice(i.evidence_char_start!, i.evidence_char_start! + i.evidence!.length)).toBe(i.evidence);
      } else {
        expect(i.evidence).toBeNull();
      }
    }
  });

  it('labels seeded feedback as seed data and holds nothing for review', async () => {
    const fb = await sql<{ model: string; prompt_version: string; run_metadata: unknown; coverage_json: Record<string, number> }[]>`
      select model, prompt_version, run_metadata, coverage_json from feedback`;
    expect(fb.every((f) => f.model === SEED_MODEL && f.prompt_version === 'none')).toBe(true);
    expect(fb.every((f) => JSON.stringify(f.run_metadata) === '{"seed":true}')).toBe(true);
    const missed = fb.filter((f) => f.coverage_json.missed === 1);
    expect(missed).toHaveLength(9);
    expect(missed[0]!.coverage_json).toEqual({ covered: 8, partial: 0, missed: 1, blocked: 2, total: 11, criticalGaps: 1 });
    expect(items.every((i) => i.triage_tier === 'standard_sample' && !i.needs_review)).toBe(true);
  });

  it('fires Signal A for deterioration through the real rule: H4 CVI 1.50 (06a §7.1)', async () => {
    const [west] = await sql<{ id: string; timezone: string }[]>`select id, timezone from units where name = ${UNIT_WEST}`;
    const critical = items.filter((i) => i.critical);
    const cues: UnitWarningInputs['cues'] = [...new Set(critical.map((i) => i.key_item_id))].map((id) => {
      const rows = critical.filter((i) => i.key_item_id === id);
      return {
        cueItemId: id,
        cueFamily: rows[0]!.cue_family,
        critical: true,
        latestByLearner: rows.map((r) => ({ pseudonymId: r.learner_id, submittedAt: r.submitted_at.toISOString(), verdict: r.verdict, pendingReview: r.needs_review })),
      };
    });
    const result = evaluateUnitWarning(
      {
        unitId: west!.id,
        cues,
        incidents: [],
        timezone: west!.timezone,
        feeds: { simulationLastAt: AS_OF.toISOString(), incident: { coverageStart: null, lastHeartbeatAt: null } },
        priorSignals: [],
        priorBanners: [],
      },
      AS_OF,
    );
    const det = result.families.find((f) => f.cueFamily === 'deterioration_recognition')!;
    expect(det.signalA.state).toBe('fires');
    const h4 = det.signalA.cues.find((c) => c.cueItemId === byLabel(H4)[0]!.key_item_id)!;
    expect(h4).toMatchObject({ active: 12, misses: 9, partials: 1, excludedPendingReview: 0, fires: true });
    expect(h4.cvi).toBeCloseTo(1.5, 10);
    // The other critical cues stay quiet, apart from H5, which is blocked wherever H4 is missed.
    const firing = det.signalA.cues.filter((c) => c.fires).map((c) => c.cueItemId);
    expect(new Set(firing)).toEqual(new Set([byLabel(H4)[0]!.key_item_id, byLabel(H5)[0]!.key_item_id]));
    for (const f of result.families.filter((x) => x.cueFamily !== 'deterioration_recognition')) expect(f.signalA.state).not.toBe('fires');
  });

  it('writes the planned incident weeks and feed status for both units', async () => {
    const plan = loadPlan();
    const west = plan.units.find((u) => u.name === UNIT_WEST)!;
    if (west.mode !== 'pinned') throw new Error('4-West must be a pinned unit');
    const rows = await sql<{ unit: string; cue_family: CueFamily; reported_at: Date; source: string; is_synthetic: boolean }[]>`
      select u.name as unit, i.cue_family, i.reported_at, i.source, i.is_synthetic from incident_reports i join units u on u.id = i.unit_id`;
    expect(rows.every((r) => r.source === 'seed' && r.is_synthetic)).toBe(true);
    expect(rows.filter((r) => r.unit === UNIT_WEST)).toHaveLength(25);
    expect(rows.filter((r) => r.unit === UNIT_NORTH)).toHaveLength(17);
    expect(first.incidents).toEqual({ [UNIT_WEST]: 25, [UNIT_NORTH]: 17 });
    const firstWeek = Math.min(...rows.map((r) => weekKey(r.reported_at.getTime(), plan.timezone)));
    for (const [family, w] of Object.entries(west.weekly) as Array<[CueFamily, { baseline: number[]; current: number }]>) {
      const counts = Array<number>(C.INCIDENT_BASELINE_WEEKS + 1).fill(0);
      for (const r of rows) if (r.unit === UNIT_WEST && r.cue_family === family) counts[weekKey(r.reported_at.getTime(), plan.timezone) - firstWeek]!++;
      expect(counts).toEqual([...w.baseline, w.current]);
    }
    const feeds = await sql<{ last_heartbeat_at: Date }[]>`select last_heartbeat_at from incident_feed_status`;
    expect(feeds).toHaveLength(2);
    expect(feeds.every((f) => f.last_heartbeat_at.getTime() === AS_OF.getTime())).toBe(true);
  });

  it('writes no audit rows and no reviewer sign-offs', async () => {
    expect(await count('audit_log')).toBe(0);
    expect(await count('reviewer_signoffs')).toBe(0);
  });

  it('leaves a non-seed attempt alone on reseed', async () => {
    const judge = seedProfiles().find((p) => p.key === 'judge-learner:1')!;
    const [a] = await sql<{ id: string }[]>`
      insert into attempts (learner_id, scenario_id, kind, status, submitted_at)
      values (${judge.id}, ${first.scenarioId}, 'handoff', 'submitted', ${AS_OF.toISOString()}) returning id`;
    await seed(sql, { asOf: AS_OF });
    expect(await sql`select 1 from attempts where id = ${a!.id}`).toHaveLength(1);
    expect(Number((await sql<{ n: string }[]>`select count(*) as n from attempts where is_synthetic_seed`)[0]!.n)).toBe(12);
    await sql`delete from attempts where id = ${a!.id}`;
  });

  it('refuses to seed an attempt dated outside the Signal A window', () => {
    const scenario = loadScenario();
    expect(() => loadSeedAttempts(scenario, new Date('2026-11-26T18:00:00-08:00'))).toThrow(/outside the 7-day window/);
    expect(() => loadSeedAttempts(scenario, new Date('2026-11-13T09:00:00-08:00'))).toThrow(/outside the 7-day window/);
  });
});
