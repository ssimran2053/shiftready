// Tickets A5 and B4. Hand-off panel wording. "Submitted. Scoring is not available yet." is Sim's (Nov 15),
// now the `unavailable` notice. RATE_LIMITED is 05b §3 (as in lib/api.ts). The rest has no spec text:
// drafts for Sim to confirm (CHANGELOG, A5 and B4 entries). Counts only: never pass, fail or one score.
// Every notice is chosen by code from the reply's scoringNotice, never from model text.
export const START_HANDOFF = 'Start hand-off';
export const HANDOFF_INTRO = 'When you have read the chart, start your hand-off and type it as you would give it.';
export const HANDOFF_LABEL = 'Your hand-off';
export const HANDOFF_EDIT_HINT = 'You can edit your text until you submit. After that it is locked.';
export const SUBMIT_HANDOFF = 'Submit hand-off';
export const SUBMITTING = 'Submitting…';
export const TRY_AGAIN = 'Try again';
export const SUBMITTED = 'Submitted. Scoring is not available yet.';
export const SUBMITTED_TEXT_LABEL = 'Your submitted hand-off (locked)';
export const START_NEW_ATTEMPT = 'Start a new attempt';
export const SUBMIT_UNCONFIRMED = 'We could not confirm your submission. Your text is kept. Try again.';
export const ATTEMPT_CONFLICT = 'This attempt was already submitted with different text.';
export const ATTEMPT_GONE = 'This attempt is no longer open. Your text was not submitted.';
export const RECOVERY_HEADING = 'Unsent text';
export const RECOVERY_NOTE = 'This text was not submitted. You can copy it into a new attempt or discard it.';
export const COPY_TO_NEW_ATTEMPT = 'Copy my text into a new attempt';
export const COPY_TO_BOX = 'Copy my text into the hand-off box';
export const DISCARD_RECOVERY = 'Discard this text';
export const BOX_NOT_EMPTY = 'The hand-off box already has text. Clear it first, or discard the unsent text.';
export const STORAGE_UNAVAILABLE = 'Your draft cannot be saved in this browser. Reloading the page will lose it.';
export const GENERIC_ERROR = 'Something went wrong. Try again later.';

// ---- B4: scoring replies (drafts) ----
export const SAVED = 'Your hand-off is saved.';
export const SCORING_RUNNING = 'Scoring… Check again in a moment.';
export const CHECK_AGAIN = 'Check again';
export const CHECKING = 'Checking…';
export const TRY_SCORING_AGAIN = 'Try scoring again';
export const NOTICE_PAUSED = 'Your hand-off is saved. Scoring is paused for this demo. Try again later.';
export const NOTICE_RATE_LIMITED = "Your hand-off is saved. You've reached the practice limit for this hour. Try again later.";
export const NOTICE_UNAVAILABLE = SUBMITTED;
export const NOTICE_TOO_LONG = 'Your hand-off is saved, but it is too long to be scored. Start a new attempt with a shorter hand-off.';
export const NOTICE_NOT_SCORED = 'Your hand-off is saved, but it could not be scored this time.';
export const SCORE_UNCONFIRMED = 'We could not reach the server. Your hand-off is still saved. Try again.';
export const SCORE_REFUSED = 'This hand-off cannot be scored from here any more. It is still saved.';
/** Sim's wording (Nov 18) for the end of the "Check again" window. */
export const SCORE_GAVE_UP = 'Your hand-off is saved. This page has stopped checking for a score.';
export const COUNTS_HEADING = 'Key items in your hand-off';
export const COUNT_COVERED = 'Covered';
export const COUNT_PARTIAL = 'Partly covered';
export const COUNT_MISSED = 'Missed';
export const COUNT_BLOCKED = 'Not counted: depends on a missed cue';
export const COUNT_UNDER_REVIEW = 'Held for educator review';
export const COUNT_TOTAL = 'Key items';
export const COUNT_CRITICAL_GAPS = 'Critical items missed';
export const ACUITY_NOTE = 'A routine item came before an urgent one in your hand-off.';
export const FAKE_SCORING = 'Fake scoring (local test, no model call)';

// ---- SBAR sections style (A5 follow-up; Sim, Nov 18). Drafts for Sim to confirm; the four headings are in sbar.ts. ----
export const STYLE_LEGEND = 'Hand-off style';
export const STYLE_FREE = 'Free text';
export const STYLE_SBAR = 'SBAR sections';
export const STYLE_SBAR_HINT = 'Guided practice: the four headings are added to your hand-off in this order. An empty section is left out.';
