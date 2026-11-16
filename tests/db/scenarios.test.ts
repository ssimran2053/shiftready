// Ticket A3 (REQ-FUNC-010, 012, 013, 014). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in a throwaway schema: migrate, seed, then the two readers in lib/scenarios.ts.
//
// The leak test does not look for real key or cue text, because real chart text can share words with
// it ("potassium"). It plants a different unique marker in every field a learner must not receive and
// checks that no marker comes back, next to an exact allowlist of the fields that may.

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadSession, NOTICE_VERSION, signSession, type Session } from '@/lib/auth';
import { listScenarios, readScenarioChart, ScenarioAccessError } from '@/lib/scenarios';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed, UNIT_WEST } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/scenarios.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const SCHEMA = `a3_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const AS_OF = new Date('2026-11-19T18:00:00-08:00');
const SECRET = 'a3-test-secret-0123456789abcdef0123456789abcdef';
/** The neutral title shown before submission (Sim, Nov 15). */
const BED12_TITLE = 'Bed 12: Patient hand-off';
/** The descriptive title. Stored for the results page; must never come back from the pre-submission readers. */
const BED12_RESULTS_TITLE = 'Bed 12: Falling Pressure and Low Potassium';

/** A marker no real content can contain. */
const marker = (name: string) => `ZZ-${name}-${randomUUID()}`;
const FORBIDDEN = {
  cueJson: marker('cue'),
  scriptJson: marker('script'),
  allowedNumber: marker('allowed-number'),
  keyVersion: marker('key-version'),
  keyItemLabel: marker('key-item-label'),
  keyItemAacn: marker('key-item-aacn'),
  keyItemKeyword: marker('key-item-keyword'),
  fhirBundle: marker('fhir-bundle'),
  chartJson: marker('chart-json'),
  syntheaId: marker('synthea-id'),
  scenarioJsonReview: marker('scenario-json-review'),
  scenarioJsonHint: marker('scenario-json-hint'),
  ownTranscript: marker('own-transcript'),
  ownDecisions: marker('own-decisions'),
  otherTranscript: marker('other-transcript'),
  attemptRoute: marker('attempt-route'),
  attemptSttSource: marker('attempt-stt-source'),
  attemptCallLog: marker('attempt-call-log'),
  attemptCallResult: marker('attempt-call-result'),
  attemptKeyHash: marker('attempt-key-hash'),
  feedbackModel: marker('feedback-model'),
  feedbackKeyVersion: marker('feedback-key-version'),
  feedbackCoverage: marker('feedback-coverage'),
  feedbackCexComments: marker('feedback-cex-comments'),
  feedbackItemEvidence: marker('feedback-item-evidence'),
  feedbackItemComment: marker('feedback-item-comment'),
  educatorReviewNote: marker('educator-review-note'),
  otherLearnerName: marker('other-learner-name'),
  educatorName: marker('educator-name'),
  draftTitle: marker('draft-title'),
  retiredTitle: marker('retired-title'),
  otherPatientLine: marker('other-patient-line'),
};
const ALLOWED = {
  unitName: marker('unit-name'),
  title: marker('title'),
  version: marker('version'),
  patientName: marker('patient-name'),
  section: marker('section'),
  label: marker('label'),
  value: marker('value'),
  fhirRef: marker('fhir-ref'),
  loinc: marker('loinc'),
};

const LIST_KEYS = ['scenarios', 'unitName'];
const SUMMARY_KEYS = ['id', 'patientName', 'title', 'type'];
const CHART_KEYS = ['id', 'lines', 'patientName', 'title', 'type', 'unitName', 'version'];
const LINE_KEYS = ['fhirRef', 'label', 'lineNo', 'loincCode', 'section', 'value'];
const keys = (o: object) => Object.keys(o).sort();

describe.skipIf(!url)('A3 scenario readers', () => {
  let admin: Sql;
  let sql: Sql;
  let westId = '';
  let bed12Id = '';
  let westLearner: Session;
  let markerLearner: Session;
  let markerUnitId = '';
  let approvedId = '';
  let draftId = '';
  let retiredId = '';

  const profileId = async (name: string) => (await sql<{ id: string }[]>`select id from profiles where display_name = ${name}`)[0]!.id;
  const sessionFor = async (name: string, role: 'learner' | 'educator', accept: boolean) => {
    const id = await profileId(name);
    if (accept) await sql`update profiles set notice_accepted_at = now(), notice_version = ${NOTICE_VERSION} where id = ${id}`;
    const token = signSession({ profileId: id, role, expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
    return (await loadSession(sql, token, role, SECRET))!;
  };
  const counts = async () =>
    (await sql<{ n: string }[]>`
      select (select count(*) from scenarios)::text || '/' || (select count(*) from chart_lines)::text || '/' ||
             (select count(*) from attempts)::text || '/' || (select count(*) from audit_log)::text as n`)[0]!.n;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(sql);
    await seed(sql, { asOf: AS_OF });
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
    bed12Id = (await sql<{ id: string }[]>`select id from scenarios where title = ${BED12_TITLE}`)[0]!.id;
    westLearner = await sessionFor('Judge Learner 1', 'learner', true);

    // A second unit whose every forbidden field holds a marker.
    markerUnitId = (await sql<{ id: string }[]>`insert into units (name) values (${ALLOWED.unitName}) returning id`)[0]!.id;
    const learnerId = randomUUID();
    const otherLearnerId = randomUUID();
    const educatorId = randomUUID();
    await sql`
      insert into profiles (id, display_name, role, unit_id, notice_accepted_at, notice_version)
      values (${learnerId}, 'A3 marker learner', 'learner', ${markerUnitId}, now(), ${NOTICE_VERSION}),
             (${otherLearnerId}, ${FORBIDDEN.otherLearnerName}, 'learner', ${markerUnitId}, now(), ${NOTICE_VERSION}),
             (${educatorId}, ${FORBIDDEN.educatorName}, 'educator', ${markerUnitId}, now(), ${NOTICE_VERSION})`;
    markerLearner = { profileId: learnerId, role: 'learner', unitId: markerUnitId, isGuest: false, noticeAccepted: true, expiresAt: null };

    const patientId = (await sql<{ id: string }[]>`
      insert into patients (synthea_id, display_name, fhir_bundle_json, chart_json)
      values (${FORBIDDEN.syntheaId}, ${ALLOWED.patientName},
              ${sql.json({ resourceType: 'Bundle', note: FORBIDDEN.fhirBundle })}, ${sql.json({ note: FORBIDDEN.chartJson })})
      returning id`)[0]!.id;
    const otherPatientId = (await sql<{ id: string }[]>`
      insert into patients (synthea_id, display_name, fhir_bundle_json, chart_json)
      values (${marker('other-synthea')}, 'A3 other patient', '{}'::jsonb, '{}'::jsonb) returning id`)[0]!.id;
    const lineIds = await sql<{ id: string; line_no: number }[]>`
      insert into chart_lines (patient_id, line_no, section, label, value, fhir_resource_ref, loinc_code, is_abnormal)
      values (${patientId}, 2, 'Labs', 'Second', 'second value', null, null, true),
             (${patientId}, 1, ${ALLOWED.section}, ${ALLOWED.label}, ${ALLOWED.value}, ${ALLOWED.fhirRef}, ${ALLOWED.loinc}, false),
             (${patientId}, 3, 'Vitals', 'Third', 'third value', 'Observation/x', null, false),
             (${otherPatientId}, 1, 'Labs', 'Other', ${FORBIDDEN.otherPatientLine}, null, null, false)
      returning id, line_no`;

    const scenario = async (title: string, status: string, patient: string) =>
      (await sql<{ id: string }[]>`
        insert into scenarios (type, title, patient_id, unit_id, version, status, scenario_json)
        values ('handoff', ${title}, ${patient}, ${markerUnitId}, ${ALLOWED.version}, ${status}::content_status,
                ${sql.json({ reviewStatus: FORBIDDEN.scenarioJsonReview, hint: FORBIDDEN.scenarioJsonHint })})
        returning id`)[0]!.id;
    approvedId = await scenario(ALLOWED.title, 'approved', patientId);
    draftId = await scenario(FORBIDDEN.draftTitle, 'draft', otherPatientId);
    retiredId = await scenario(FORBIDDEN.retiredTitle, 'retired', otherPatientId);

    await sql`
      insert into scenario_secrets (scenario_id, cue_json, script_json, allowed_numbers)
      values (${approvedId}, ${sql.json({ cue: [[FORBIDDEN.cueJson]] })}, ${sql.json({ line: FORBIDDEN.scriptJson })},
              ${sql`array[${FORBIDDEN.allowedNumber}]::text[]`})`;
    const keyId = (await sql<{ id: string }[]>`
      insert into scoring_keys (scenario_id, purpose, version, status)
      values (${approvedId}, 'handoff', ${FORBIDDEN.keyVersion}, 'approved') returning id`)[0]!.id;
    const keyItemId = (await sql<{ id: string }[]>`
      insert into scoring_key_items (key_id, label, sbar_section, chart_line_id, critical, ncjmm_step, cex_domain, aacn_code, cue_family, keywords)
      values (${keyId}, ${FORBIDDEN.keyItemLabel}, 'A', ${lineIds.find((l) => l.line_no === 1)!.id}, true, 'recognize_cues', 'content',
              ${FORBIDDEN.keyItemAacn}, 'deterioration_recognition', ${sql`array[${FORBIDDEN.keyItemKeyword}]::text[]`})
      returning id`)[0]!.id;
    await sql`
      insert into attempts (learner_id, scenario_id, kind, status, transcript, decisions_json)
      values (${learnerId}, ${approvedId}, 'handoff', 'in_progress', ${FORBIDDEN.ownTranscript}, ${sql.json({ note: FORBIDDEN.ownDecisions })})`;
    // Another learner's submitted and scored attempt on the same scenario, with every text field marked.
    const scoredId = (await sql<{ id: string }[]>`
      insert into attempts (learner_id, scenario_id, kind, status, scoring_status, transcript, route_option, stt_source,
                            call_log_json, call_result_json, key_hash, submitted_at)
      values (${otherLearnerId}, ${approvedId}, 'handoff', 'submitted', 'succeeded', ${FORBIDDEN.otherTranscript},
              ${FORBIDDEN.attemptRoute}, ${FORBIDDEN.attemptSttSource}, ${sql.json({ log: FORBIDDEN.attemptCallLog })},
              ${sql.json({ result: FORBIDDEN.attemptCallResult })}, ${FORBIDDEN.attemptKeyHash}, now())
      returning id`)[0]!.id;
    const feedbackId = (await sql<{ id: string }[]>`
      insert into feedback (attempt_id, model, prompt_version, key_version, coverage_json, cex_comments_json)
      values (${scoredId}, ${FORBIDDEN.feedbackModel}, 'test', ${FORBIDDEN.feedbackKeyVersion},
              ${sql.json({ note: FORBIDDEN.feedbackCoverage })}, ${sql.json([FORBIDDEN.feedbackCexComments])})
      returning id`)[0]!.id;
    const feedbackItemId = (await sql<{ id: string }[]>`
      insert into feedback_items (feedback_id, key_item_id, verdict, evidence, comment, confidence, triage_tier)
      values (${feedbackId}, ${keyItemId}, 'missed', ${FORBIDDEN.feedbackItemEvidence}, ${FORBIDDEN.feedbackItemComment}, 0.5, 'standard_sample')
      returning id`)[0]!.id;
    await sql`
      insert into educator_reviews (feedback_item_id, educator_id, note)
      values (${feedbackItemId}, ${educatorId}, ${FORBIDDEN.educatorReviewNote})`;
  }, 60_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  describe('the seeded Bed 12 scenario', () => {
    it('lists exactly the approved Bed 12 scenario for a 4-West learner (F010)', async () => {
      const list = await listScenarios(sql, westLearner);
      expect(list).toEqual({
        unitName: UNIT_WEST,
        scenarios: [{ id: bed12Id, title: BED12_TITLE, type: 'handoff', patientName: 'Bed 12, synthetic patient' }],
      });
    });

    it('uses the neutral title before submission; the descriptive one is stored only with the scenario secrets', async () => {
      const [row] = await sql<{ title: string; results_title: string | null; display: string }[]>`
        select s.title, x.script_json->>'resultsTitle' as results_title, s.scenario_json::text as display
          from scenarios s join scenario_secrets x on x.scenario_id = s.id where s.id = ${bed12Id}`;
      expect(row!.title).toBe(BED12_TITLE);
      expect(row!.results_title).toBe(BED12_RESULTS_TITLE);
      // scenario_json is display data: it holds neither title nor any finding word.
      expect(row!.display).not.toMatch(/resultsTitle|Falling Pressure|potassium/i);

      const list = await listScenarios(sql, westLearner);
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      // Neither title a learner sees names a finding.
      for (const title of [list.scenarios[0]!.title, read.chart.title]) {
        expect(title).toBe(BED12_TITLE);
        expect(title).not.toMatch(/potassium|pressure|falling|low|hypo|\bk\b|bp\b/i);
      }
      // The descriptive title is in neither result, in any field.
      const out = JSON.stringify([list, read]);
      for (const phrase of [BED12_RESULTS_TITLE, 'Falling Pressure', 'Low Potassium']) expect(out, phrase).not.toContain(phrase);
      // The chart values themselves stay visible: the learner finds the evidence there.
      expect(read.chart.lines.find((l) => l.lineNo === 14)!.value).toBe('K⁺ 3.1 mEq/L, repeat BMP pending');
      expect(read.chart.lines.find((l) => l.lineNo === 10)!.value).toBe('118/70, 104/64, 96/60, 90/58');
    });

    it('returns 20 chart lines numbered 1 to 20 in order (F013)', async () => {
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      expect(read.chart.lines.map((l) => l.lineNo)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
      expect({ ...read.chart, lines: [] }).toEqual({
        id: bed12Id, title: BED12_TITLE, type: 'handoff', version: '1.0', unitName: UNIT_WEST,
        patientName: 'Bed 12, synthetic patient', lines: [],
      });
    });

    it('lines #8, #9 and #14 hold the fixed facts of SRS §6.2 (F013, F014)', async () => {
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      const line = (n: number) => read.chart.lines.find((l) => l.lineNo === n)!;
      expect(line(8).value).toContain('IV furosemide 40 mg');
      expect(line(9).value).toBe('Morse Fall Risk Score 65, High');
      expect(line(14)).toEqual({
        lineNo: 14, section: 'Labs', label: 'Potassium', value: 'K⁺ 3.1 mEq/L, repeat BMP pending',
        fhirRef: 'Observation/obs-k-31', loincCode: '2823-3',
      });
      expect(line(5).fhirRef).toBeNull();
      expect(line(5).loincCode).toBeNull();
    });

    it('the patient identifier is the neutral synthetic one everywhere it is stored or shown (C21)', async () => {
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      expect(read.chart.lines.find((l) => l.lineNo === 1)!.fhirRef).toBe('Patient/synthetic-bed12');
      expect(JSON.stringify(read)).not.toMatch(/synthea/i);
      const [p] = await sql<{ synthea_id: string; old: number }[]>`
        select synthea_id, (select count(*)::int from patients x where x::text like '%synthea-bed12%') as old from patients`;
      expect(p).toEqual({ synthea_id: 'synthetic-bed12', old: 0 });
      expect((await sql<{ n: number }[]>`select count(*)::int as n from chart_lines where fhir_resource_ref like '%synthea-%'`)[0]!.n).toBe(0);
    });

    it('Line #11 keeps the approved demo wording (Sim, Nov 15; SRS §6.2 says "PVC ectopy on telemetry")', async () => {
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      expect(read.chart.lines.find((l) => l.lineNo === 11)).toEqual({
        lineNo: 11, section: 'Telemetry', label: 'Rhythm', value: 'Sinus tachycardia with new PVCs', fhirRef: null, loincCode: null,
      });
    });

    it('shows vitals and a blood-pressure trend: BP is the only trend, the other vitals are single readings (F012 partial)', async () => {
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      const vitals = read.chart.lines.filter((l) => l.section === 'Vitals').map((l) => [l.lineNo, l.label, l.value]);
      expect(vitals).toEqual([
        [10, 'Blood pressure trend', '118/70, 104/64, 96/60, 90/58'],
        [12, 'HR and RR', 'HR 108, RR 22'],
        [13, 'SpO₂ and temperature', '94% on room air, 36.9 °C'],
      ]);
      expect(read.chart.lines.filter((l) => /trend/i.test(l.label)).map((l) => l.lineNo)).toEqual([10]);
    });

    it('covers every part of the chart that F012 names', async () => {
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      const sections = new Set(read.chart.lines.map((l) => l.section));
      for (const s of ['Demographics', 'Problems', 'Medications', 'Allergies', 'Vitals', 'Labs', 'Safety', 'Status', 'Communication']) {
        expect(sections.has(s), s).toBe(true);
      }
      const labels = read.chart.lines.map((l) => l.label);
      for (const l of ['Scheduled oral', 'Scheduled IV', 'As needed', 'Morse Fall Scale', 'Code status', 'Preferred language', 'Blood pressure trend']) {
        expect(labels, l).toContain(l);
      }
      expect(read.chart.lines.find((l) => l.label === 'Potassium')!.value).toContain('pending');
    });
  });

  describe('who may read', () => {
    it('refuses an educator, an unaccepted notice and a session with no unit', async () => {
      const educator = await sessionFor('Demo Educator (4-West)', 'educator', true);
      const unaccepted = await sessionFor('Judge Learner 2', 'learner', false);
      expect(unaccepted.noticeAccepted).toBe(false);
      for (const session of [educator, unaccepted, { ...westLearner, unitId: null }]) {
        await expect(listScenarios(sql, session)).rejects.toBeInstanceOf(ScenarioAccessError);
        await expect(readScenarioChart(sql, session, bed12Id)).rejects.toBeInstanceOf(ScenarioAccessError);
      }
    });

    it('answers the same not_found for a malformed, unknown, other-unit, draft and retired id', async () => {
      const notFound = { status: 'not_found' };
      for (const id of ['', 'abc', "'; drop table scenarios; --", `${bed12Id}x`, randomUUID(), approvedId]) {
        expect(await readScenarioChart(sql, westLearner, id), id).toEqual(notFound);
      }
      for (const id of [bed12Id, draftId, retiredId]) {
        expect(await readScenarioChart(sql, markerLearner, id), id).toEqual(notFound);
      }
    });

    it("keeps each unit's list to its own approved scenarios", async () => {
      const west = await listScenarios(sql, westLearner);
      const other = await listScenarios(sql, markerLearner);
      expect(west.scenarios.map((s) => s.id)).toEqual([bed12Id]);
      expect(other.scenarios.map((s) => s.id)).toEqual([approvedId]);
    });

    it('writes nothing', async () => {
      const before = await counts();
      await listScenarios(sql, markerLearner);
      await readScenarioChart(sql, markerLearner, approvedId);
      await readScenarioChart(sql, markerLearner, draftId);
      expect(await counts()).toBe(before);
    });
  });

  describe('nothing a learner must not see comes back (markers and allowlist)', () => {
    it('returns exactly the allowed fields, at every level', async () => {
      const list = await listScenarios(sql, markerLearner);
      const read = await readScenarioChart(sql, markerLearner, approvedId);
      if (read.status !== 'ok') throw new Error('expected the marker chart');
      expect(keys(list)).toEqual(LIST_KEYS);
      for (const s of list.scenarios) expect(keys(s)).toEqual(SUMMARY_KEYS);
      expect(keys(read)).toEqual(['chart', 'status']);
      expect(keys(read.chart)).toEqual(CHART_KEYS);
      expect(read.chart.lines).toHaveLength(3);
      for (const l of read.chart.lines) expect(keys(l)).toEqual(LINE_KEYS);
      // The same holds for the seeded scenario.
      const bed12 = await readScenarioChart(sql, westLearner, bed12Id);
      if (bed12.status !== 'ok') throw new Error('expected the Bed 12 chart');
      expect(keys(bed12.chart)).toEqual(CHART_KEYS);
      for (const l of bed12.chart.lines) expect(keys(l)).toEqual(LINE_KEYS);
    });

    it('returns every allowed marker, which proves the test can see markers', async () => {
      const list = JSON.stringify(await listScenarios(sql, markerLearner));
      const chart = JSON.stringify(await readScenarioChart(sql, markerLearner, approvedId));
      for (const name of ['unitName', 'title', 'patientName'] as const) expect(list, name).toContain(ALLOWED[name]);
      for (const [name, value] of Object.entries(ALLOWED)) expect(chart, name).toContain(value);
    });

    it.each(Object.keys(FORBIDDEN) as (keyof typeof FORBIDDEN)[])('never returns the marker planted in %s', async (name) => {
      const list = JSON.stringify(await listScenarios(sql, markerLearner));
      const chart = JSON.stringify(await readScenarioChart(sql, markerLearner, approvedId));
      // The marker really is stored, so its absence below means something.
      const stored = await sql<{ n: number }[]>`
        select (
          (select count(*) from scenario_secrets where cue_json::text || script_json::text || allowed_numbers::text like ${`%${FORBIDDEN[name]}%`}) +
          (select count(*) from scoring_keys where version = ${FORBIDDEN[name]}) +
          (select count(*) from scoring_key_items where label || aacn_code || keywords::text like ${`%${FORBIDDEN[name]}%`}) +
          (select count(*) from patients where synthea_id || fhir_bundle_json::text || chart_json::text like ${`%${FORBIDDEN[name]}%`}) +
          (select count(*) from scenarios where title || scenario_json::text like ${`%${FORBIDDEN[name]}%`}) +
          (select count(*) from attempts where concat_ws(' ', transcript, decisions_json::text, route_option, stt_source,
                                                         call_log_json::text, call_result_json::text, key_hash) like ${`%${FORBIDDEN[name]}%`}) +
          (select count(*) from feedback where concat_ws(' ', model, key_version, coverage_json::text, cex_comments_json::text) like ${`%${FORBIDDEN[name]}%`}) +
          (select count(*) from feedback_items where concat_ws(' ', evidence, comment) like ${`%${FORBIDDEN[name]}%`}) +
          (select count(*) from educator_reviews where note = ${FORBIDDEN[name]}) +
          (select count(*) from profiles where display_name = ${FORBIDDEN[name]}) +
          (select count(*) from chart_lines where value = ${FORBIDDEN[name]})
        )::int as n`;
      expect(stored[0]!.n).toBeGreaterThan(0);
      expect(list).not.toContain(FORBIDDEN[name]);
      expect(chart).not.toContain(FORBIDDEN[name]);
    });

    it('returns no attempt: not the seeded ones, not another learner\'s, not the learner\'s own (RecentAttempts is deferred to A5/B5)', async () => {
      // Attempts exist for both scenarios, so their absence below means something.
      expect((await sql<{ n: number }[]>`select count(*)::int as n from attempts where is_synthetic_seed and scenario_id = ${bed12Id}`)[0]!.n).toBeGreaterThan(0);
      expect((await sql<{ n: number }[]>`select count(*)::int as n from attempts where learner_id = ${markerLearner.profileId}`)[0]!.n).toBe(1);
      expect((await sql<{ n: number }[]>`select count(*)::int as n from attempts where scenario_id = ${approvedId}`)[0]!.n).toBe(2);
      const results = [
        await listScenarios(sql, westLearner), await readScenarioChart(sql, westLearner, bed12Id),
        await listScenarios(sql, markerLearner), await readScenarioChart(sql, markerLearner, approvedId),
      ];
      const fieldNames = new Set<string>();
      const walk = (v: unknown): void => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { fieldNames.add(k); walk(x); }
      };
      results.forEach(walk);
      expect([...fieldNames].sort()).toEqual([...new Set([...LIST_KEYS, ...SUMMARY_KEYS, ...CHART_KEYS, ...LINE_KEYS, 'chart', 'status'])].sort());
    });

    it('stores a LOINC code for each Observation-backed line of Bed 12, and none for the others', async () => {
      const read = await readScenarioChart(sql, westLearner, bed12Id);
      if (read.status !== 'ok') throw new Error('expected the Bed 12 chart');
      const withCode = Object.fromEntries(read.chart.lines.filter((l) => l.loincCode !== null).map((l) => [l.lineNo, l.loincCode]));
      expect(withCode).toEqual({ 10: '8480-6', 12: '8867-4', 13: '59408-5', 14: '2823-3', 15: '19123-9', 16: '2160-0', 17: '3094-0' });
      for (const l of read.chart.lines) if (l.loincCode !== null) expect(l.fhirRef, `#${l.lineNo}`).toMatch(/^Observation\//);
    });

    it('orders chart lines by line number, whatever the insert order', async () => {
      const read = await readScenarioChart(sql, markerLearner, approvedId);
      if (read.status !== 'ok') throw new Error('expected the marker chart');
      expect(read.chart.lines.map((l) => l.lineNo)).toEqual([1, 2, 3]);
      expect(read.chart.lines[0]).toEqual({
        lineNo: 1, section: ALLOWED.section, label: ALLOWED.label, value: ALLOWED.value, fhirRef: ALLOWED.fhirRef, loincCode: ALLOWED.loinc,
      });
    });
  });
});

// Static check, no database: the reader file names no forbidden table or column in a query.
describe('lib/scenarios.ts source', () => {
  it('never names a forbidden table or column, and never selects *', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const source = readFileSync(path.resolve(import.meta.dirname, '../../lib/scenarios.ts'), 'utf8');
    const code = source.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
    for (const word of ['scenario_secrets', 'scoring_key', 'scenario_json', 'fhir_bundle_json', 'chart_json', 'attempts', 'feedback', 'select *', 'is_abnormal']) {
      expect(code, word).not.toContain(word);
    }
  });
});
