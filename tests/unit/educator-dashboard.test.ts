// Ticket E5 (F084-F090, F125). Renders the educator components to static HTML from fixtures built with the
// real display layer, and checks the two page files statically. No database, no browser.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AlertDrilldown } from '@/components/educator/AlertDrilldown';
import { EducatorDashboard, SuppressedUnit, WarningNotice } from '@/components/educator/EducatorDashboard';
import { HUDDLE_DRAFT_BUTTON, HUDDLE_INTRO } from '@/components/educator/HuddleEditor';
import { asOfLabel, REVIEW_EVIDENCE } from '@/components/educator/labels';
import { HUDDLE_CONTENT_LABEL, HUDDLE_NOT_ALERT } from '@/lib/huddle-shared';
import { GROUP_TOO_SMALL, NOT_FOR_EMPLOYMENT, toView } from '@/lib/warning/display';
import { WARNINGS_UNAVAILABLE, type WarningDetail } from '@/lib/warning/load';
import { CUE_FAMILIES, type CueFamily, type CueResult, type FamilyResult, type UnitWarningResult } from '@/lib/warning/types';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const AS_OF = '2026-11-20T02:00:00.000Z'; // Thu Nov 19, 2026, 6:00 PM PST
const TZ = 'America/Los_Angeles';
const UNIT = '4-West Med-Surg';
const NORTH = '3 North Telemetry';
const IDS: Record<CueFamily, string> = {
  deterioration_recognition: '11111111-1111-4111-8111-111111111111',
  handoff_completeness: '22222222-2222-4222-8222-222222222222',
  fall_safety: '33333333-3333-4333-8333-333333333333',
  medication_safety: '44444444-4444-4444-8444-444444444444',
};
const THRESHOLDS = {
  WEIGHT_CRITICAL: 2,
  CVI_THRESHOLD: 1.2,
  CVI_WINDOW_DAYS: 7,
  MIN_GROUP_SIZE: 10,
  INCIDENT_BASELINE_WEEKS: 8,
  INCIDENT_SD_MULTIPLIER: 2,
  INCIDENT_MIN_SD: 1,
  INCIDENT_MIN_COUNT: 2,
  ALERT_PAIRING_DAYS: 7,
  ALERT_COOLDOWN_DAYS: 7,
  FEED_STALE_DAYS: 14,
};

const cue = (over: Partial<CueResult> = {}): CueResult => ({
  cueItemId: 'cue-h4',
  active: 12,
  misses: 9,
  partials: 1,
  excludedPendingReview: 0,
  cvi: 1.5,
  fires: true,
  belowMinGroup: false,
  ...over,
});

function family(cueFamily: CueFamily, over: Partial<FamilyResult> = {}): FamilyResult {
  return {
    cueFamily,
    level: 'none',
    signalA: { state: 'quiet', cues: [] },
    signalB: {
      state: 'quiet',
      weekStart: '2026-11-16T08:00:00.000Z',
      count: 0,
      baselineWeeklyCounts: [0, 1, 0, 0, 1, 0, 1, 0],
      baselineMean: 0.375,
      baselineSd: 0.484,
      threshold: 2.375,
    },
    aRecent: false,
    bRecent: false,
    banner: false,
    ...over,
  };
}

const ALERT = family('deterioration_recognition', {
  level: 'alert',
  banner: true,
  aRecent: true,
  bRecent: true,
  signalA: { state: 'fires', cues: [cue()] },
  signalB: {
    state: 'fires',
    weekStart: '2026-11-16T08:00:00.000Z',
    count: 4,
    baselineWeeklyCounts: [1, 0, 1, 2, 1, 1, 0, 1],
    baselineMean: 0.875,
    baselineSd: 0.5994789404140899,
    threshold: 2.875,
  },
});
const WATCH = family('fall_safety', { level: 'watch', bRecent: true, signalB: { ...family('fall_safety').signalB, state: 'fires', count: 3 } });

function result(families: FamilyResult[]): UnitWarningResult {
  const all = CUE_FAMILIES.map((cf) => families.find((f) => f.cueFamily === cf) ?? family(cf));
  return { unitId: 'unit-west', asOf: AS_OF, ruleVersion: 'uew-1.0', stale: false, missingFeeds: [], families: all };
}
const view = (families: FamilyResult[] = [ALERT, WATCH]) => toView(result(families), UNIT, { synthetic: true });

