// Ticket E6 (REQ-FUNC-097, 098, 128, 132). Renders the huddle editor to static HTML from fixtures and checks
// the page files statically. No database, no browser: clicks and saves are covered by tests/db/huddle.test.ts
// (the routes) and the local browser check.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  HUDDLE_DRAFT_BUTTON,
  HUDDLE_GUEST_NOTE,
  HUDDLE_NO_EXCERPTS,
  HUDDLE_OTHER_EDUCATOR,
  HUDDLE_REVISE,
  HUDDLE_SAVE,
  HuddleEditor,
  LearnerPreview,
  wordLine,
} from '@/components/educator/HuddleEditor';
import {
  HUDDLE_APPROVE_PRIVATE,
  HUDDLE_APPROVE_UNIT,
  HUDDLE_APPROVED_PRIVATE,
  HUDDLE_APPROVED_UNIT,
  HUDDLE_BUSY,
  HUDDLE_CONFIRM_TEXT,
  HUDDLE_CONTENT_LABEL,
  HUDDLE_NEEDS_REREVIEW,
  HUDDLE_PREVIEW_LABEL,
  HUDDLE_PREVIEW_SHOW,
  learnerHuddleContent,
  type EducatorHuddle,
} from '@/lib/huddle-shared';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const WARNING = '22222222-2222-4222-8222-222222222222';
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const huddle = (over: Partial<EducatorHuddle> = {}): EducatorHuddle => ({
  huddleId: '11111111-1111-4111-8111-111111111111',
  warningId: WARNING,
  state: 'ready',
  status: 'draft',
  audience: 'private',
  revision: 1,
  script: 'This is synthetic training data. Say each pending lab and who owns it.',
  questions: [
    { step: 'recognize_analyze', stem: 'What belongs in the hand-off?', options: ['Pending labs', 'Diet order', 'Visitor list', 'Room number'], answerIndex: 0 },
    { step: 'act', stem: 'What do you say next?', options: ['Who follows up', 'Nothing', 'The weather', 'The menu'], answerIndex: 0 },
  ],
  citations: [
    {
      cueCode: 'H4',
      policyId: 'POL-LAB-009',
      title: 'Critical Lab Reporting and Electrolyte Replacement',
      version: '1.4',
      effectiveDate: '2025-11-01',
      section: '3',
      sectionTitle: 'Pending Results',
      excerpt: 'Include pending labs in every hand-off, along with who will follow them up.',
      excerptHash: 'a'.repeat(64),
    },
  ],
  edited: false,
  needsReReview: false,
  problems: [],
  approvedAt: null,
  mine: true,
  ...over,
});
const render = (initial: EducatorHuddle | null, isGuest = true) => renderToStaticMarkup(createElement(HuddleEditor, { warningId: WARNING, initial, isGuest }));

