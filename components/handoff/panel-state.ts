// Ticket A5 (REQ-FUNC-018, 019, 021, 037). The hand-off panel's state, as a pure reducer.
//
// phase        what the learner sees
// idle         no open attempt: Start
// starting     Start request in flight
// editing      text box, editable
// submitting   submit in flight, text read-only
// unconfirmed  the reply was lost or the server failed: the submit may or may not have been saved.
//              The text stays read-only so a retry sends exactly the same text, which the server
//              answers with the first submission when it was saved.
// submitted    locked text and the scoring reply (B4): counts, or a notice with the retry the stored
//              scoringStatus allows. `checking` is true while a check or rescore is in flight.
// locked       the server said this attempt cannot take this text (already submitted with other
//              text, or no longer open). The editor is gone for good; the text becomes recovery text.
//
// `recovery` is unsent text that belongs to no open attempt. It is never put into a submitted
// attempt's editor: it moves only into a new attempt, or into an open attempt's empty box.

import {
  ATTEMPT_CONFLICT,
  ATTEMPT_GONE,
  BOX_NOT_EMPTY,
  CHECK_AGAIN,
  GENERIC_ERROR,
  NOTICE_NOT_SCORED,
  NOTICE_PAUSED,
  NOTICE_RATE_LIMITED,
  NOTICE_TOO_LONG,
  NOTICE_UNAVAILABLE,
  SAVED,
  SCORE_GAVE_UP,
  SCORE_REFUSED,
  SCORE_UNCONFIRMED,
  SCORING_RUNNING,
  SUBMIT_UNCONFIRMED,
  TRY_SCORING_AGAIN,
} from './labels';

// ---- B4: the scoring reply as the panel reads it ----
export type ScoringStatus = 'not_started' | 'pending' | 'running' | 'succeeded' | 'failed';
export type ScoringNotice = 'paused' | 'rate_limited' | 'unavailable' | 'too_long_to_score' | 'failed';
export type ScoringCounts = { covered: number; partial: number; missed: number; blocked: number; total: number; criticalGaps: number };
export type ScoringView = {
  scoringStatus: ScoringStatus;
  notice: ScoringNotice | null;
  counts: ScoringCounts | null;
  underReviewCount: number;
  acuityInversionFlagged: boolean;
  fake: boolean;
  /** Set when the server refused a retry (404 or 409): no further retry of the same text is offered. */
  closed?: boolean;
};

const STATUSES: readonly string[] = ['not_started', 'pending', 'running', 'succeeded', 'failed'];
const NOTICES: readonly string[] = ['paused', 'rate_limited', 'unavailable', 'too_long_to_score', 'failed'];
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** Reads a submit or rescore reply. Anything unexpected is null (treated as an unconfirmed outcome). */
export function readScoringReply(data: unknown): ScoringView | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (typeof d.scoringStatus !== 'string' || !STATUSES.includes(d.scoringStatus)) return null;
  const notice = typeof d.scoringNotice === 'string' && NOTICES.includes(d.scoringNotice) ? (d.scoringNotice as ScoringNotice) : null;
  let counts: ScoringCounts | null = null;
  if (d.scoringStatus === 'succeeded' && typeof d.coverage === 'object' && d.coverage !== null) {
    const c = d.coverage as Record<string, unknown>;
    if ([c.covered, c.partial, c.missed, c.blocked, c.total, c.criticalGaps].every(count)) {
      counts = { covered: c.covered as number, partial: c.partial as number, missed: c.missed as number, blocked: c.blocked as number, total: c.total as number, criticalGaps: c.criticalGaps as number };
    }
  }
  return {
    scoringStatus: d.scoringStatus as ScoringStatus,
    notice,
    counts,
    underReviewCount: count(d.underReviewCount) ? d.underReviewCount : 0,
    acuityInversionFlagged: d.acuityInversionFlagged === true,
    fake: d.fake === true,
    // C27 fix (Sim, Nov 17): on the normal path a `not_started` reply always carries a notice (paused,
    // rate_limited, unavailable). Without one it is the exact-text confirmation (C27) or a confirmation after
    // scoring refused: retrying the same text cannot start scoring, so no retry is offered.
    ...(d.scoringStatus === 'not_started' && notice === null ? { closed: true } : {}),
  };
}

/**
 * C27 fix (Sim, Nov 17). How long "Check again" is offered after the panel first saw `running`: the lease
 * (SCORING_LEASE_MS, 120 s) plus the route's maxDuration (90 s), both in lib/scoring.ts (a test pins the sum;
 * lib/scoring.ts is server-only, so it is not imported here). By then a normal run has finished, or its
 * lease has expired and the same-text submit itself reclaims and returns the outcome. A `running` reply
 * after that means the run cannot be restarted from this page (C27: the scenario or unit is no longer
 * available), so the panel stops offering the check. The text is still saved.
 */
export const RUNNING_GIVE_UP_MS = 210_000;

export type RetryRoute = 'rescore' | 'submit' | null;

