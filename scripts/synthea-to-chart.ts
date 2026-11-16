// Ticket A1 — FHIR bundle + scenario overlay -> patients and chart_lines (F013, F017, N022).
// Source bundles are hand-built synthetic records (06a line 8; SDD fallback), not Synthea output.
// Pure functions (validateBundle, buildChart) are separate from the DB write and the CLI.
// Nothing here is specific to Bed 12: a new patient needs only a bundle and an overlay (F017).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { z } from 'zod';

export const SYNTHETIC_TAG = { system: 'https://shiftready.example/tags', code: 'synthetic' } as const;
/** SRS §6.3 validation rule: resource types every bundle must contain. */
export const REQUIRED_RESOURCE_TYPES = [
  'Patient',
  'Encounter',
  'Observation',
  'MedicationRequest',
  'Condition',
  'AllergyIntolerance',
] as const;
export const ORIGIN = 'hand-built synthetic bundle';
const LOINC_SYSTEM = 'http://loinc.org';

type Coding = { system?: string; code?: string; display?: string };
export type FhirResource = {
  resourceType: string;
  id: string;
  meta?: { tag?: Coding[] };
  subject?: { reference?: string };
  patient?: { reference?: string };
  code?: { coding?: Coding[]; text?: string };
  valueQuantity?: { value?: number; unit?: string };
  [key: string]: unknown;
};
export type FhirBundle = { resourceType: string; type?: string; entry?: { resource?: FhirResource }[] };

const OverlayLine = z.object({
  lineNo: z.number().int().positive(),
  section: z.string().min(1),
  label: z.string().min(1),
  value: z.string().min(1),
  fhirRef: z.string().min(1).nullable(),
});
export const Overlay = z.object({
  syntheaId: z.string().min(1),
  displayName: z.string().min(1),
  origin: z.string().min(1),
  reviewStatus: z.string().min(1),
  source: z.string().min(1),
  lines: z.array(OverlayLine).min(1),
});
export type Overlay = z.infer<typeof Overlay>;

export type ChartLineRow = {
  line_no: number;
  section: string;
  label: string;
  value: string;
  fhir_resource_ref: string | null;
  loinc_code: string | null;
  is_abnormal: boolean;
};
export type PatientRow = {
  synthea_id: string;
  display_name: string;
  fhir_bundle_json: FhirBundle;
  chart_json: { origin: string; reviewStatus: string; source: string; lines: ChartLineRow[] };
  is_synthetic: true;
};
export type Chart = { patient: PatientRow; lines: ChartLineRow[] };

export class ChartImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChartImportError';
  }
}

function resources(bundle: FhirBundle): FhirResource[] {
  return (bundle.entry ?? []).map((e) => e.resource).filter((r): r is FhirResource => !!r);
}

function hasSyntheticTag(r: FhirResource): boolean {
  return (r.meta?.tag ?? []).some((t) => t.system === SYNTHETIC_TAG.system && t.code === SYNTHETIC_TAG.code);
}

/** Structural checks only (SRS §6.3, N022). Throws ChartImportError; returns the Patient on success. */
export function validateBundle(bundle: FhirBundle): FhirResource {
  if (bundle?.resourceType !== 'Bundle') throw new ChartImportError('Not a FHIR Bundle');
  const all = resources(bundle);
  const types = new Set(all.map((r) => r.resourceType));
  const missing = REQUIRED_RESOURCE_TYPES.filter((t) => !types.has(t));
  if (missing.length) throw new ChartImportError(`Bundle is missing required resource types: ${missing.join(', ')}`);
  const patients = all.filter((r) => r.resourceType === 'Patient');
  if (patients.length !== 1) throw new ChartImportError(`Bundle must contain exactly one Patient, found ${patients.length}`);
  const patient = patients[0]!;
  if (!hasSyntheticTag(patient)) throw new ChartImportError(`Patient/${patient.id} is missing the synthetic tag; refusing to import`);
  const patientRef = `Patient/${patient.id}`;
  for (const r of all) {
    if (r === patient) continue;
    // FHIR R4 links AllergyIntolerance through `patient`; the other required types use `subject`.
    const ref = r.resourceType === 'AllergyIntolerance' ? r.patient?.reference : r.subject?.reference;
    if (ref !== patientRef) {
      throw new ChartImportError(`${r.resourceType}/${r.id} patient reference ${ref ?? '(none)'} does not match ${patientRef}`);
    }
  }
  return patient;
}

