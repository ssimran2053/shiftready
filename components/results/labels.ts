// Ticket B5 (REQ-FUNC-034, 035, 036, 067; REQ-FUNC-028, 029 wording). Results-page text. Every line here is
// chosen by code, never by a model. Counts only: no grade and no single number for the whole hand-off.
// "Under educator review" is REQ-FUNC-067's text; ANALYSIS_OMITTED is REQ-FUNC-029's. The headline and the
// blocked sentence are Sim's (Nov 18). The rest has no spec text: drafts for Sim to confirm.
import type { ResultCounts, ResultVerdict, SbarSection } from '@/lib/results';

export const RESULTS_EYEBROW = 'Hand-off results';
export const resultsHref = (attemptId: string): string => `/learn/attempts/${attemptId}/results`;
export const SEE_ITEM_FEEDBACK = 'See item feedback';

/** REQ-FUNC-034: plain counts. */
export const headline = (c: Pick<ResultCounts, 'covered' | 'total' | 'criticalGaps'>): string =>
  `${c.covered} of ${c.total} key items covered | ${c.criticalGaps} critical ${c.criticalGaps === 1 ? 'item' : 'items'} missed`;

export const COUNT_COVERED = 'Covered';
export const COUNT_PARTIAL = 'Partly covered';
export const COUNT_MISSED = 'Missed';
export const COUNT_BLOCKED = 'Not counted';
export const UNDER_REVIEW = 'Under educator review';

export const SOURCE_NOTE =
  'This feedback comes from an AI model. Quotes are your own words, checked against your hand-off by code. Comments are model text and are not clinically reviewed.';

export const VERDICT_LABEL: Record<ResultVerdict, string> = {
  covered: COUNT_COVERED,
  partial: COUNT_PARTIAL,
  missed: COUNT_MISSED,
  blocked_by_unrecognized_cue: COUNT_BLOCKED,
};

export const SBAR_LABEL: Record<SbarSection, string> = {
  S: 'Situation',
  B: 'Background',
  A: 'Assessment',
  R: 'Recommendation',
  READBACK: 'Read-back',
};

export const CRITICAL = 'Critical item';
export const CARDS_HEADING = 'First to look at';
export const CARD_CRITICAL_MISSED = 'Critical item missed';
export const ANALYSIS_OMITTED = 'Cue Recognized, Analysis Omitted (NCJMM Step 2)';
export const CARD_ACUITY = 'Order of urgency';
export const ACUITY_NOTE = 'A routine item came before an urgent one in your hand-off.';
export const dependentsNote = (n: number): string =>
  n === 1 ? '1 item that depends on it is not counted.' : `${n} items that depend on it are not counted.`;

export const ITEMS_HEADING = 'All key items';
export const YOU_SAID = 'You said';
export const MODEL_COMMENT = 'Model comment';

/** REQ-FUNC-028. The parent is named only when it is itself shown on the page. */
export const blockedSentence = (parentLabel: string | null): string =>
  parentLabel === null
    ? 'This item depends on another item that your hand-off missed. No result is given for it: it adds no credit and is not counted as a separate gap.'
    : `This item depends on "${parentLabel}", which your hand-off missed. No result is given for it: it adds no credit and is not counted as a separate gap.`;

export const underReviewNote = (n: number): string =>
  `${n} ${n === 1 ? 'item is' : 'items are'} under educator review and ${n === 1 ? 'is' : 'are'} not shown. Educator review is not part of this build yet, so ${n === 1 ? 'it stays' : 'they stay'} held.`;

export const CEX_HEADING = 'Hand-off comments';
export const CEX_NOTE = 'Model text, not clinically reviewed.';
export const CEX_DOMAIN: Record<string, string> = {
  setting: 'Setting',
  organization: 'Organization',
  communication: 'Communication',
  content: 'Content',
  clinical_judgment: 'Clinical judgment',
  professionalism: 'Professionalism',
};
export const cexDomainLabel = (domain: string): string => CEX_DOMAIN[domain] ?? 'Comment';

export const CHART_HEADING = 'Patient chart';
export const CHART_HINT = 'Select an item or a chart line to highlight the other.';
export const lineButtonLabel = (lineNo: number): string => `Chart line #${lineNo}`;
export const lineItemsNote = (n: number): string => (n === 1 ? '1 key item' : `${n} key items`);

export const SUBMITTED_TEXT_HEADING = 'Your submitted hand-off (locked)';
export const START_NEW_ATTEMPT = 'Start a new attempt';

export const RECENT_HEADING = 'Your submitted hand-offs';
export const RECENT_NOT_SCORED = 'No item feedback yet';