/**
 * Which request a retry sends, from the stored scoringStatus (not from the notice; fourth review):
 * failed → /rescore; not_started → the same-text submit; running → "Check again", a same-text submit.
 * A same-text submit never starts a new run from `failed`; /rescore would. Neither claims a fresh lease: both
 * answer `running` while the lease is fresh and both reclaim a stale one. The one notice rule:
 * too_long_to_score offers no retry of the same text.
 */
export function retryRoute(v: Pick<ScoringView, 'scoringStatus' | 'notice' | 'closed'>): RetryRoute {
  if (v.notice === 'too_long_to_score' || v.closed) return null;
  switch (v.scoringStatus) {
    case 'failed':
      return 'rescore';
    case 'not_started':
    case 'running':
      return 'submit';
    default:
      return null;
  }
}

export type Phase = 'idle' | 'starting' | 'editing' | 'submitting' | 'unconfirmed' | 'submitted' | 'locked';

export type PanelState = {
  phase: Phase;
  /** The phase to return to when a Start request fails. */
  before: Phase;
  attemptId: string | null;
  text: string;
  error: string | null;
  recovery: string | null;
  /** B4: the last scoring reply for the submitted attempt. */
  view: ScoringView | null;
  checking: boolean;
  /** Client time (ms) when this panel first saw `running` for the attempt; null otherwise. */
  runningSince: number | null;
};

export type PanelAction =
  | { type: 'stored'; draft: string | null; recovery: string | null }
  | { type: 'edit'; text: string }
  | { type: 'invalid'; message: string }
  | { type: 'start' }
  | { type: 'started'; attemptId: string; carry: boolean }
  | { type: 'start_failed'; message: string }
  | { type: 'submit' }
  /** A 2xx is a confirmed submission even when its scoring reply cannot be read (view null). */
  /** `at`: the client time of the reply, used only to bound "Check again" (RUNNING_GIVE_UP_MS). */
  | { type: 'submit_ok'; view?: ScoringView | null; at?: number }
  | { type: 'check' }
  | { type: 'check_reply'; view: ScoringView; at?: number }
  | { type: 'check_unknown' }
  | { type: 'check_refused' }
  | { type: 'submit_rejected'; message: string }
  | { type: 'submit_unknown' }
  | { type: 'submit_locked'; message: string }
  | { type: 'copy_recovery' }
  | { type: 'discard_recovery' };

/** Unsent text is never replaced: text from a second refused attempt is added below what is already kept. */
export const mergeRecovery = (existing: string | null, text: string): string =>
  existing === null || existing === '' ? text : text === '' || text === existing ? existing : `${existing}\n\n${text}`;

export const initialPanelState = (openAttemptId: string | null): PanelState => ({
  phase: openAttemptId ? 'editing' : 'idle',
  before: openAttemptId ? 'editing' : 'idle',
  attemptId: openAttemptId,
  text: '',
  error: null,
  recovery: null,
  view: null,
  checking: false,
  runningSince: null,
});

/** When `running` was first seen, carried over while the status stays `running`. */
const runningSinceAfter = (prev: number | null, view: ScoringView | null, at: number | undefined): number | null =>
  view !== null && view.scoringStatus === 'running' ? (prev ?? at ?? null) : null;