const dashboard = (v = view(), card: { unitName: string; note: string } | null = { unitName: NORTH, note: GROUP_TOO_SMALL }) =>
  renderToStaticMarkup(createElement(EducatorDashboard, { view: v, warningIds: IDS, timezone: TZ, isDemoDate: true, suppressedCard: card }));

function detail(f: FamilyResult, over: Partial<WarningDetail> = {}): WarningDetail {
  const v = view([ALERT, WATCH]);
  return {
    id: IDS[f.cueFamily],
    cueFamily: f.cueFamily,
    unitName: UNIT,
    asOf: AS_OF,
    isDemoDate: true,
    ruleVersion: 'uew-1.0',
    timezone: TZ,
    thresholds: THRESHOLDS,
    disclaimer: NOT_FOR_EMPLOYMENT,
    syntheticLabel: v.syntheticLabel,
    missingFeedsNotice: null,
    suppression: null,
    evidence: {
      family: v.families.find((x) => x.cueFamily === f.cueFamily)!,
      signalB: { ...f.signalB },
      bannerText: v.banners.find((b) => b.cueFamily === f.cueFamily)?.text ?? null,
    },
    ...over,
  };
}
const drilldown = (d: WarningDetail) => renderToStaticMarkup(createElement(AlertDrilldown, { detail: d }));
/** Visible text only: tags removed, entities for the few characters React escapes restored. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** The icon drawings hold path coordinates; they are decoration (aria-hidden) and carry no data. */
const noIcons = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, '');

describe('EducatorDashboard (F084, F086-F090, F125)', () => {
  it('shows the banner text from display.ts, the incident trend, the synthetic label and the F090 line', () => {
    const v = view();
    const html = dashboard(v);
    const t = text(html);
    expect(v.banners).toHaveLength(1);
    expect(t).toContain(v.banners[0]!.text);
    expect(v.banners[0]!.text).toBe(
      'Unit Alert (4-West Med-Surg, synthetic data): about 75% of new nurses missed a critical recognizing deterioration cue this week, and delayed-escalation and missed-lab reports are above baseline.',
    );
    expect(t).toContain('Incident reports this week: 4 (baseline weekly mean 0.875, threshold 2.875).');
    expect(t).toContain('Synthetic data. Not real patients, staff, or incidents.');
    expect(t).toContain('Not for employment, evaluation, or disciplinary use.');
    expect(t).toContain('4-West Med-Surg · Recognizing deterioration');
  });

  it('labels the fixed demo date in the unit time zone (F125)', () => {
    expect(asOfLabel(AS_OF, TZ, true)).toBe("Demo date: fixed at Thu, Nov 19, 2026, 6:00 PM PST. This view does not change with today's date.");
    expect(text(dashboard())).toContain(asOfLabel(AS_OF, TZ, true));
    expect(asOfLabel(AS_OF, TZ, false)).toBe('Evaluated at Thu, Nov 19, 2026, 6:00 PM PST.');
  });

  it('links the 06a §7.3 button to the drill-down of the alerting warning, and has no huddle controls itself', () => {
    const html = dashboard();
    expect(html).toMatch(new RegExp(`<a[^>]*href="/educator/alerts/${IDS.deterioration_recognition}"[^>]*>${REVIEW_EVIDENCE}</a>`));
    expect(REVIEW_EVIDENCE).toBe('Review evidence and draft huddle');
    expect(html).not.toMatch(/<textarea|<button|<form|Approve|>Edit</i);
  });

  it('lists the four families with their level in words, Alert first, with the role and action (F086)', () => {
    const t = text(dashboard());
    const order = ['Recognizing deterioration', 'Fall safety', 'Hand-off completeness', 'Medication safety'].map((l) => t.lastIndexOf(l));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(t).toContain('about 75% of 12 active learners missed a critical cue');
    expect(t).toContain('Unit nurse educator: Review the evidence, then run a pre-shift huddle on this cue.');
    expect(t).toContain('Unit nurse educator: Keep watching. No action needed unless a second signal appears.');
    expect((dashboard().match(/level-chip level-chip--/g) ?? []).length).toBe(4);
    expect(t).toMatch(/Alert .*Watch .*None .*None/);
  });

  it('shows at most two banners and names the rest (N018)', () => {
    const three = (['deterioration_recognition', 'handoff_completeness', 'fall_safety'] as const).map((cf) => ({ ...ALERT, cueFamily: cf }));
    const html = dashboard(view(three));
    expect((html.match(/warning-banner warning-banner--alert/g) ?? []).length).toBe(2);
    expect(text(html)).toContain('More Alerts are in the list below: Fall safety.');
  });

  it('with no Alert it says so and renders no "Review evidence" button', () => {
    const html = dashboard(view([WATCH]));
    expect(text(html)).toContain('No Alert');
    expect(html).not.toContain(REVIEW_EVIDENCE);
  });

  it('a cue under the minimum group shows the fixed note and no numbers for it (F087)', () => {
    const small = family('deterioration_recognition', { signalA: { state: 'quiet', cues: [cue({ active: 9, misses: 9, cvi: 2, fires: false, belowMinGroup: true })] } });
    const t = text(dashboard(view([small])));
    expect(t).toContain(`Practice results: ${GROUP_TOO_SMALL}`);
    expect(t).not.toMatch(/of 9 active learners|100%|over 95%/);
  });

  it('never shows a name, a ranking or a learner id (F089)', () => {
    const html = dashboard();
    expect(html).not.toMatch(/Synthetic Learner|Judge Learner|pseudonym|rank/i);
    expect(html).not.toContain('cue-h4');
  });

  it('the 3 North card holds the unit name and the fixed note, and nothing else about that unit', () => {
    const withCard = dashboard();
    const without = dashboard(view(), null);
    expect(withCard.startsWith(without.slice(0, -'</section>'.length))).toBe(true);
    const extra = withCard.slice(without.length - '</section>'.length, -'</section>'.length);
    expect(text(extra)).toBe(`Other demo unit ${NORTH} ${GROUP_TOO_SMALL}`);
    expect(text(noIcons(extra)).replace(NORTH, '')).not.toMatch(/\d/); // no count, level, percentage, date or id
    expect(noIcons(extra)).not.toMatch(/data-[a-z-]+="[^"]/); // no value hidden in an attribute
    expect(extra).not.toMatch(/href|Alert|Watch|None|learner/i);
    expect((withCard.match(new RegExp(NORTH, 'g')) ?? []).length).toBe(1);
  });
});

