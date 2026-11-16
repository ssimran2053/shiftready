// pnpm seed — ticket A2 (REQ-FUNC-005, 010, 117). Rebuilds the demo data with one command.
// Order: units, profiles, Bed 12 chart (A1), scenario + secrets + hand-off key, incidents (E1), seeded attempts,
// then the Unit Early Warning snapshots (E4), computed with the real rule from the rows just written.
// Safe to re-run: ids are derived from fixed names, rows are upserted, and only rows the seed owns are replaced.
// It never touches audit_log, reviewer_signoffs, non-seed attempts, or back-test incidents, and it calls no model.
// All data is synthetic. Seeded feedback is labeled SEED_MODEL so it can't be mistaken for model output.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { z } from 'zod';
import { C } from '@/lib/config/constants';
import { computeAndStoreUnitWarnings } from '@/lib/warning/load';
import { CUE_FAMILIES } from '@/lib/warning/types';
import { generateIncidents, loadPlan, writeIncidents } from './incidents';
import { loadLocalEnv, requireDatabaseUrl } from './migrate';
import { assertNoLegacyPatient, loadChartFiles, writeChart } from './synthea-to-chart';

const ROOT = path.resolve(import.meta.dirname, '..');
const CONTENT = path.join(ROOT, 'content');
const DAY_MS = 86_400_000;

export const UNIT_WEST = '4-West Med-Surg';
export const UNIT_NORTH = '3 North Telemetry';
/** Labels for feedback rows that no model produced (Sim, Nov 12). Placeholders, not measured values. */
export const SEED_MODEL = 'synthetic-seed';
export const SEED_PROMPT_VERSION = 'none';
export const SEED_CONFIDENCE = 0.8;
export const SEED_TIER = 'standard_sample';

const VERDICTS = ['covered', 'partial', 'missed', 'blocked_by_unrecognized_cue'] as const;
type Verdict = (typeof VERDICTS)[number];

const KeyItem = z.object({
  code: z.string().regex(/^H\d+$/),
  label: z.string().min(1),
  sbar: z.enum(['S', 'B', 'A', 'R', 'READBACK']),
  line: z.number().int().positive(),
  critical: z.boolean(),
  urgency: z.enum(['intro', 'routine', 'urgent']),
  ncjmm: z.enum(['recognize_cues', 'analyze_cues', 'prioritize_hypotheses', 'generate_solutions', 'take_action', 'evaluate_outcomes']),
  parent: z.string().nullable(),
  cueFamily: z.enum(CUE_FAMILIES),
  aacn: z.string().min(1),
  cex: z.enum(['setting', 'organization', 'communication', 'content', 'clinical_judgment', 'professionalism']),
  keywords: z.array(z.string().min(1)).min(1),
});
const ScenarioFile = z.object({
  slug: z.string().min(1),
  scenario: z.object({
    type: z.enum(['handoff', 'escalation']),
    title: z.string().min(1),
    unitName: z.string().min(1),
    patientSyntheaId: z.string().min(1),
    version: z.string().min(1),
    status: z.enum(['draft', 'approved', 'retired']),
    scenarioJson: z.object({ reviewStatus: z.string().min(1) }).passthrough(),
  }),
  secrets: z.object({
    cueJson: z.record(z.string(), z.array(z.array(z.string()))),
    scriptJson: z.record(z.string(), z.unknown()),
    allowedNumbers: z.array(z.string()),
  }),
  key: z.object({
    purpose: z.enum(['handoff', 'escalation_call']),
    version: z.string().min(1),
    status: z.enum(['draft', 'approved', 'retired']),
    items: z.array(KeyItem).min(1),
  }),
});
type ScenarioFile = z.infer<typeof ScenarioFile>;

const AttemptsFile = z.object({
  scenarioSlug: z.string().min(1),
  unitName: z.string().min(1),
  variants: z.record(
    z.string(),
    z.object({
      transcript: z.string().min(1),
      items: z.record(z.string(), z.object({ verdict: z.enum(VERDICTS), quote: z.string().min(1).nullable() })),
    }),
  ),
  roster: z.array(z.object({ learner: z.string().min(1), variant: z.string().min(1), submittedAt: z.string().min(1) })).min(1),
});
type AttemptsFile = z.infer<typeof AttemptsFile>;

