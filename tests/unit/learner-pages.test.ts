// Ticket A3 (F007, F009, F010, F012, F013, F014). Renders the learner components to static HTML and checks
// the two page files statically. No database, no browser.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChartView, fhirBadgeText, lineNumberLabel } from '@/components/chart/ChartView';
import { NO_SCENARIOS, OPEN_CHART, scenarioHref } from '@/components/learner/labels';
import { ScenarioList } from '@/components/learner/ScenarioList';
import { NOT_REVIEWED_TEXT } from '@/components/shared/NotReviewedBadge';
import { SYNTHETIC_BANNER_TEXT } from '@/components/shared/SyntheticBanner';
import type { ChartLineView, ScenarioSummary } from '@/lib/scenarios';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const overlay = JSON.parse(readFileSync(path.join(ROOT, 'content/charts/bed12.overlay.json'), 'utf8')) as {
  lines: { lineNo: number; section: string; label: string; value: string; fhirRef?: string }[];
};
/**
 * LOINC codes as the importer stores them: one for every line whose source is an Observation with a
 * LOINC coding. tests/db/scenarios.test.ts checks the same seven against the seeded database.
 */
const LOINC: Record<number, string> = {
  10: '8480-6', 12: '8867-4', 13: '59408-5', 14: '2823-3', 15: '19123-9', 16: '2160-0', 17: '3094-0',
};
/** The 20 seeded lines in the reader's shape. */
const LINES: ChartLineView[] = overlay.lines.map((l) => ({
  lineNo: l.lineNo,
  section: l.section,
  label: l.label,
  value: l.value,
  fhirRef: l.fhirRef ?? null,
  loincCode: LOINC[l.lineNo] ?? null,
}));
const ID = '11111111-1111-4111-8111-111111111111';
const SCENARIO: ScenarioSummary = { id: ID, title: 'Bed 12: Patient hand-off', type: 'handoff', patientName: 'Bed 12, synthetic patient' };

const chartHtml = (lines: readonly ChartLineView[] = LINES) =>
  renderToStaticMarkup(createElement(ChartView, { patientName: 'Bed 12, synthetic patient', lines }));
