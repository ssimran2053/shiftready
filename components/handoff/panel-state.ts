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
// submitted    locked text and the submitted message
// locked       the server said this attempt cannot take this text (already submitted with other
//              text, or no longer open). The editor is gone for good; the text becomes recovery text.
//
// `recovery` is unsent text that belongs to no open attempt. It is never put into a submitted
// attempt's editor: it moves only into a new attempt, or into an open attempt's empty box.

import { ATTEMPT_CONFLICT, ATTEMPT_GONE, BOX_NOT_EMPTY, GENERIC_ERROR, SUBMIT_UNCONFIRMED } from './labels';

export type Phase = 'idle' | 'starting' | 'editing' | 'submitting' | 'unconfirmed' | 'submitted' | 'locked';

export type PanelState = {
  phase: Phase;
  /** The phase to return to when a Start request fails. */
  before: Phase;
  attemptId: string | null;
  text: string;
  error: string | null;
  recovery: string | null;
};

export type PanelAction =
  | { type: 'stored'; draft: string | null; recovery: string | null }
  | { type: 'edit'; text: string }
  | { type: 'invalid'; message: string }
  | { type: 'start' }
  | { type: 'started'; attemptId: string; carry: boolean }
  | { type: 'start_failed'; message: string }
  | { type: 'submit' }
  | { type: 'submit_ok' }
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
});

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
      return s.phase === 'idle' || s.phase === 'submitted' || s.phase === 'locked' ? { ...s, phase: 'starting', before: s.phase, error: null } : s;
    case 'started':
      if (s.phase !== 'starting') return s;
      return {
        ...s,
        phase: 'editing',
        before: 'editing',
        attemptId: a.attemptId,
        text: a.carry ? (s.recovery ?? '') : '',
        recovery: a.carry ? null : s.recovery,
        error: null,
      };
    case 'start_failed':
      return s.phase === 'starting' ? { ...s, phase: s.before, error: a.message } : s;
    case 'submit':
      return s.phase === 'editing' || s.phase === 'unconfirmed' ? { ...s, phase: 'submitting', error: null } : s;
    case 'submit_ok':
      return s.phase === 'submitting' ? { ...s, phase: 'submitted', error: null } : s;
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
export function submitAction(o: HttpOutcome): PanelAction {
  if (o.kind === 'ok') return { type: 'submit_ok' };
  if (o.kind === 'network' || o.status >= 500) return { type: 'submit_unknown' };
  if (o.status === 409) return { type: 'submit_locked', message: ATTEMPT_CONFLICT };
  if (o.status === 404) return { type: 'submit_locked', message: ATTEMPT_GONE };
  return { type: 'submit_rejected', message: o.message ?? GENERIC_ERROR };
}