describe('AlertDrilldown (F085, F086)', () => {
  it('shows signals, unit, time window, baseline, threshold and assumptions from the stored figures', () => {
    const t = text(drilldown(detail(ALERT)));
    for (const s of [
      'Recognizing deterioration: Alert',
      '4-West Med-Surg',
      'Signal A: practice results',
      'Active learners 12',
      'Missed about 75%',
      'Weighted miss index (CVI) 1.5 (threshold: above 1.2)',
      'Window: the 7 days ending Thu, Nov 19, 2026, 6:00 PM PST',
      'Signal B: incident reports',
      'the unit week starting Mon, Nov 16, 2026',
      'This week 4',
      'Baseline weeks, oldest first 1, 0, 1, 2, 1, 1, 0, 1',
      'Baseline weekly mean 0.875',
      'Baseline SD 0.599',
      'Threshold above 2.875',
      'Rule version uew-1.0',
      'Not for employment, evaluation, or disciplinary use.',
      'Synthetic data. Not real patients, staff, or incidents.',
      "Demo date: fixed at Thu, Nov 19, 2026, 6:00 PM PST. This view does not change with today's date.",
    ]) {
      expect(t).toContain(s);
    }
  });

  it('names the responsible role and the action, then offers a huddle draft on an Alert (E6)', () => {
    const html = drilldown(detail(ALERT));
    const t = text(html);
    expect(t).toContain('Recommendation Review the evidence, then run a pre-shift huddle on this cue.');
    expect(t).toContain('Responsible role Unit nurse educator');
    expect(t).toContain(HUDDLE_INTRO);
    expect(t).toContain(HUDDLE_CONTENT_LABEL);
    expect(html).toMatch(new RegExp(`<button[^>]*>${HUDDLE_DRAFT_BUTTON}</button>`));
    // Nothing to edit or approve until a draft exists.
    expect(html).not.toMatch(/<textarea|<form|type="checkbox"|Approve private|Approve &amp; publish/);
  });

  it('shows the stored constants, not the current ones', () => {
    const t = text(drilldown(detail(ALERT, { thresholds: { ...THRESHOLDS, CVI_THRESHOLD: 1.1, FEED_STALE_DAYS: 21, INCIDENT_BASELINE_WEEKS: 6 } })));
    expect(t).toContain('threshold: above 1.1');
    expect(t).toContain('no data for 21 days');
    expect(t).toContain('compared with the 6 weeks before it');
  });

  it('a Watch family has its evidence and no Alert wording', () => {
    const t = text(drilldown(detail(WATCH)));
    expect(t).toContain('Fall safety: Watch');
    expect(t).toContain('No critical cue is scored for this family.');
    expect(t).toContain('Keep watching. No action needed unless a second signal appears.');
    expect(t).not.toContain('Unit Alert');
  });

  it('without a computed baseline it shows the state and no baseline figures', () => {
    const f = family('medication_safety', {
      signalB: { state: 'insufficient_baseline', weekStart: '2026-11-16T08:00:00.000Z', count: 1, baselineWeeklyCounts: [], baselineMean: null, baselineSd: null, threshold: null },
    });
    const d = detail(f);
    d.evidence = { family: toView(result([f]), UNIT, { synthetic: true }).families.find((x) => x.cueFamily === 'medication_safety')!, signalB: f.signalB, bannerText: null };
    const t = text(drilldown(d));
    expect(t).toContain('This week 1');
    expect(t).toContain('Baseline Not enough baseline weeks');
    expect(t).not.toMatch(/Baseline SD|Baseline weekly mean|Threshold above/);
  });

  it('a suppressed unit renders the fixed note and no evidence at all (F087)', () => {
    const html = drilldown(detail(ALERT, { suppression: 'group_below_minimum', evidence: null }));
    const t = text(html);
    expect(t).toContain(GROUP_TOO_SMALL);
    expect(t).not.toMatch(/Signal A|Signal B|Alert|Watch|This week|Baseline|Active learners|%|Recommendation|Huddle/);
    expect(text(drilldown(detail(ALERT, { suppression: 'no_applicable_key', evidence: null })))).toContain('Not shown: no approved scoring key applies to this unit.');
  });
});