describe('HuddleEditor', () => {
  it('with no huddle it offers one button, the content label and the guest note', () => {
    const html = render(null);
    const t = text(html);
    expect(html).toMatch(new RegExp(`<button[^>]*>${HUDDLE_DRAFT_BUTTON}</button>`));
    expect(t).toContain(HUDDLE_CONTENT_LABEL);
    expect(HUDDLE_CONTENT_LABEL).toBe('Mock content. Not clinically reviewed. Not clinical guidance.');
    expect(t).toContain(HUDDLE_GUEST_NOTE);
    expect(text(render(null, false))).not.toContain(HUDDLE_GUEST_NOTE);
    expect(html).not.toMatch(/<textarea|Approve/);
  });

  it('a draft being written shows the wait message and a disabled button', () => {
    const html = render(huddle({ state: 'generating', script: '', questions: [], citations: [] }));
    expect(text(html)).toContain(HUDDLE_BUSY);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>/);
  });

  it('a guest draft shows the script, word count, questions, the excerpt record and the private approve button, disabled until confirmed', () => {
    const h = huddle();
    const html = render(h);
    const t = text(html);
    expect(html).toContain('<textarea id="huddle-script"');
    expect(t).toContain(wordLine(13));
    expect(t).toContain('Question 1: Recognize and analyze cues');
    expect(t).toContain('Question 2: Choose and take action');
    expect((html.match(/type="radio"/g) ?? []).length).toBe(8);
    // Citation metadata and the exact excerpt come from the stored record.
    expect(t).toContain('Critical Lab Reporting and Electrolyte Replacement, version 1.4, effective November 1, 2025 · Section 3: Pending Results');
    expect(t).toContain(h.citations[0]!.excerpt);
    expect(t).toContain(HUDDLE_CONFIRM_TEXT);
    expect(html).toMatch(/<input id="huddle-confirm" type="checkbox"/);
    expect(html).toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>${HUDDLE_APPROVE_PRIVATE}</button>`));
    expect(HUDDLE_APPROVE_PRIVATE).toBe('Approve private huddle');
    expect(t).not.toContain(HUDDLE_APPROVE_UNIT);
    expect(html).toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>${HUDDLE_SAVE}</button>`));
    expect(t).toContain(HUDDLE_CONTENT_LABEL);
  });

  it('a non-guest educator gets the unit wording', () => {
    const t = text(render(huddle({ audience: 'unit' }), false));
    expect(t).toContain(HUDDLE_APPROVE_UNIT);
    expect(HUDDLE_APPROVE_UNIT).toBe('Approve & publish to unit');
    expect(t).not.toContain(HUDDLE_APPROVE_PRIVATE);
  });

  it('lists what approval would refuse, and says so when no excerpt supports the huddle', () => {
    const t = text(render(huddle({ citations: [], problems: ['no_citation'] })));
    expect(t).toContain(HUDDLE_NO_EXCERPTS);
    expect(t).toContain('No approved policy excerpt supports this huddle.');
  });

  it('an approved private huddle says so, is read-only and offers Revise', () => {
    const html = render(huddle({ status: 'approved_published', approvedAt: '2026-11-19T20:00:00.000Z' }));
    const t = text(html);
    expect(t).toContain(HUDDLE_APPROVED_PRIVATE);
    expect(HUDDLE_APPROVED_PRIVATE).toBe('Approved · private to you.');
    expect(t).not.toContain(HUDDLE_APPROVED_UNIT);
    expect(html).not.toMatch(/<textarea|type="checkbox"/);
    expect(html).toMatch(new RegExp(`<button[^>]*>${HUDDLE_REVISE}</button>`));
    expect(t).toContain('Pending labs (correct)');
  });

  it('flags a changed policy on a draft and on an approved huddle, with Revise', () => {
    for (const h of [huddle({ needsReReview: true }), huddle({ needsReReview: true, status: 'approved_published' })]) {
      const html = render(h);
      expect(text(html)).toContain(HUDDLE_NEEDS_REREVIEW);
      expect(html).toMatch(new RegExp(`<button[^>]*>${HUDDLE_REVISE}</button>`));
    }
    expect(HUDDLE_NEEDS_REREVIEW).toBe('Policy updated: needs re-review');
  });

  it("another educator's approved unit huddle is read-only: no button at all", () => {
    const html = render(huddle({ mine: false, audience: 'unit', status: 'approved_published' }), true);
    expect(text(html)).toContain(HUDDLE_OTHER_EDUCATOR);
    expect(text(html)).toContain(HUDDLE_APPROVED_UNIT);
    expect(html).not.toMatch(/<button|<textarea/);
  });
});