function containsNumber(text: string, n: number): boolean {
  const escaped = String(n).replace('.', '\\.');
  return new RegExp(`(?<![\\d.])${escaped}(?![\\d]|\\.\\d)`).test(text);
}

/** Bundle + overlay -> rows. Pure. Throws ChartImportError on any mismatch (fail closed). */
export function buildChart(bundle: FhirBundle, overlayInput: unknown): Chart {
  const patient = validateBundle(bundle);
  const parsed = Overlay.safeParse(overlayInput);
  if (!parsed.success) throw new ChartImportError(`Invalid overlay: ${parsed.error.message}`);
  const overlay = parsed.data;
  if (overlay.syntheaId !== patient.id) {
    throw new ChartImportError(`Overlay is for ${overlay.syntheaId}, bundle Patient is ${patient.id}`);
  }

  const byRef = new Map(resources(bundle).map((r) => [`${r.resourceType}/${r.id}`, r]));
  const lines = [...overlay.lines].sort((a, b) => a.lineNo - b.lineNo);
  lines.forEach((l, i) => {
    if (l.lineNo !== i + 1) throw new ChartImportError(`Chart lines must be numbered 1..${lines.length} with no gaps; found #${l.lineNo} at position ${i + 1}`);
  });

  const rows: ChartLineRow[] = lines.map((l) => {
    let loinc: string | null = null;
    if (l.fhirRef !== null) {
      const r = byRef.get(l.fhirRef);
      if (!r) throw new ChartImportError(`Line #${l.lineNo} references ${l.fhirRef}, which is not in the bundle`);
      if (r.resourceType === 'Observation') {
        loinc = r.code?.coding?.find((c) => c.system === LOINC_SYSTEM)?.code ?? null;
        const v = r.valueQuantity?.value;
        if (typeof v === 'number' && !containsNumber(l.value, v)) {
          throw new ChartImportError(`Line #${l.lineNo} text "${l.value}" does not contain ${l.fhirRef} value ${v}`);
        }
      }
    }
    return {
      line_no: l.lineNo,
      section: l.section,
      label: l.label,
      value: l.value,
      fhir_resource_ref: l.fhirRef,
      loinc_code: loinc,
      is_abnormal: false, // No spec defines abnormal flags (Sim, Nov 12).
    };
  });

  return {
    patient: {
      synthea_id: patient.id,
      display_name: overlay.displayName,
      fhir_bundle_json: bundle,
      chart_json: { origin: overlay.origin, reviewStatus: overlay.reviewStatus, source: overlay.source, lines: rows },
      is_synthetic: true,
    },
    lines: rows,
  };
}

type Sql = ReturnType<typeof postgres>;

/**
 * Identifiers a patient used to have, by current identifier (KNOWN_ISSUES C21; Sim, Nov 15, 2026).
 * Bed 12 was "synthea-bed12" until the content was renamed. A database seeded before that still holds
 * the old identifier until scripts/rename-patient-id.ts is run on it.
 */
export const LEGACY_PATIENT_IDS: Readonly<Record<string, readonly string[]>> = {
  'synthetic-bed12': ['synthea-bed12'],
};

export class LegacyPatientIdError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LegacyPatientIdError';
  }
}

/**
 * Refuses to go on when the database still holds this patient under a legacy identifier.
 * Writing the chart then would create a SECOND patient next to the old one, because the upsert
 * matches on the identifier.
 *
 * Read-only: one select. It never renames, deletes or merges. A fresh database and a database that
 * holds only the current identifier pass. Call it before the first write: scripts/seed.ts does so
 * before step 1, and writeChart does so again for the importer CLI.
 */
