// Ticket A3 (REQ-FUNC-010, 011, 012, 013, 014). What a learner may see of a scenario BEFORE submitting:
// the scenario's name and the patient's chart lines. Read-only.
//
// Guardrail (CLAUDE.md §6): no key, hint or feedback reaches the browser before `submitted`. So every
// query here names its columns, and nothing in this file reads scenario_secrets, scoring_keys,
// scoring_key_items, scenarios.scenario_json, patients.fhir_bundle_json, patients.chart_json or
// attempts. Do not add `select *`, and do not add a field without adding it to the allowlist test in
// tests/db/scenarios.test.ts.
//
// The unit always comes from the session, never from the caller. A malformed id, an unknown id,
// another unit's scenario and a scenario that is not `approved` all answer the same `not_found`.
import { isUuid, type Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';

export class ScenarioAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScenarioAccessError';
  }
}

export type ScenarioSummary = {
  id: string;
  title: string;
  type: 'handoff' | 'escalation';
  patientName: string;
};

export type ScenarioList = { unitName: string; scenarios: ScenarioSummary[] };

export type ChartLineView = {
  lineNo: number;
  section: string;
  label: string;
  value: string;
  /** For example "Observation/obs-k-31". Null when the line has no FHIR source. */
  fhirRef: string | null;
  loincCode: string | null;
};

export type ScenarioChart = {
  id: string;
  title: string;
  type: 'handoff' | 'escalation';
  version: string;
  unitName: string;
  patientName: string;
  lines: ChartLineView[];
};

export type ScenarioChartRead = { status: 'ok'; chart: ScenarioChart } | { status: 'not_found' };

/** Learner, current notice accepted, assigned to a unit. Anything else is a programming or access error. */
function learnerUnit(session: Session): string {
  if (session.role !== 'learner' || !session.noticeAccepted || !session.unitId) {
    throw new ScenarioAccessError('Scenario views need a learner session with the notice accepted.');
  }
  return session.unitId;
}

/** Approved scenarios of the learner's own unit (REQ-FUNC-010). */
export async function listScenarios(sql: Sql, session: Session): Promise<ScenarioList> {
  const unitId = learnerUnit(session);
  const [unit] = await sql<{ name: string }[]>`select name from units where id = ${unitId}`;
  if (!unit) throw new ScenarioAccessError('The session names a unit that does not exist.');
  const rows = await sql<{ id: string; title: string; type: 'handoff' | 'escalation'; patient_name: string }[]>`
    select s.id, s.title, s.type, p.display_name as patient_name
      from scenarios s
      join patients p on p.id = s.patient_id
     where s.unit_id = ${unitId} and s.status = 'approved'
     order by s.title, s.id`;
  return {
    unitName: unit.name,
    scenarios: rows.map((r) => ({ id: r.id, title: r.title, type: r.type, patientName: r.patient_name })),
  };
}

/** One approved scenario of the learner's own unit, with its patient's chart lines in order (REQ-FUNC-012, 013, 014). */
export async function readScenarioChart(sql: Sql, session: Session, id: string): Promise<ScenarioChartRead> {
  const unitId = learnerUnit(session);
  if (!isUuid(id)) return { status: 'not_found' };
  const [row] = await sql<
    { id: string; title: string; type: 'handoff' | 'escalation'; version: string; patient_id: string; patient_name: string; unit_name: string }[]
  >`
    select s.id, s.title, s.type, s.version, s.patient_id, p.display_name as patient_name, u.name as unit_name
      from scenarios s
      join patients p on p.id = s.patient_id
      join units u on u.id = s.unit_id
     where s.id = ${id} and s.unit_id = ${unitId} and s.status = 'approved'`;
  if (!row) return { status: 'not_found' };
  const lines = await sql<
    { line_no: number; section: string; label: string; value: string; fhir_resource_ref: string | null; loinc_code: string | null }[]
  >`
    select line_no, section, label, value, fhir_resource_ref, loinc_code
      from chart_lines
     where patient_id = ${row.patient_id}
     order by line_no`;
  return {
    status: 'ok',
    chart: {
      id: row.id,
      title: row.title,
      type: row.type,
      version: row.version,
      unitName: row.unit_name,
      patientName: row.patient_name,
      lines: lines.map((l) => ({
        lineNo: l.line_no,
        section: l.section,
        label: l.label,
        value: l.value,
        fhirRef: l.fhir_resource_ref,
        loincCode: l.loinc_code,
      })),
    },
  };
}
