'use client';
// Tickets A5 (REQ-FUNC-018, 019, 021, 037) and B4 (REQ-FUNC-025 to 027). Typed hand-off: start, edit,
// submit, lock, then the scoring reply as counts (never pass/fail). Item-level results are B5.
// Typed only: this build has no voice or audio code (REQ-FUNC-023; REQ-FUNC-024 is deferred with voice).
// The panel receives the open attempt id and nothing else about the attempt, the key or the scoring (C19).
// State rules are in panel-state.ts, storage rules in draft.ts, text rules in lib/handoff-text.ts.
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { handoffCounterText, handoffLength, handoffTextMessage, HANDOFF_MAX_CHARS, validateHandoffText } from '@/lib/handoff-text';
import { browserStorage, clearDraft, clearRecovery, openDrafts, saveDraft, saveRecovery, type StorageLike } from './draft';
import {
  ACUITY_NOTE,
  CHECKING,
  COUNTS_HEADING,
  COUNT_BLOCKED,
  COUNT_COVERED,
  COUNT_CRITICAL_GAPS,
  COUNT_MISSED,
  COUNT_PARTIAL,
  COUNT_TOTAL,
  COUNT_UNDER_REVIEW,
  FAKE_SCORING,
  COPY_TO_BOX,
  COPY_TO_NEW_ATTEMPT,
  DISCARD_RECOVERY,
  GENERIC_ERROR,
  HANDOFF_EDIT_HINT,
  HANDOFF_INTRO,
  HANDOFF_LABEL,
  RECOVERY_HEADING,
  RECOVERY_NOTE,
  START_HANDOFF,
  START_NEW_ATTEMPT,
  STORAGE_UNAVAILABLE,
  SUBMITTED_TEXT_LABEL,
  SUBMITTING,
  SUBMIT_HANDOFF,
  TRY_AGAIN,
} from './labels';
import {
  checkAction,
  initialPanelState,
  mergeRecovery,
  panelReducer,
  retryLabel,
  retryRoute,
  scoringMessage,
  submitAction,
  type HttpOutcome,
  type ScoringView,
} from './panel-state';
import { resultsHref, SEE_ITEM_FEEDBACK } from '@/components/results/labels';

function ScoringCounts({ view }: { view: ScoringView }) {
  const c = view.counts;
  if (c === null) return null;
  const rows: [string, number][] = [
    [COUNT_COVERED, c.covered],
    [COUNT_PARTIAL, c.partial],
    [COUNT_MISSED, c.missed],
    [COUNT_BLOCKED, c.blocked],
    [COUNT_UNDER_REVIEW, view.underReviewCount],
    [COUNT_TOTAL, c.total],
    [COUNT_CRITICAL_GAPS, c.criticalGaps],
  ];
  return (
    <section className="handoff-counts" aria-labelledby="handoff-counts-title">
      <h3 id="handoff-counts-title" className="handoff-label">
        {COUNTS_HEADING}
      </h3>
      {view.fake ? <p className="message handoff-note">{FAKE_SCORING}</p> : null}
      <dl className="handoff-count-list" style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 16px', margin: '8px 0' }}>
        {rows.map(([label, n]) => (
          <div key={label} className="handoff-count-row" style={{ display: 'contents' }}>
            <dt>{label}</dt>
            <dd style={{ margin: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{n}</dd>
          </div>
        ))}
      </dl>
      {view.acuityInversionFlagged ? <p className="muted-text">{ACUITY_NOTE}</p> : null}
    </section>
  );
}

async function postJson(url: string, body: unknown): Promise<HttpOutcome> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
    if (res.ok) return { kind: 'ok', data };
    const message = typeof data?.error?.message === 'string' ? data.error.message : null;
    return { kind: 'http', status: res.status, message };
  } catch {
    return { kind: 'network' };
  }
}