describe('suppressed own unit (F087, F090, F125)', () => {
  const html = () =>
    renderToStaticMarkup(createElement(SuppressedUnit, { view: view(), timezone: TZ, isDemoDate: true, message: GROUP_TOO_SMALL }));

  it('still shows the F090 sentence, the synthetic label and the fixed-date label', () => {
    const t = text(html());
    expect(t).toContain('Not for employment, evaluation, or disciplinary use.');
    expect(t).toContain('Synthetic data. Not real patients, staff, or incidents.');
    expect(t).toContain(asOfLabel(AS_OF, TZ, true));
    expect(t).toContain(GROUP_TOO_SMALL);
  });

  it('shows no level, count, percentage, family or link', () => {
    const h = html();
    const rest = text(noIcons(h)).replace(asOfLabel(AS_OF, TZ, true), '').replace(UNIT, '');
    expect(rest).not.toMatch(/\d/);
    expect(h).not.toMatch(/<a |Alert|Watch|Recognizing deterioration|Fall safety|Incident reports|Practice results|%/);
  });
});

describe('review follow-ups (spec review, Nov 13)', () => {
  it('a hidden cue shows the fixed note and no pending-review count in the drill-down (F087)', () => {
    const small = family('deterioration_recognition', {
      level: 'watch',
      bRecent: true,
      signalA: { state: 'quiet', cues: [cue({ active: 9, misses: 9, excludedPendingReview: 3, cvi: 2, fires: false, belowMinGroup: true })] },
      signalB: ALERT.signalB,
    });
    const d = detail(small);
    d.evidence = { family: toView(result([small]), UNIT, { synthetic: true }).families.find((x) => x.cueFamily === small.cueFamily)!, signalB: small.signalB, bannerText: null };
    const t = text(drilldown(d));
    expect(t).toContain(`Critical cue 1 ${GROUP_TOO_SMALL}`);
    expect(t).not.toMatch(/Left out, waiting for review|Active learners|Missed|Weighted miss index \(CVI\) \d/);
    // A shown cue keeps the count (REQ-FUNC-078).
    expect(text(drilldown(detail(ALERT)))).toContain('Left out, waiting for review 0');
  });

  it('the recommendation carries no duration that no spec gives', () => {
    const all = dashboard() + drilldown(detail(ALERT));
    expect(all).not.toMatch(/2-minute|two-minute|\d+[- ](minute|second)/i);
    expect(text(all)).toContain('Review the evidence, then run a pre-shift huddle on this cue.');
  });

  it('the bands render on a page without "about" (F088)', () => {
    const low = family('deterioration_recognition', { signalA: { state: 'quiet', cues: [cue({ misses: 0, partials: 12, cvi: 0, fires: false })] } });
    expect(text(dashboard(view([low])))).toContain('Practice results: under 5% of 12 active learners');
    const d = detail(low);
    d.evidence = { family: toView(result([low]), UNIT, { synthetic: true }).families.find((x) => x.cueFamily === low.cueFamily)!, signalB: low.signalB, bannerText: null };
    const t = text(drilldown(d));
    expect(t).toContain('Missed under 5%');
    expect(t).toContain('Partly covered over 95%');
    expect(t).not.toMatch(/about (under|over)/);
  });

  it('the drill-down HTML holds no name, ranking or id of a learner or cue (F089)', () => {
    const html = drilldown(detail(ALERT));
    expect(html).not.toMatch(/Synthetic Learner|Judge Learner|pseudonym|rank/i);
    expect(html).not.toContain('cue-h4');
  });
});

