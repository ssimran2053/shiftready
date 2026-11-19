// Ticket E6 (REQ-FUNC-093 to 099, 128, 132). Types, wording and small pure helpers shared by lib/huddle.ts
// and the browser component. No Node, database or SDK import here.
import { C } from '@/lib/config/constants';

export const HUDDLE_MAX_WORDS = C.HUDDLE_MAX_WORDS;

/** REQ-FUNC-132. */
export const HUDDLE_CONTENT_LABEL = 'Mock content. Not clinically reviewed. Not clinical guidance.';
export const HUDDLE_NEEDS_REREVIEW = 'Policy updated: needs re-review';
export const HUDDLE_CONFIRM_TEXT = 'I have read the supporting excerpts and confirm they support this script and both questions.';
export const HUDDLE_APPROVE_PRIVATE = 'Approve private huddle';
export const HUDDLE_APPROVE_UNIT = 'Approve & publish to unit';
export const HUDDLE_APPROVED_PRIVATE = 'Approved · private to you.';
export const HUDDLE_APPROVED_UNIT = 'Approved · published to the unit.';
export const HUDDLE_NO_POLICY = 'No approved policy supports a huddle on this cue, so no draft was written.';
export const HUDDLE_CITATION_INACTIVE = 'The draft cited a policy section that is not approved for this cue, so it was not kept.';

export const HUDDLE_PAUSED = 'Huddle drafting is paused for this demo. Try again later.';
export const HUDDLE_CONFIRM_REQUIRED = 'Confirm that the excerpts support the script and both questions before approving.';
export const HUDDLE_STALE_REVISION = 'This huddle was changed in another tab or window. Reload to see the current version.';
export const HUDDLE_EVIDENCE_CHANGED = 'The warning evidence changed since this huddle was drafted. Open the evidence again.';
export const HUDDLE_NOT_ALERT = 'A huddle can be drafted only from an Alert.';
export const HUDDLE_POLICY_CHANGED = 'A cited policy changed. Use "Revise huddle" to attach the current excerpts.';
export const HUDDLE_BUSY = 'A draft is already being written. Wait a moment, then reload.';

export const QUESTION_STEPS = ['recognize_analyze', 'act'] as const;
export type QuestionStep = (typeof QUESTION_STEPS)[number];
export const QUESTION_STEP_LABEL: Readonly<Record<QuestionStep, string>> = Object.freeze({
  recognize_analyze: 'Recognize and analyze cues',
  act: 'Choose and take action',
});
export const QUESTION_OPTIONS = 4;

export type HuddleQuestion = { step: QuestionStep; stem: string; options: string[]; answerIndex: number };
/** What a learner's page receives for a question: no answer index. */
export type LearnerQuestion = { step: QuestionStep; stem: string; options: string[] };

/** One supporting excerpt, stored with the huddle exactly as it was sent to the generator. */
export type HuddleCitation = {
  cueCode: string;
  policyId: string;
  title: string;
  version: string;
  /** YYYY-MM-DD, as in the policy file. */
  effectiveDate: string;
  section: string;
  sectionTitle: string;
  excerpt: string;
  /** SHA-256 of `excerpt`. */
  excerptHash: string;
};
/** Citation metadata without the excerpt record, for the learner's page. */
export type LearnerCitation = { policyId: string; title: string; version: string; effectiveDate: string };

export type HuddleAudience = 'private' | 'unit';
export type HuddleRefusal = 'no_approved_policy' | 'citation_inactive';

export type ContentProblem =
  | 'empty_script'
  | 'too_long'
  | 'no_citation'
  | 'citation_not_named'
  | 'questions_invalid';

export const CONTENT_PROBLEM_TEXT: Readonly<Record<ContentProblem, string>> = Object.freeze({
  empty_script: 'The script is empty.',
  too_long: `The script is over ${C.HUDDLE_MAX_WORDS} words.`,
  no_citation: 'No approved policy excerpt supports this huddle.',
  citation_not_named: 'The script must name each cited policy with its title, version and effective date.',
  questions_invalid: 'Each question needs a stem, four different non-empty options and one correct option.',
});

/** The educator's own view of one huddle. */
export type EducatorHuddle = {
  huddleId: string;
  warningId: string;
  state: 'generating' | 'ready';
  status: 'draft' | 'approved_published';
  audience: HuddleAudience;
  revision: number;
  script: string;
  questions: HuddleQuestion[];
  citations: HuddleCitation[];
  edited: boolean;
  needsReReview: boolean;
  /** What approval would refuse about the current text. Empty when it would pass the code checks. */
  problems: ContentProblem[];
  approvedAt: string | null;
  /** True when the viewer created it and may edit, approve or revise it. */
  mine: boolean;
};

/** An approved unit huddle as a learner sees it. */
export type LearnerHuddle = {
  huddleId: string;
  approvedAt: string;
  script: string;
  questions: LearnerQuestion[];
  citations: LearnerCitation[];
};

/** The part of a huddle a learner's page shows: the script, the questions and the cited policies. */
export type LearnerHuddleContent = Pick<LearnerHuddle, 'script' | 'questions' | 'citations'>;

/**
 * The one mapping from a stored huddle to what a learner is shown: no answer index, no cue label, no
 * excerpt record, each cited policy version once. Used for `/learn` and for the educator's private preview.
 */
export function learnerHuddleContent(h: { script: string; questions: readonly HuddleQuestion[]; citations: readonly HuddleCitation[] }): LearnerHuddleContent {
  const policies = h.citations.filter((c, i, all) => all.findIndex((o) => o.policyId === c.policyId && o.version === c.version) === i);
  return {
    script: h.script,
    questions: h.questions.map((q) => ({ step: q.step, stem: q.stem, options: [...q.options] })),
    citations: policies.map((c) => ({ policyId: c.policyId, title: c.title, version: c.version, effectiveDate: c.effectiveDate })),
  };
}

/** D11 preview (Sim, Nov 19, 2026): shown only to the educator who owns a private huddle. */
export const HUDDLE_PREVIEW_SHOW = 'Preview learner view';
export const HUDDLE_PREVIEW_HIDE = 'Hide learner view';
export const HUDDLE_PREVIEW_LABEL = 'Private preview · Only you can see this huddle.';

export function countWords(s: string): number {
  const t = s.trim();
  return t === '' ? 0 : t.split(/\s+/u).length;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** `2026-01-10` → `January 10, 2026`. The calendar date as written in the policy file; no timezone applies. */
export function formatEffectiveDate(isoDay: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay);
  if (!m) return isoDay;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${Number(m[3])}, ${m[1]}` : isoDay;
}

export function citationLine(c: Pick<HuddleCitation, 'title' | 'version' | 'effectiveDate'>): string {
  return `${c.title}, version ${c.version}, effective ${formatEffectiveDate(c.effectiveDate)}`;
}