export function panelReducer(s: PanelState, a: PanelAction): PanelState {
  switch (a.type) {
    case 'stored':
      // A stored draft never replaces text already in the box.
      return {
        ...s,
        text: s.phase === 'editing' && s.text === '' && a.draft !== null ? a.draft : s.text,
        recovery: s.recovery ?? a.recovery,
      };
    case 'edit':
      return s.phase === 'editing' ? { ...s, text: a.text, error: null } : s;
    case 'invalid':
      return s.phase === 'editing' ? { ...s, error: a.message } : s;
    case 'start':
      if (s.phase === 'submitted' && s.checking) return s;
      return s.phase === 'idle' || s.phase === 'submitted' || s.phase === 'locked' ? { ...s, phase: 'starting', before: s.phase, error: null } : s;
    case 'started':
      if (s.phase !== 'starting') return s;
      return {
        ...s,
        phase: 'editing',
        before: 'editing',
        attemptId: a.attemptId,
        view: null,
        checking: false,
        runningSince: null,
        text: a.carry ? (s.recovery ?? '') : '',
        recovery: a.carry ? null : s.recovery,
        error: null,
      };
    case 'start_failed':
      return s.phase === 'starting' ? { ...s, phase: s.before, error: a.message } : s;
    case 'submit':
      return s.phase === 'editing' || s.phase === 'unconfirmed' ? { ...s, phase: 'submitting', error: null } : s;
    case 'submit_ok':
      return s.phase === 'submitting'
        ? { ...s, phase: 'submitted', view: a.view ?? null, checking: false, error: null, runningSince: runningSinceAfter(null, a.view ?? null, a.at) }
        : s;
    case 'check':
      return s.phase === 'submitted' && !s.checking && s.view !== null && retryRoute(s.view) !== null ? { ...s, checking: true, error: null } : s;
    case 'check_reply': {
      if (s.phase !== 'submitted' || !s.checking) return s;
      const since = runningSinceAfter(s.runningSince, a.view, a.at);
      if (since !== null && a.at !== undefined && a.at - since >= RUNNING_GIVE_UP_MS) {
        return { ...s, view: { ...a.view, closed: true }, checking: false, error: null, runningSince: since };
      }
      return { ...s, view: a.view, checking: false, error: null, runningSince: since };
    }
    case 'check_unknown':
      return s.phase === 'submitted' && s.checking ? { ...s, checking: false, error: SCORE_UNCONFIRMED } : s;
    case 'check_refused':
      return s.phase === 'submitted' && s.checking && s.view !== null
        ? { ...s, checking: false, view: { ...s.view, closed: true }, error: SCORE_REFUSED }
        : s;
    case 'submit_rejected':
      return s.phase === 'submitting' ? { ...s, phase: 'editing', error: a.message } : s;
    case 'submit_unknown':
      return s.phase === 'submitting' ? { ...s, phase: 'unconfirmed', error: SUBMIT_UNCONFIRMED } : s;
    case 'submit_locked':
      return s.phase === 'submitting' ? { ...s, phase: 'locked', recovery: mergeRecovery(s.recovery, s.text), text: '', error: a.message } : s;
    case 'copy_recovery':
      if (s.phase !== 'editing' || s.recovery === null) return s;
      if (s.text.trim() !== '') return { ...s, error: BOX_NOT_EMPTY };
      return { ...s, text: s.recovery, recovery: null, error: null };
    case 'discard_recovery':
      if (s.recovery === null) return s;
      return s.phase === 'locked'
        ? { ...s, phase: 'idle', before: 'idle', attemptId: null, text: '', recovery: null, error: null }
        : { ...s, recovery: null, error: null };
  }
}

export type HttpOutcome = { kind: 'ok'; data: unknown } | { kind: 'http'; status: number; message: string | null } | { kind: 'network' };

/**
 * What a submit reply means. Only a 2xx is a confirmed submission. A lost reply or a server error
 * is unknown, because the server may have saved the text before failing. 409 and 404 are confirmed
 * refusals that end this attempt's editor. Any other status is a refusal the learner can correct.
 */
export function submitAction(o: HttpOutcome, at?: number): PanelAction {
  if (o.kind === 'ok') return at === undefined ? { type: 'submit_ok', view: readScoringReply(o.data) } : { type: 'submit_ok', view: readScoringReply(o.data), at };
  if (o.kind === 'network' || o.status >= 500) return { type: 'submit_unknown' };
  if (o.status === 409) return { type: 'submit_locked', message: ATTEMPT_CONFLICT };
  if (o.status === 404) return { type: 'submit_locked', message: ATTEMPT_GONE };
  return { type: 'submit_rejected', message: o.message ?? GENERIC_ERROR };
}

/**
 * B4: what a check or rescore reply means. The submission is already saved, so no outcome here says or
 * implies that it was not: an unexpected reply, a lost reply or a refusal keeps the last view.
 */
export function checkAction(o: HttpOutcome, at?: number): PanelAction {
  if (o.kind === 'ok') {
    const view = readScoringReply(o.data);
    if (view) return at === undefined ? { type: 'check_reply', view } : { type: 'check_reply', view, at };
  }
  // Review finding (Nov 17): 404 and 409 are confirmed refusals (for example a scenario retired since the
  // submission, C27), not a lost reply: say so, and stop offering the retry.
  if (o.kind === 'http' && (o.status === 404 || o.status === 409)) return { type: 'check_refused' };
  return { type: 'check_unknown' };
}

/** The status line for a submitted attempt, chosen by code from the reply. Every case says the text is saved. */
export function scoringMessage(v: ScoringView | null): string {
  if (v === null || v.scoringStatus === 'succeeded') return SAVED;
  // A closed `running` view (the check bound passed) no longer invites a check (Sim's wording, Nov 18).
  if (v.scoringStatus === 'running') return v.closed ? SCORE_GAVE_UP : SCORING_RUNNING;
  switch (v.notice) {
    case 'paused':
      return NOTICE_PAUSED;
    case 'rate_limited':
      return NOTICE_RATE_LIMITED;
    case 'unavailable':
      return NOTICE_UNAVAILABLE;
    case 'too_long_to_score':
      return NOTICE_TOO_LONG;
    case 'failed':
      return NOTICE_NOT_SCORED;
    default:
      return v.scoringStatus === 'failed' ? NOTICE_NOT_SCORED : NOTICE_UNAVAILABLE;
  }
}

/** The retry button's text, or null when no retry of the same text is offered. */
export function retryLabel(v: ScoringView | null): string | null {
  if (v === null) return null;
  const route = retryRoute(v);
  if (route === null) return null;
  return v.scoringStatus === 'running' ? CHECK_AGAIN : TRY_SCORING_AGAIN;
}