describe('unavailable state', () => {
  it('shows the fixed message as a status, with no data and no controls', () => {
    const html = renderToStaticMarkup(createElement(WarningNotice, { title: 'Unit Early Warning', message: WARNINGS_UNAVAILABLE }));
    expect(html).toContain('role="status"');
    expect(text(html)).toBe('Unit Early Warning Early warning data is not available yet.');
    expect(noIcons(html)).not.toMatch(/<a |<button|\d/);
  });
});

describe('educator pages (static)', () => {
  const dash = readFileSync(path.join(ROOT, 'app/(educator)/educator/page.tsx'), 'utf8');
  const drill = readFileSync(path.join(ROOT, 'app/(educator)/educator/alerts/[id]/page.tsx'), 'utf8');

  it('both pages start with the educator page guard and are never cached', () => {
    for (const s of [dash, drill]) {
      expect(s).toContain("const session = await requirePageSession('educator');");
      expect(s.indexOf('requirePageSession(')).toBeLessThan(s.indexOf('db()'));
      expect(s).toContain("export const dynamic = 'force-dynamic';");
      expect(s).not.toMatch(/['"]use client['"]|['"]use server['"]/);
    }
  });

  it('the dashboard takes nothing from the request, and both pages only call the read-only readers', () => {
    expect(dash).not.toMatch(/searchParams|params|unitId|headers\(|cookies\(/);
    expect(dash).toContain('readUnitWarnings(sql, session)');
    expect(dash).toContain('readSuppressedDemoCard(sql, session)');
    expect(dash).toContain('WARNINGS_UNAVAILABLE');
    expect(drill).toContain('readWarningDetail(db(), session, id)');
    expect(drill).toContain("if (read.status === 'not_found') notFound();");
    expect(drill).toContain('WARNINGS_UNAVAILABLE');
    for (const s of [dash, drill]) expect(s).not.toMatch(/computeAndStoreUnitWarnings|evaluateUnitWarning|buildWarningInputs|insert |update |fetch\(/);
  });

  it('a withheld own unit renders the suppressed view, never the dashboard', () => {
    expect(dash).toContain('<SuppressedUnit');
    expect(dash.indexOf('warnings.suppression !== null')).toBeLessThan(dash.indexOf('<EducatorDashboard'));
    expect(dash.indexOf("warnings.status !== 'ok'")).toBeLessThan(dash.indexOf('warnings.suppression !== null'));
  });
});

describe('named cues on the evidence page (K12, F085)', () => {
  it('shows the scoring-key label, the dependency and the unreviewed note', () => {
    const d = detail(ALERT, { cueNames: { 'cue-h4': { label: 'Links low potassium to rhythm risk', dependsOn: 'Reports potassium 3.1' } } });
    const t = text(drilldown(d));
    expect(t).toContain('Links low potassium to rhythm risk Above threshold');
    expect(t).toContain('Depends on Reports potassium 3.1. For results included in this warning, a blocked cue counts as a miss.');
    expect(t).toContain('Cue names come from the scoring key. Not clinically reviewed.');
    expect(t).not.toContain('Critical cue 1');
  });
  it('a cue with no parent shows no dependency line', () => {
    const t = text(drilldown(detail(ALERT, { cueNames: { 'cue-h4': { label: 'Reports potassium 3.1', dependsOn: null } } })));
    expect(t).toContain('Reports potassium 3.1 Above threshold');
    expect(t).not.toContain('Depends on');
  });
  it('falls back to "Critical cue N" without names, or for a cue that has none', () => {
    expect(text(drilldown(detail(ALERT)))).toContain('Critical cue 1 Above threshold');
    expect(text(drilldown(detail(ALERT)))).not.toContain('Cue names come from the scoring key');
    expect(text(drilldown(detail(ALERT, { cueNames: {} })))).toContain('Critical cue 1 Above threshold');
  });
});