/** Stable id from a fixed name, so a reseed keeps every id (REQ-FUNC-117). UUID-shaped SHA-256. */
export function seedId(name: string): string {
  const h = createHash('sha256').update(`shiftready-seed:${name}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export type SeedProfile = {
  id: string;
  display_name: string;
  role: 'learner' | 'educator' | 'admin';
  unitName: string | null;
  /** 'learner:4W-01' and so on. Judge accounts never get seeded attempts. */
  key: string;
};

/** REQ-FUNC-005: 1 educator, 1 admin, 12 + 6 synthetic learners, 5 judge learners, 1 judge educator. No real names. */
export function seedProfiles(): SeedProfile[] {
  const p = (key: string, display_name: string, role: SeedProfile['role'], unitName: string | null): SeedProfile => ({
    id: seedId(`profile:${key}`),
    display_name,
    role,
    unitName,
    key,
  });
  const nn = (n: number) => String(n).padStart(2, '0');
  return [
    p('educator:4W', 'Demo Educator (4-West)', 'educator', UNIT_WEST),
    p('admin', 'Demo Admin', 'admin', null),
    ...Array.from({ length: 12 }, (_, i) => p(`learner:4W-${nn(i + 1)}`, `Synthetic Learner 4W-${nn(i + 1)}`, 'learner', UNIT_WEST)),
    ...Array.from({ length: 6 }, (_, i) => p(`learner:3N-${nn(i + 1)}`, `Synthetic Learner 3N-${nn(i + 1)}`, 'learner', UNIT_NORTH)),
    ...Array.from({ length: 5 }, (_, i) => p(`judge-learner:${i + 1}`, `Judge Learner ${i + 1}`, 'learner', UNIT_WEST)),
    p('judge-educator', 'Judge Educator', 'educator', UNIT_WEST),
  ];
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function loadScenario(file = path.join(CONTENT, 'scenarios', 'bed12.scenario.json')): ScenarioFile {
  const s = ScenarioFile.parse(readJson(file));
  const seen = new Set<string>();
  for (const item of s.key.items) {
    if (seen.has(item.code)) throw new Error(`Duplicate key item ${item.code}`);
    // Parents must come first so the self-reference can be inserted in file order.
    if (item.parent !== null && !seen.has(item.parent)) throw new Error(`${item.code}: parent ${item.parent} must be listed before it`);
    seen.add(item.code);
  }
  return s;
}

/** Loads the seeded attempts and fails closed on anything that would misstate a result. */
export function loadSeedAttempts(scenario: ScenarioFile, asOf: Date, file = path.join(CONTENT, 'scenarios', 'bed12.seed-attempts.json')): AttemptsFile {
  const a = AttemptsFile.parse(readJson(file));
  if (a.scenarioSlug !== scenario.slug) throw new Error(`Seed attempts are for ${a.scenarioSlug}, scenario is ${scenario.slug}`);
  const codes = scenario.key.items.map((i) => i.code);
  for (const [name, v] of Object.entries(a.variants)) {
    const got = Object.keys(v.items);
    if (got.length !== codes.length || codes.some((c) => !(c in v.items))) throw new Error(`Variant ${name} must have exactly one result per key item`);
    for (const item of scenario.key.items) {
      const r = v.items[item.code]!;
      const needsQuote = r.verdict === 'covered' || r.verdict === 'partial';
      // 05a §5.1: covered and partial need a quote that is really in the text; missed and blocked carry none.
      if (needsQuote && (r.quote === null || !v.transcript.includes(r.quote))) throw new Error(`Variant ${name} ${item.code}: quote is not in the transcript`);
      if (!needsQuote && r.quote !== null) throw new Error(`Variant ${name} ${item.code}: ${r.verdict} must not carry a quote`);
      // 05a §4 code rule: a missed (or blocked) parent blocks its child, and nothing else does.
      const parent = item.parent === null ? null : v.items[item.parent]!.verdict;
      const parentMissed = parent === 'missed' || parent === 'blocked_by_unrecognized_cue';
      if (parentMissed !== (r.verdict === 'blocked_by_unrecognized_cue')) throw new Error(`Variant ${name} ${item.code}: verdict ${r.verdict} breaks the blocked-child rule`);
    }
  }
  const now = asOf.getTime();
  const learners = new Set<string>();
  for (const r of a.roster) {
    if (!(r.variant in a.variants)) throw new Error(`Roster ${r.learner}: unknown variant ${r.variant}`);
    if (learners.has(r.learner)) throw new Error(`Roster lists ${r.learner} twice`);
    learners.add(r.learner);
    const t = Date.parse(r.submittedAt);
    // Signal A window (asOf − 7 days, asOf], REQ-FUNC-076. An attempt outside it would silently not count.
    if (Number.isNaN(t) || t <= now - C.CVI_WINDOW_DAYS * DAY_MS || t > now) {
      throw new Error(`Roster ${r.learner}: ${r.submittedAt} is outside the ${C.CVI_WINDOW_DAYS}-day window ending ${asOf.toISOString()}`);
    }
  }
  return a;
}

type Sql = ReturnType<typeof postgres>;

export type SeedSummary = {
  units: Record<string, string>;
  profiles: number;
  patientId: string;
  chartLines: number;
  scenarioId: string;
  keyItems: number;
  incidents: Record<string, number>;
  attempts: number;
  /** E4: stored warning snapshot per unit name and cue family. Ids stay the same across reseeds. */
  warnings: Record<string, Array<{ cueFamily: string; id: string; level: string }>>;
};

export async function seed(sql: Sql, opts: { asOf: Date }): Promise<SeedSummary> {
  const asOf = opts.asOf;
  if (Number.isNaN(asOf.getTime())) throw new Error('asOf is not a valid date');
  // Read and check all content before the first write.
  const scenario = loadScenario();
  const attempts = loadSeedAttempts(scenario, asOf);
  const plan = loadPlan(path.join(CONTENT, 'incidents', 'plan.json'));
  const incidentUnits = generateIncidents(plan, asOf);
  const chart = loadChartFiles(path.join(CONTENT, 'fhir', 'bed12.bundle.json'), path.join(CONTENT, 'charts', 'bed12.overlay.json'));
  if (chart.patient.synthea_id !== scenario.scenario.patientSyntheaId) throw new Error('Scenario patient does not match the chart');
  const profiles = seedProfiles();
  // Before the first write: refuse if this database still holds the patient under a legacy id (C21). Read-only.
  await assertNoLegacyPatient(sql, chart.patient.synthea_id);

  // 1. Units
  const units: Record<string, string> = {};
  for (const name of [UNIT_WEST, UNIT_NORTH]) {
    const [row] = await sql<{ id: string }[]>`
      insert into units (name, timezone, is_demo) values (${name}, ${plan.timezone}, true)
      on conflict (name) do update set timezone = excluded.timezone, is_demo = excluded.is_demo
      returning id`;
    units[name] = row!.id;
  }
  const unitId = (name: string): string => {
    const id = units[name];
    if (!id) throw new Error(`Unknown unit ${name}`);
    return id;
  };

  // 2. Profiles
  const profileRows = profiles.map((p) => ({
    id: p.id,
    display_name: p.display_name,
    role: p.role,
    unit_id: p.unitName === null ? null : unitId(p.unitName),
    is_synthetic: true,
  }));
  await sql`
    insert into profiles ${sql(profileRows, 'id', 'display_name', 'role', 'unit_id', 'is_synthetic')}
    on conflict (id) do update set
      display_name = excluded.display_name, role = excluded.role, unit_id = excluded.unit_id, is_synthetic = excluded.is_synthetic`;

  // 3. Chart (A1)
  const patientId = await writeChart(sql, chart);

  // 4. Scenario, secrets, key, items
  const scenarioId = seedId(`scenario:${scenario.slug}`);
  const keyId = seedId(`key:${scenario.slug}:${scenario.key.purpose}`);
  const itemId = (code: string) => seedId(`key-item:${scenario.slug}:${scenario.key.purpose}:${code}`);
  const lineIds = new Map<number, string>();
  await sql.begin(async (tx) => {
    for (const l of await tx<{ id: string; line_no: number }[]>`select id, line_no from chart_lines where patient_id = ${patientId}`) {
      lineIds.set(l.line_no, l.id);
    }
    const s = scenario.scenario;
    await tx`
      insert into scenarios (id, type, title, patient_id, unit_id, version, status, scenario_json)
      values (${scenarioId}, ${s.type}, ${s.title}, ${patientId}, ${unitId(s.unitName)}, ${s.version}, ${s.status}, ${tx.json(s.scenarioJson as never)})
      on conflict (id) do update set
        type = excluded.type, title = excluded.title, patient_id = excluded.patient_id, unit_id = excluded.unit_id,
        version = excluded.version, status = excluded.status, scenario_json = excluded.scenario_json`;
    const sec = scenario.secrets;
    await tx`
      insert into scenario_secrets (scenario_id, cue_json, script_json, allowed_numbers)
      values (${scenarioId}, ${tx.json(sec.cueJson as never)}, ${tx.json(sec.scriptJson as never)}, ${sec.allowedNumbers})
      on conflict (scenario_id) do update set
        cue_json = excluded.cue_json, script_json = excluded.script_json, allowed_numbers = excluded.allowed_numbers`;
    const k = scenario.key;
    await tx`
      insert into scoring_keys (id, scenario_id, purpose, version, status)
      values (${keyId}, ${scenarioId}, ${k.purpose}, ${k.version}, ${k.status})
      on conflict (id) do update set
        scenario_id = excluded.scenario_id, purpose = excluded.purpose, version = excluded.version, status = excluded.status`;
    for (const i of k.items) {
      const lineId = lineIds.get(i.line);
      if (!lineId) throw new Error(`${i.code}: chart line #${i.line} does not exist`);
      await tx`
        insert into scoring_key_items
          (id, key_id, label, sbar_section, chart_line_id, critical, urgency_class, ncjmm_step, cex_domain, aacn_code, cue_family, parent_cue_item_id, keywords)
        values
          (${itemId(i.code)}, ${keyId}, ${i.label}, ${i.sbar}, ${lineId}, ${i.critical}, ${i.urgency}, ${i.ncjmm}, ${i.cex}, ${i.aacn},
           ${i.cueFamily}, ${i.parent === null ? null : itemId(i.parent)}, ${i.keywords})
        on conflict (id) do update set
          key_id = excluded.key_id, label = excluded.label, sbar_section = excluded.sbar_section, chart_line_id = excluded.chart_line_id,
          critical = excluded.critical, urgency_class = excluded.urgency_class, ncjmm_step = excluded.ncjmm_step,
          cex_domain = excluded.cex_domain, aacn_code = excluded.aacn_code, cue_family = excluded.cue_family,
          parent_cue_item_id = excluded.parent_cue_item_id, keywords = excluded.keywords`;
    }
  });

  // 5. Incidents (E1)
  const incidents: Record<string, number> = {};
  for (const u of incidentUnits) incidents[u.unitName] = await writeIncidents(sql, unitId(u.unitName), u);

  // 6. Seeded attempts: replace only rows that belong to is_synthetic_seed attempts.
  const learnerId = new Map(profiles.filter((p) => p.key.startsWith('learner:')).map((p) => [p.key.slice('learner:'.length), p]));
  await sql.begin(async (tx) => {
    await tx`
      delete from educator_reviews where feedback_item_id in (
        select fi.id from feedback_items fi join feedback f on f.id = fi.feedback_id
        join attempts a on a.id = f.attempt_id where a.is_synthetic_seed)`;
    await tx`
      delete from feedback_items where feedback_id in (
        select f.id from feedback f join attempts a on a.id = f.attempt_id where a.is_synthetic_seed)`;
    await tx`delete from feedback where attempt_id in (select id from attempts where is_synthetic_seed)`;
    await tx`delete from attempts where is_synthetic_seed`;

    for (const r of attempts.roster) {
      const learner = learnerId.get(r.learner);
      if (!learner || learner.unitName !== attempts.unitName) throw new Error(`Roster ${r.learner} is not a seeded learner on ${attempts.unitName}`);
      const v = attempts.variants[r.variant]!;
      const submittedAt = new Date(r.submittedAt);
      const createdAt = new Date(submittedAt.getTime() - 10 * 60_000);
      const attemptId = seedId(`attempt:${scenario.slug}:${r.learner}`);
      const feedbackId = seedId(`feedback:${scenario.slug}:${r.learner}`);
      await tx`
        insert into attempts (id, learner_id, scenario_id, kind, status, scoring_status, scenario_version, transcript, stt_source, is_synthetic_seed, created_at, submitted_at)
        values (${attemptId}, ${learner.id}, ${scenarioId}, 'handoff', 'submitted', 'succeeded', ${scenario.scenario.version}, ${v.transcript}, 'typed', true,
                ${createdAt.toISOString()}, ${submittedAt.toISOString()})`;
      const count = (verdict: Verdict) => scenario.key.items.filter((i) => v.items[i.code]!.verdict === verdict).length;
      const coverage = {
        covered: count('covered'),
        partial: count('partial'),
        missed: count('missed'),
        blocked: count('blocked_by_unrecognized_cue'),
        total: scenario.key.items.length,
        // SDD §7.4: blocked children don't count as separate critical gaps.
        criticalGaps: scenario.key.items.filter((i) => i.critical && v.items[i.code]!.verdict === 'missed').length,
      };
      await tx`
        insert into feedback (id, attempt_id, model, prompt_version, key_version, coverage_json, run_metadata, created_at)
        values (${feedbackId}, ${attemptId}, ${SEED_MODEL}, ${SEED_PROMPT_VERSION}, ${scenario.key.version}, ${tx.json(coverage)},
                ${tx.json({ seed: true })}, ${submittedAt.toISOString()})`;
      const itemRows = scenario.key.items.map((i) => {
        const res = v.items[i.code]!;
        return {
          id: seedId(`feedback-item:${scenario.slug}:${r.learner}:${i.code}`),
          feedback_id: feedbackId,
          key_item_id: itemId(i.code),
          verdict: res.verdict,
          evidence: res.quote,
          evidence_char_start: res.quote === null ? null : v.transcript.indexOf(res.quote),
          chart_line_id: lineIds.get(i.line)!,
          confidence: SEED_CONFIDENCE,
          triage_tier: SEED_TIER,
        };
      });
      await tx`insert into feedback_items ${tx(itemRows, 'id', 'feedback_id', 'key_item_id', 'verdict', 'evidence', 'evidence_char_start', 'chart_line_id', 'confidence', 'triage_tier')}`;
    }
  });

  // 7. Unit Early Warning snapshots (E4). One transaction for both units. Steps 1-6 are already committed:
  // if this step refuses (a huddle points at evidence that would change), only the snapshots stay as they were.
  const stored = await computeAndStoreUnitWarnings(sql, Object.values(units), asOf);
  const warnings: SeedSummary['warnings'] = {};
  for (const [name, id] of Object.entries(units)) {
    warnings[name] = stored.filter((w) => w.unitId === id).map((w) => ({ cueFamily: w.cueFamily, id: w.id, level: w.level }));
  }

  return {
    units,
    profiles: profiles.length,
    patientId,
    chartLines: chart.lines.length,
    scenarioId,
    keyItems: scenario.key.items.length,
    incidents,
    attempts: attempts.roster.length,
    warnings,
  };
}

// CLI: pnpm seed (needs DATABASE_URL and DEMO_AS_OF, from .env.local or the environment)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  loadLocalEnv();
  const sql = postgres(requireDatabaseUrl(), { onnotice: () => {}, max: 1 });
  try {
    const raw = process.env.DEMO_AS_OF;
    if (!raw) throw new Error('DEMO_AS_OF is not set. Add it to .env.local (see .env.example).');
    const s = await seed(sql, { asOf: new Date(raw) });
    console.log(`Seeded synthetic demo data as of ${raw}:`);
    console.log(`  units ${Object.keys(s.units).length}, profiles ${s.profiles}, chart lines ${s.chartLines}, key items ${s.keyItems}, seeded attempts ${s.attempts}`);
    for (const [unit, n] of Object.entries(s.incidents)) console.log(`  ${unit}: ${n} synthetic incident reports`);
    for (const [unit, rows] of Object.entries(s.warnings)) console.log(`  ${unit}: warning snapshots ${rows.map((w) => `${w.cueFamily}=${w.level}`).join(', ')}`);
  } catch (err) {
    console.error('Seed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