export async function assertNoLegacyPatient(
  sql: Sql,
  syntheaId: string,
  legacyIds: Readonly<Record<string, readonly string[]>> = LEGACY_PATIENT_IDS,
): Promise<void> {
  const legacy = legacyIds[syntheaId] ?? [];
  if (legacy.length === 0) return;
  const rows = await sql<{ synthea_id: string }[]>`
    select synthea_id from patients where synthea_id in ${sql([syntheaId, ...legacy])}`;
  const found = legacy.filter((old) => rows.some((r) => r.synthea_id === old));
  if (found.length === 0) return;
  const old = found[0]!;
  if (rows.some((r) => r.synthea_id === syntheaId)) {
    throw new LegacyPatientIdError(
      `Both "${old}" and "${syntheaId}" exist in this database. Nothing was written. ` +
        'They must be resolved by hand: neither this check nor scripts/rename-patient-id.ts will rename, merge or delete either one.',
    );
  }
  throw new LegacyPatientIdError(
    `This database still holds the patient as "${old}"; the content now calls it "${syntheaId}". Nothing was written. ` +
      'Rename it in place first, then seed again: ' +
      `(1) dry run: pnpm tsx scripts/rename-patient-id.ts --from ${old} --to ${syntheaId} ` +
      '(2) read the report (target, counts) ' +
      '(3) the same command with --apply. ' +
      'For a hosted database add --env-file=.env.hosted after "tsx" and treat step 3 as a separately reviewed step.',
  );
}

/**
 * Upserts the patient and its chart lines in one transaction. Idempotent. Returns the patient id.
 * Lines are upserted on (patient_id, line_no) so their ids stay stable: scoring_key_items and
 * feedback_items reference chart_lines, and a delete-and-reinsert would break a reseed (A2).
 */
export async function writeChart(sql: Sql, chart: Chart): Promise<string> {
  const p = chart.patient;
  await assertNoLegacyPatient(sql, p.synthea_id);
  return sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into patients (synthea_id, display_name, fhir_bundle_json, chart_json, is_synthetic)
      values (${p.synthea_id}, ${p.display_name}, ${tx.json(p.fhir_bundle_json as never)}, ${tx.json(p.chart_json as never)}, true)
      on conflict (synthea_id) do update set
        display_name = excluded.display_name,
        fhir_bundle_json = excluded.fhir_bundle_json,
        chart_json = excluded.chart_json
      returning id`;
    const patientId = row!.id;
    await tx`delete from chart_lines where patient_id = ${patientId} and line_no > ${chart.lines.length}`;
    const lineRows = chart.lines.map((l) => ({ patient_id: patientId, ...l }));
    await tx`
      insert into chart_lines ${tx(lineRows, 'patient_id', 'line_no', 'section', 'label', 'value', 'fhir_resource_ref', 'loinc_code', 'is_abnormal')}
      on conflict (patient_id, line_no) do update set
        section = excluded.section,
        label = excluded.label,
        value = excluded.value,
        fhir_resource_ref = excluded.fhir_resource_ref,
        loinc_code = excluded.loinc_code,
        is_abnormal = excluded.is_abnormal`;
    return patientId;
  }) as Promise<string>;
}

export function loadChartFiles(bundlePath: string, overlayPath: string): Chart {
  const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as FhirBundle;
  const overlay: unknown = JSON.parse(readFileSync(overlayPath, 'utf8'));
  return buildChart(bundle, overlay);
}

// CLI: tsx scripts/synthea-to-chart.ts --bundle <path> --overlay <path>
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    const v = i > -1 ? process.argv[i + 1] : undefined;
    if (!v) throw new Error(`${name} <path> is required`);
    return path.resolve(v);
  };
  const { loadLocalEnv, requireDatabaseUrl } = await import('./migrate');
  loadLocalEnv();
  const chart = loadChartFiles(arg('--bundle'), arg('--overlay'));
  const sql = postgres(requireDatabaseUrl(), { onnotice: () => {}, max: 1 });
  try {
    const id = await writeChart(sql, chart);
    console.log(`Imported ${chart.patient.synthea_id} (${ORIGIN}) as patient ${id}: ${chart.lines.length} chart lines.`);
  } catch (err) {
    console.error('Chart import failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
