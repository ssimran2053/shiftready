// No ticket (UI only, ported from the Nov 13 frontend preview). Renders IncidentChart to static HTML. No database.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IncidentChart } from '@/components/educator/IncidentChart';
import type { SignalBEvidence } from '@/lib/warning/load';

const evidence: SignalBEvidence = {
  state: 'fires',
  weekStart: '2026-11-16T08:00:00.000Z',
  count: 4,
  baselineWeeklyCounts: [1, 0, 1, 2, 1, 1, 0, 1],
  baselineMean: 0.875,
  baselineSd: 0.599,
  threshold: 2.875,
};
const render = (e: SignalBEvidence = evidence) =>
  renderToStaticMarkup(createElement(IncidentChart, { evidence: e, timezone: 'America/Los_Angeles' }));
const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('IncidentChart', () => {
  it('draws one bar per baseline week plus the current week, scaled to the largest count', () => {
    const html = render();
    expect(count(html, 'class="incident-chart__col')).toBe(9);
    expect(count(html, 'incident-chart__col--current')).toBe(1);
    // The largest count (4, the current week) is full height; a count of 1 is a quarter; 0 has no height.
    expect(count(html, 'style="height:100%"')).toBe(1);
    expect(count(html, 'style="height:25%"')).toBe(5);
    expect(count(html, 'style="height:0%"')).toBe(2);
  });

  it('labels every baseline week using local calendar dates across DST', () => {
    const html = render();
    expect(html).toContain('Mon, Sep 21, 2026');
    expect(html).toContain('Mon, Nov 9, 2026');
    expect(html).toContain('Mon, Nov 16, 2026 (so far)');
    expect(html).not.toContain('Sun, Nov');
  });

  it('distinguishes zero reports from unavailable feed data', () => {
    expect(render()).toContain('0 means no reports counted');
    const missing = render({ ...evidence, state: 'unavailable' });
    expect(missing).toContain('Zero activity cannot be assumed');
    expect(missing).not.toContain('incident-chart__col');
    expect(missing).not.toContain('<table');
  });

  it('does not fabricate historical chart bars when baseline coverage is incomplete', () => {
    const html = render({ ...evidence, state: 'insufficient_baseline', baselineMean: null, threshold: null, baselineWeeklyCounts: [] });
    expect(html).toContain('Not enough historical coverage');
    expect(html).not.toContain('incident-chart__col');
    expect(html).not.toContain('<table');
  });
});