// D11 preview (Sim, Nov 18, 2026). The click is covered by the local browser check.
describe('private preview of the learner view', () => {
  const button = new RegExp(`<button[^>]*aria-controls="huddle-preview"[^>]*>${HUDDLE_PREVIEW_SHOW}</button>`);

  it('is offered to the owner of a private huddle, as a draft and once approved, and starts closed', () => {
    for (const h of [huddle(), huddle({ status: 'approved_published', approvedAt: '2026-11-19T20:00:00.000Z' })]) {
      const html = render(h);
      expect(html).toMatch(button);
      expect(html).toContain('aria-expanded="false"');
      expect(text(html)).not.toContain(HUDDLE_PREVIEW_LABEL);
    }
  });

  it('is not offered on a unit huddle, on another educator\u2019s huddle, or before a draft exists', () => {
    expect(render(huddle({ audience: 'unit' }), false)).not.toMatch(/huddle-preview/);
    expect(render(huddle({ mine: false, audience: 'unit', status: 'approved_published' }))).not.toMatch(/huddle-preview/);
    expect(render(null)).not.toMatch(/huddle-preview/);
    expect(render(huddle({ state: 'generating' }))).not.toMatch(/huddle-preview/);
  });

  it('shows the exact label, then what a learner would read: no answer, no excerpt, no cue label', () => {
    const h = huddle();
    const html = renderToStaticMarkup(createElement(LearnerPreview, { script: h.script, questions: h.questions, citations: h.citations }));
    const t = text(html);
    expect(HUDDLE_PREVIEW_LABEL).toBe('Private preview · Only you can see this huddle.');
    expect(t.startsWith(HUDDLE_PREVIEW_LABEL)).toBe(true);
    expect(t).toContain(HUDDLE_CONTENT_LABEL);
    expect(t).toContain(h.script);
    expect(t).toContain('What belongs in the hand-off?');
    expect(t).toContain('Who follows up');
    expect(t).toContain('Cites: Critical Lab Reporting and Electrolyte Replacement, version 1.4, effective November 1, 2025.');
    expect(t).not.toContain('(correct)');
    expect(t).not.toContain(h.citations[0]!.excerpt);
    expect(t).not.toContain('H4');
    expect(html).not.toMatch(/<button|<textarea|<input/);
  });

  it('uses the same mapping as the learner page: no answer index, one line per policy version', () => {
    const h = huddle();
    const twice = [...h.citations, { ...h.citations[0]!, cueCode: 'H2', section: '2' }];
    const c = learnerHuddleContent({ script: h.script, questions: h.questions, citations: twice });
    expect(c.citations).toEqual([{ policyId: 'POL-LAB-009', title: h.citations[0]!.title, version: '1.4', effectiveDate: '2025-11-01' }]);
    expect(c.questions.every((q) => !('answerIndex' in q))).toBe(true);
    expect(read('lib/huddle.ts')).toContain('...learnerHuddleContent(r.summary_json)');
  });

  it('makes no request and adds no route: it is drawn from the huddle already on the page', () => {
    const src = read('components/educator/HuddleEditor.tsx');
    expect(src.match(/fetch\(/g)).toHaveLength(1);
    expect(read('components/learner/UnitHuddles.tsx')).not.toMatch(/'use client'|fetch\(|from '@\/lib\/(huddle|db|auth|api)'/);
  });
});

describe('page wiring (static)', () => {
  it('the evidence page reads the huddle on the server through the audience-enforcing reader', () => {
    const page = read('app/(educator)/educator/alerts/[id]/page.tsx');
    expect(page).toContain("requirePageSession('educator')");
    expect(page).toContain('readHuddleForWarning(db(), session, id)');
    expect(page).toContain('isGuest={session.isGuest}');
  });

  it('the editor imports no server module and posts only to the huddle routes', () => {
    const src = read('components/educator/HuddleEditor.tsx');
    expect(src.startsWith("'use client';")).toBe(true);
    expect(src).not.toMatch(/from '@\/lib\/(huddle|db|auth|api|scoring)'/);
    expect(src).toContain("from '@/lib/huddle-shared'");
    expect(src.match(/\/api\/[a-z/-]+/g)).toEqual(['/api/educator/huddle-generate', '/api/educator/huddles/']);
  });

  it('the shared module imports nothing from Node, the database or the SDK', () => {
    const src = read('lib/huddle-shared.ts');
    expect(src.match(/^import .*$/gm)).toEqual(["import { C } from '@/lib/config/constants';"]);
  });
});

describe('learner and dashboard lists (F098)', () => {
  it('the learner list renders nothing when empty and no answer when present', async () => {
    const { UnitHuddles, UNIT_HUDDLES_HEADING } = await import('@/components/learner/UnitHuddles');
    expect(renderToStaticMarkup(createElement(UnitHuddles, { huddles: [] }))).toBe('');
    const h = huddle();
    const html = renderToStaticMarkup(
      createElement(UnitHuddles, {
        huddles: [
          {
            huddleId: h.huddleId,
            approvedAt: '2026-11-19T20:00:00.000Z',
            script: h.script,
            questions: h.questions.map((q) => ({ step: q.step, stem: q.stem, options: q.options })),
            citations: [{ policyId: 'POL-LAB-009', title: h.citations[0]!.title, version: '1.4', effectiveDate: '2025-11-01' }],
          },
        ],
      }),
    );
    const t = text(html);
    expect(t).toContain(UNIT_HUDDLES_HEADING);
    expect(t).toContain(HUDDLE_CONTENT_LABEL);
    expect(t).toContain(h.script);
    expect(t).toContain('Cites: Critical Lab Reporting and Electrolyte Replacement, version 1.4, effective November 1, 2025.');
    expect(t).not.toContain('(correct)');
    expect(t).not.toContain(h.citations[0]!.excerpt);
    expect(html).not.toMatch(/<button|<textarea|<input/);
  });

  it('the dashboard list gives each huddle its status in words and a link to the evidence page', async () => {
    const { HuddleList, huddleStatusLine, HUDDLE_DRAFT_STATUS } = await import('@/components/educator/HuddleList');
    expect(renderToStaticMarkup(createElement(HuddleList, { huddles: [] }))).toBe('');
    expect(huddleStatusLine(huddle())).toBe(HUDDLE_DRAFT_STATUS);
    expect(huddleStatusLine(huddle({ status: 'approved_published' }))).toBe(HUDDLE_APPROVED_PRIVATE);
    expect(huddleStatusLine(huddle({ status: 'approved_published', audience: 'unit' }))).toBe(HUDDLE_APPROVED_UNIT);
    expect(huddleStatusLine(huddle({ status: 'approved_published', needsReReview: true }))).toBe(HUDDLE_NEEDS_REREVIEW);
    const html = renderToStaticMarkup(createElement(HuddleList, { huddles: [huddle()] }));
    expect(html).toContain(`href="/educator/alerts/${WARNING}"`);
    expect(html).not.toMatch(/<button|<textarea/);
  });

  it('both pages read through the audience-enforcing readers on the server', () => {
    expect(read('app/(learner)/learn/page.tsx')).toContain('listLearnerHuddles(db(), session)');
    expect(read('app/(educator)/educator/page.tsx')).toContain('listEducatorHuddles(sql, session)');
    const learner = read('components/learner/UnitHuddles.tsx');
    expect(learner).not.toMatch(/answerIndex|excerpt|EducatorHuddle/);
  });
});
