// Ticket A1 — FHIR import and Bed 12 chart lines (F013, F017, N022). Pure: no database.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildChart,
  ChartImportError,
  validateBundle,
  type FhirBundle,
  type FhirResource,
} from '@/scripts/synthea-to-chart';

const root = path.resolve(import.meta.dirname, '..', '..');
const readJson = (p: string) => JSON.parse(readFileSync(path.join(root, p), 'utf8'));

const bundle: FhirBundle = readJson('content/fhir/bed12.bundle.json');
const overlay = readJson('content/charts/bed12.overlay.json');
const docsBundles = readJson('docs/06a_fhir_bundles.json') as Record<string, FhirBundle>;
const clone = <T>(x: T): T => structuredClone(x);

describe('Bed 12 chart (F013, SRS §6.2)', () => {
  const chart = buildChart(bundle, overlay);
  const line = (n: number) => chart.lines.find((l) => l.line_no === n)!;

  it('has 20 lines numbered #1-#20', () => {
    expect(chart.lines.map((l) => l.line_no)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('line #8 is IV furosemide 40 mg', () => {
    expect(line(8).value).toContain('IV furosemide 40 mg');
    expect(line(8).fhir_resource_ref).toBe('MedicationRequest/med-bed12-1');
  });

  it('line #14 is K⁺ 3.1 with Observation/obs-k-31 and LOINC 2823-3', () => {
    expect(line(14).value).toContain('K⁺ 3.1 mEq/L, repeat BMP pending');
    expect(line(14).fhir_resource_ref).toBe('Observation/obs-k-31');
    expect(line(14).loinc_code).toBe('2823-3');
  });

  it('line #9 is Morse 65 High and line #11 shows PVCs', () => {
    expect(line(9).value).toBe('Morse Fall Risk Score 65, High');
    expect(line(11).value).toContain('PVCs');
  });

  it('takes LOINC codes from the bundle, not the overlay', () => {
    expect(line(10).loinc_code).toBe('8480-6');
    expect(line(5).loinc_code).toBeNull();
    expect(line(5).fhir_resource_ref).toBeNull();
  });

  it('sets is_abnormal false on every line', () => {
    expect(chart.lines.every((l) => l.is_abnormal === false)).toBe(true);
  });

  it('patient row is synthetic, labelled unreviewed, with a non-real name (N022)', () => {
    expect(chart.patient.is_synthetic).toBe(true);
    expect(chart.patient.synthea_id).toBe('synthetic-bed12');
    expect(chart.patient.chart_json.reviewStatus).toBe('DRAFT: NOT CLINICALLY REVIEWED');
    expect(chart.patient.chart_json.origin).toContain('hand-built');
    const p = bundle.entry!.find((e) => e.resource?.resourceType === 'Patient')!.resource as FhirResource & {
      name: { family: string }[];
    };
    expect(p.name[0]!.family).toBe('Synthetic');
  });
});

describe('content bundle', () => {
  it('matches the bed12 bundle in docs/06a_fhir_bundles.json', () => {
    expect(bundle).toEqual(docsBundles.bed12);
  });
});

describe('fail closed', () => {
  it('rejects a Patient without the synthetic tag', () => {
    const b = clone(bundle);
    const p = b.entry!.find((e) => e.resource?.resourceType === 'Patient')!.resource!;
    p.meta = { tag: [] };
    expect(() => validateBundle(b)).toThrow(/synthetic tag/);
  });

  it('rejects a bundle missing a required resource type', () => {
    const b = clone(bundle);
    b.entry = b.entry!.filter((e) => e.resource?.resourceType !== 'AllergyIntolerance');
    expect(() => validateBundle(b)).toThrow(/AllergyIntolerance/);
  });

  it('rejects an allergy linked to another patient (AllergyIntolerance.patient)', () => {
    const b = clone(bundle);
    b.entry!.find((e) => e.resource?.resourceType === 'AllergyIntolerance')!.resource!.patient = { reference: 'Patient/other' };
    expect(() => validateBundle(b)).toThrow(/AllergyIntolerance\/allergy-bed12 patient reference Patient\/other/);
  });

  it('rejects a resource linked to another patient, or with no patient link', () => {
    const other = clone(bundle);
    other.entry!.find((e) => e.resource?.id === 'obs-k-31')!.resource!.subject = { reference: 'Patient/other' };
    expect(() => validateBundle(other)).toThrow(/Observation\/obs-k-31 patient reference Patient\/other/);
    const none = clone(bundle);
    delete none.entry!.find((e) => e.resource?.id === 'obs-k-31')!.resource!.subject;
    expect(() => validateBundle(none)).toThrow(/Observation\/obs-k-31 patient reference \(none\)/);
  });

  it('rejects a ref that is not in the bundle', () => {
    const o = clone(overlay);
    o.lines[13].fhirRef = 'Observation/obs-missing';
    expect(() => buildChart(bundle, o)).toThrow(ChartImportError);
  });

  it('rejects line text that does not match the Observation value', () => {
    const o = clone(overlay);
    o.lines[13].value = 'K⁺ 3.4 mEq/L, repeat BMP pending';
    expect(() => buildChart(bundle, o)).toThrow(/does not contain/);
  });

  it('rejects gaps in line numbering', () => {
    const o = clone(overlay);
    o.lines = o.lines.filter((l: { lineNo: number }) => l.lineNo !== 7);
    expect(() => buildChart(bundle, o)).toThrow(/no gaps/);
  });

  it('rejects an overlay for a different patient', () => {
    const o = clone(overlay);
    o.syntheaId = 'synthea-bed07';
    expect(() => buildChart(bundle, o)).toThrow(/Overlay is for/);
  });
});

describe('additional patients (F017)', () => {
  it('imports the Bed 7 bundle through the same code', () => {
    const b7 = docsBundles.bed07!;
    const all = b7.entry!.map((e) => e.resource!);
    const patient = all.find((r) => r.resourceType === 'Patient')!;
    const obs = all.find((r) => r.resourceType === 'Observation' && typeof r.valueQuantity?.value === 'number')!;
    const o = {
      syntheaId: patient.id,
      displayName: 'Bed 7, synthetic patient',
      origin: 'hand-built synthetic bundle',
      reviewStatus: 'DRAFT: NOT CLINICALLY REVIEWED',
      source: 'test',
      lines: [
        { lineNo: 1, section: 'Demographics', label: 'Patient', value: 'Bed 7', fhirRef: `Patient/${patient.id}` },
        { lineNo: 2, section: 'Vitals', label: 'Reading', value: `${obs.valueQuantity!.value} ${obs.valueQuantity!.unit}`, fhirRef: `Observation/${obs.id}` },
      ],
    };
    const chart = buildChart(b7, o);
    expect(chart.lines).toHaveLength(2);
    expect(chart.patient.synthea_id).toBe(patient.id);
    expect(chart.lines[1]!.loinc_code).toMatch(/^\d+-\d$/);
  });
});