const listHtml = (scenarios: readonly ScenarioSummary[]) =>
  renderToStaticMarkup(createElement(ScenarioList, { unitName: '4-West Med-Surg', scenarios }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('ChartView', () => {
  it('shows the exact synthetic-data banner and the exact review label (F007, F009)', () => {
    const html = chartHtml();
    expect(html).toContain(SYNTHETIC_BANNER_TEXT);
    expect(SYNTHETIC_BANNER_TEXT).toBe('SYNTHETIC TRAINING PATIENT — NOT REAL PHI');
    expect(html).toContain(NOT_REVIEWED_TEXT);
    expect(NOT_REVIEWED_TEXT).toBe('Not clinically reviewed');
  });

  it('numbers the lines "#1" to "#20", each once and in order, with no other numbering (F013)', () => {
    const html = chartHtml();
    const numbers = [...html.matchAll(/<span class="chart-line__number">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => `#${i + 1}`));
    expect(lineNumberLabel(8)).toBe('#8');
    // A plain list, so nothing adds a second, automatic number.
    expect(html).not.toContain('<ol');
    expect((html.match(/<li /g) ?? []).length).toBe(20);
    expect(html).not.toMatch(/Line \d|Line #/);
  });

  it('the stylesheet adds no counter to chart lines', () => {
    const css = readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8');
    expect(css).not.toMatch(/counter\([^)]*chart-line/);
    expect(css).not.toMatch(/counter-(reset|increment):\s*chart-line/);
    expect(css).not.toMatch(/\.chart-line::before/);
  });

  it('shows section, label and value of every line (F012)', () => {
    const t = text(chartHtml());
    for (const l of LINES) {
      expect(t, `#${l.lineNo}`).toContain(l.section);
      expect(t, `#${l.lineNo}`).toContain(l.label);
      expect(t, `#${l.lineNo}`).toContain(l.value);
    }
    expect(t).toContain('IV furosemide 40 mg every 12 hours, last given 18:00');
    expect(t).toContain('K⁺ 3.1 mEq/L, repeat BMP pending');
  });

  it('formats the provenance badge as in F014, with LOINC only when a code is stored', () => {
    expect(fhirBadgeText('Observation/obs-k-31', '2823-3')).toBe('FHIR R4 Observation/obs-k-31 | LOINC 2823-3');
    expect(fhirBadgeText('MedicationRequest/med-bed12-1', null)).toBe('FHIR R4 MedicationRequest/med-bed12-1');
    const html = chartHtml();
    expect(html).toContain('<span class="fhir-badge">FHIR R4 Observation/obs-k-31 | LOINC 2823-3</span>');
    expect(html).toContain('<span class="fhir-badge">FHIR R4 MedicationRequest/med-bed12-1</span>');
    // Every Observation line carries its own code; a line without one has no LOINC part.
    expect(html).toContain('<span class="fhir-badge">FHIR R4 Observation/obs-bed12-sbp-4 | LOINC 8480-6</span>');
    expect((html.match(/\| LOINC /g) ?? []).length).toBe(Object.keys(LOINC).length);
  });

  it('shows a badge on exactly the lines that have a FHIR source', () => {
    const withSource = LINES.filter((l) => l.fhirRef !== null);
    expect(withSource.length).toBeGreaterThan(0);
    expect(withSource.length).toBeLessThan(20);
    expect((chartHtml().match(/class="fhir-badge"/g) ?? []).length).toBe(withSource.length);
    const one = chartHtml([{ lineNo: 5, section: 'Communication', label: 'Preferred language', value: 'Spanish', fhirRef: null, loincCode: '0000-0' }]);
    expect(one).not.toContain('fhir-badge');
    expect(one).not.toContain('LOINC');
  });

  it('shows no "synthea" on the patient screen: the Patient badge uses the neutral identifier (C21)', () => {
    const html = chartHtml();
    expect(html).toContain('<span class="fhir-badge">FHIR R4 Patient/synthetic-bed12</span>');
    expect(html).not.toMatch(/synthea/i);
    for (const file of ['content/fhir/bed12.bundle.json', 'content/charts/bed12.overlay.json', 'content/scenarios/bed12.scenario.json']) {
      expect(readFileSync(path.join(ROOT, file), 'utf8'), file).not.toContain('synthea-bed12');
    }
  });

  it('marks no line: every line has the same class and no hint of the key', () => {
    const html = chartHtml();
    expect((html.match(/<li class="chart-line">/g) ?? []).length).toBe(20);
    expect(html).not.toMatch(/highlight|abnormal|critical|is-|aria-current|<mark|<strong|<b>/i);
  });

  it('has no form, text box or button', () => {
    expect(chartHtml()).not.toMatch(/<form|<textarea|<input|<button/);
  });

  it('renders only the allowed fields: extra data on a line never reaches the HTML', () => {
    const SECRET = 'ZZ-forbidden-marker-7f3a';
    const lines = LINES.slice(0, 3).map((l) => ({ ...l, isAbnormal: SECRET, keyItemLabel: SECRET, cue: [SECRET], hint: { text: SECRET } }));
    const html = renderToStaticMarkup(
      createElement(ChartView, { patientName: 'P', lines, cueJson: SECRET, allowedNumbers: [SECRET] } as unknown as Parameters<typeof ChartView>[0]),
    );
    expect(html).not.toContain(SECRET);
    expect(html).toContain(lines[0]!.value);
  });

  it('escapes chart text', () => {
    const html = chartHtml([{ lineNo: 1, section: 'S', label: 'L', value: '<script>alert(1)</script>', fhirRef: '"><img>', loincCode: null }]);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
  });
});

describe('ScenarioList', () => {
  it('shows each scenario with the review label and a link to its chart (F009, F010)', () => {
    const html = listHtml([SCENARIO]);
    expect(html).toContain(SCENARIO.title);
    expect(html).toContain(SCENARIO.patientName);
    expect(html).toContain(NOT_REVIEWED_TEXT);
    expect(scenarioHref(ID)).toBe(`/learn/scenarios/${ID}`);
    expect(html).toContain(`href="/learn/scenarios/${ID}"`);
    expect(text(html)).toContain(OPEN_CHART);
    expect(html).not.toMatch(/<button|<form/);
  });

  it('shows the exact synthetic-data banner, once, because each card names a patient (F007)', () => {
    const html = listHtml([SCENARIO, { ...SCENARIO, id: '22222222-2222-4222-8222-222222222222' }]);
    expect(html.split(SYNTHETIC_BANNER_TEXT).length - 1).toBe(1);
    expect(html.indexOf(SYNTHETIC_BANNER_TEXT)).toBeLessThan(html.indexOf(SCENARIO.patientName));
  });

  it('says so plainly when there is no scenario, and shows no patient banner with no patient', () => {
    const html = listHtml([]);
    expect(html).toContain(NO_SCENARIOS);
    expect(html).not.toContain('href=');
    expect(html).not.toContain(SYNTHETIC_BANNER_TEXT);
  });

  it('renders only the allowed fields', () => {
    const SECRET = 'ZZ-forbidden-marker-91bc';
    const html = listHtml([{ ...SCENARIO, scenarioJson: { hint: SECRET }, cueJson: SECRET, status: SECRET } as unknown as ScenarioSummary]);
    expect(html).not.toContain(SECRET);
  });
});

// Content decision (Sim, Nov 15, 2026): before submission the scenario is called "Bed 12: Patient hand-off".
// The descriptive title names the findings and may appear only on the results page.
describe('scenario title before submission', () => {
  const NEUTRAL = 'Bed 12: Patient hand-off';
  const DESCRIPTIVE = 'Bed 12: Falling Pressure and Low Potassium';
  const content = JSON.parse(readFileSync(path.join(ROOT, 'content/scenarios/bed12.scenario.json'), 'utf8')) as {
    scenario: { title: string; scenarioJson: Record<string, unknown> };
    secrets: { scriptJson: { resultsTitle?: string; resultsTitleRule?: string } };
  };
  const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
  /** Everything that renders or feeds a learner screen before submission. */
  const PRE_SUBMISSION_FILES = [
    'app/(learner)/learn/page.tsx',
    'app/(learner)/learn/scenarios/[id]/page.tsx',
    'components/chart/ChartView.tsx',
    'components/learner/ScenarioList.tsx',
    'components/learner/labels.ts',
    'lib/scenarios.ts',
    'lib/page-session.ts',
    'app/layout.tsx',
  ];

  it('the seeded title is neutral and names no finding', () => {
    expect(content.scenario.title).toBe(NEUTRAL);
    expect(content.scenario.title).not.toMatch(/potassium|pressure|falling|low|hypo/i);
  });

  it('the descriptive title is kept with the secrets, for the results page, with its rule beside it', () => {
    expect(content.secrets.scriptJson.resultsTitle).toBe(DESCRIPTIVE);
    expect(content.secrets.scriptJson.resultsTitleRule).toMatch(/only after the attempt is submitted/);
    // Not in scenarioJson, which is display data and must hold no finding word.
    expect(JSON.stringify(content.scenario.scenarioJson)).not.toMatch(/resultsTitle|Falling Pressure|potassium/i);
  });

  it('no pre-submission file can reach the descriptive title', () => {
    for (const file of PRE_SUBMISSION_FILES) {
      const source = read(file);
      const code = source.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
      expect(code, file).not.toMatch(/resultsTitle|scenario_json|scenarioJson|script_json|scriptJson|scenario_secrets/);
      expect(source, file).not.toMatch(/Falling Pressure|Low Potassium/);
    }
  });

  it('page metadata is fixed text, never built from the scenario', () => {
    const list = read('app/(learner)/learn/page.tsx');
    const scenario = read('app/(learner)/learn/scenarios/[id]/page.tsx');
    expect(list).toContain("export const metadata = { title: 'Learner — ShiftReady' };");
    expect(scenario).toContain("export const metadata = { title: 'Scenario — ShiftReady' };");
    for (const source of [list, scenario]) expect(source).not.toMatch(/generateMetadata|openGraph|description:/);
  });

  it('no accessibility label or attribute carries a scenario title', () => {
    for (const file of PRE_SUBMISSION_FILES.filter((f) => f.endsWith('.tsx'))) {
      expect(read(file), file).not.toMatch(/aria-label=|aria-description|title=\{|alt=\{/);
    }
    // The title appears in the rendered list exactly once, as visible heading text.
    const html = listHtml([SCENARIO]);
    expect(html.split(NEUTRAL).length - 1).toBe(1);
    expect(html).toContain(`<h3>${NEUTRAL}</h3>`);
  });

  it('rendered list and chart hold the neutral title only, and the chart values stay visible', () => {
    const html = listHtml([SCENARIO]) + chartHtml();
    expect(html).toContain(NEUTRAL);
    expect(html).not.toMatch(/Falling Pressure|Low Potassium/);
    expect(text(html)).toContain('K⁺ 3.1 mEq/L, repeat BMP pending');
    expect(text(html)).toContain('118/70, 104/64, 96/60, 90/58');
  });
});

describe('learner page files', () => {
  const list = readFileSync(path.join(ROOT, 'app/(learner)/learn/page.tsx'), 'utf8');
  const scenario = readFileSync(path.join(ROOT, 'app/(learner)/learn/scenarios/[id]/page.tsx'), 'utf8');

  it('both keep the learner guard and render on demand', () => {
    for (const source of [list, scenario]) {
      expect(source).toContain("await requirePageSession('learner')");
      expect(source).toContain("export const dynamic = 'force-dynamic'");
      // The guard runs before any read.
      expect(source.indexOf('requirePageSession(')).toBeLessThan(source.search(/listScenarios\(|readScenarioChart\(/));
    }
  });

  it('read only through lib/scenarios.ts, with the session', () => {
    expect(list).toContain('listScenarios(db(), session)');
    expect(scenario).toContain('readScenarioChart(db(), session, id)');
    for (const source of [list, scenario]) {
      expect(source).not.toMatch(/sql`|from '@\/lib\/warning|scenario_secrets|scoring_key/);
    }
  });

  it('the scenario page answers 404 for not_found and hands the hand-off to the A5 panel', () => {
    expect(scenario).toContain("if (read.status === 'not_found') notFound();");
    expect(scenario).toContain('readOpenAttempt(db(), session, chart.id)');
    expect(scenario).toContain('<HandoffPanel scenarioId={chart.id} profileId={session.profileId} openAttemptId={openAttemptId} />');
    // The page itself still holds no form control: they live in the panel.
    expect(scenario).not.toMatch(/<form|<textarea|<input|<button/);
  });

  it('the list page no longer says the list is not built', () => {
    expect(list).not.toMatch(/not built yet/);
  });
});