export function HandoffPanel({ scenarioId, profileId, openAttemptId }: { scenarioId: string; profileId: string; openAttemptId: string | null }) {
  const ids = useMemo(() => ({ profileId, scenarioId }), [profileId, scenarioId]);
  const [state, dispatch] = useReducer(panelReducer, openAttemptId, initialPanelState);
  const [storageOk, setStorageOk] = useState(true);
  const storage = useRef<StorageLike | null>(null);
  /** False until the stored draft has been read, so an empty initial value is never saved over it. */
  const restored = useRef(false);
  /** One request at a time, even for two clicks in the same frame, before the button re-renders disabled. */
  const inFlight = useRef(false);

  useEffect(() => {
    storage.current = browserStorage();
    const opened = openDrafts(storage.current, ids, openAttemptId);
    setStorageOk(opened.available);
    dispatch({ type: 'stored', draft: opened.draft, recovery: opened.recovery });
    restored.current = true;
  }, [ids, openAttemptId]);

  const persist = (ok: boolean) => {
    if (!ok) setStorageOk(false);
  };

  function edit(text: string) {
    dispatch({ type: 'edit', text });
    if (restored.current && state.phase === 'editing' && state.attemptId) persist(saveDraft(storage.current, ids, state.attemptId, text));
  }

  async function start(carry: boolean) {
    if (inFlight.current) return;
    inFlight.current = true;
    const carried = carry ? state.recovery : null;
    dispatch({ type: 'start' });
    const o = await postJson('/api/attempts', { scenarioId });
    inFlight.current = false;
    const attemptId = o.kind === 'ok' ? (o.data as { attemptId?: unknown } | null)?.attemptId : null;
    if (typeof attemptId !== 'string') {
      dispatch({ type: 'start_failed', message: o.kind === 'http' && o.message ? o.message : GENERIC_ERROR });
      return;
    }
    dispatch({ type: 'started', attemptId, carry });
    if (carried !== null) {
      // The unsent text is now the new attempt's draft; only then is the recovery copy removed.
      persist(saveDraft(storage.current, ids, attemptId, carried));
      persist(clearRecovery(storage.current, ids));
    }
  }

  async function submit() {
    const { attemptId, text, recovery } = state;
    if (!attemptId || inFlight.current) return;
    if (state.phase === 'editing') {
      const check = validateHandoffText(text);
      if (!check.ok) {
        dispatch({ type: 'invalid', message: handoffTextMessage(check.problem, check.length) });
        return;
      }
    }
    inFlight.current = true;
    dispatch({ type: 'submit' });
    const action = submitAction(await postJson(`/api/attempts/${attemptId}/submit`, { transcript: text, inputMode: 'typed' }), Date.now());
    inFlight.current = false;
    dispatch(action);
    if (action.type === 'submit_ok') persist(clearDraft(storage.current, ids, attemptId));
    if (action.type === 'submit_locked') {
      // Kept across reloads as recovery text, never as the draft of a submitted attempt.
      persist(saveRecovery(storage.current, ids, mergeRecovery(recovery, text)));
      persist(clearDraft(storage.current, ids, attemptId));
    }
    // Rejected or unknown: the draft stays in storage as it is.
  }

  /** B4: "Check again" or "Try scoring again". The route comes from the stored scoringStatus (retryRoute). */
  async function check() {
    const { attemptId, text, view } = state;
    if (!attemptId || view === null || inFlight.current) return;
    const route = retryRoute(view);
    if (route === null) return;
    inFlight.current = true;
    dispatch({ type: 'check' });
    const o =
      route === 'rescore'
        ? await postJson(`/api/attempts/${attemptId}/rescore`, {})
        : await postJson(`/api/attempts/${attemptId}/submit`, { transcript: text, inputMode: 'typed' });
    inFlight.current = false;
    dispatch(checkAction(o, Date.now()));
  }

  function copyRecovery() {
    const text = state.recovery;
    dispatch({ type: 'copy_recovery' });
    if (text !== null && state.attemptId && state.text.trim() === '') {
      persist(saveDraft(storage.current, ids, state.attemptId, text));
      persist(clearRecovery(storage.current, ids));
    }
  }

  function discardRecovery() {
    dispatch({ type: 'discard_recovery' });
    persist(clearRecovery(storage.current, ids));
  }

  const length = handoffLength(state.text);
  const busy = state.phase === 'starting' || state.phase === 'submitting';
  const hasEditor = state.phase === 'editing' || state.phase === 'submitting' || state.phase === 'unconfirmed';

  return (
    <div className="handoff-panel">
      {!storageOk ? <p className="message handoff-note">{STORAGE_UNAVAILABLE}</p> : null}
      {state.error ? (
        <p className="message message--error status-with-icon" role="alert">
          {state.error}
        </p>
      ) : null}

      {state.phase === 'idle' || state.phase === 'starting' || state.phase === 'locked' ? (
        <>
          <p>{HANDOFF_INTRO}</p>
          {state.recovery === null ? (
            <button className="button button--primary" type="button" onClick={() => start(false)} disabled={busy}>
              {START_HANDOFF}
            </button>
          ) : null}
        </>
      ) : null}

      {hasEditor ? (
        <>
          <label className="handoff-label" htmlFor="handoff-text">
            {HANDOFF_LABEL}
          </label>
          <textarea
            id="handoff-text"
            className="handoff-textarea"
            value={state.text}
            onChange={(e) => edit(e.target.value)}
            readOnly={state.phase !== 'editing'}
            aria-describedby="handoff-hint handoff-count"
            rows={10}
            spellCheck
          />
          <p className="handoff-meta">
            <span id="handoff-hint" className="muted-text">
              {state.phase === 'editing' ? HANDOFF_EDIT_HINT : ''}
            </span>
            <span id="handoff-count" className={length > HANDOFF_MAX_CHARS ? 'handoff-count handoff-count--over' : 'handoff-count'}>
              {handoffCounterText(length)} characters
            </span>
          </p>
          <button className="button button--primary" type="button" onClick={submit} disabled={busy}>
            {state.phase === 'submitting' ? SUBMITTING : state.phase === 'unconfirmed' ? TRY_AGAIN : SUBMIT_HANDOFF}
          </button>
        </>
      ) : null}

      {state.phase === 'submitted' ? (
        <>
          <p className="message handoff-submitted" role="status">
            {scoringMessage(state.view)}
          </p>
          {state.view ? <ScoringCounts view={state.view} /> : null}
          {state.view?.counts && state.attemptId ? (
            <p>
              <a href={resultsHref(state.attemptId)}>{SEE_ITEM_FEEDBACK}</a>
            </p>
          ) : null}
          {retryLabel(state.view) ? (
            <button className="button button--primary" type="button" onClick={check} disabled={state.checking}>
              {state.checking ? CHECKING : retryLabel(state.view)}
            </button>
          ) : null}
          <h3 className="handoff-label">{SUBMITTED_TEXT_LABEL}</h3>
          <p className="handoff-locked-text">{state.text}</p>
          <button className="button button--secondary" type="button" onClick={() => start(false)} disabled={state.checking}>
            {START_NEW_ATTEMPT}
          </button>
        </>
      ) : null}

      {state.recovery !== null ? (
        <section className="handoff-recovery" aria-labelledby="handoff-recovery-title">
          <h3 id="handoff-recovery-title" className="handoff-label">
            {RECOVERY_HEADING}
          </h3>
          <p className="muted-text">{RECOVERY_NOTE}</p>
          <p className="handoff-locked-text">{state.recovery}</p>
          <div className="button-row">
            {state.phase === 'editing' ? (
              <button className="button button--secondary" type="button" onClick={copyRecovery}>
                {COPY_TO_BOX}
              </button>
            ) : (
              <button className="button button--primary" type="button" onClick={() => start(true)} disabled={busy || hasEditor}>
                {COPY_TO_NEW_ATTEMPT}
              </button>
            )}
            <button className="button button--secondary" type="button" onClick={discardRecovery} disabled={busy}>
              {DISCARD_RECOVERY}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
