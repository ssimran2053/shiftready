'use client';
// Tickets A5 (REQ-FUNC-018, 019, 021, 037) and B4 (REQ-FUNC-025 to 027). Typed hand-off: start, edit,
// submit, lock, then the scoring reply as counts (never pass/fail). Item-level results are B5.
// Typed only: this build has no voice or audio code (REQ-FUNC-023; REQ-FUNC-024 is deferred with voice).
// The panel receives the open attempt id and nothing else about the attempt, the key or the scoring (C19).
// State rules are in panel-state.ts, storage rules in draft.ts, text rules in lib/handoff-text.ts.
// A5 follow-up (Sim, Nov 18): the learner chooses "Free text" or "SBAR sections". The four boxes are joined
// into the same single text (sbar.ts): it is what is counted, saved, submitted once and locked.
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { handoffCounterText, handoffLength, handoffTextMessage, HANDOFF_MAX_CHARS, validateHandoffText } from '@/lib/handoff-text';
import {
  browserStorage,
  clearDraft,
  clearRecovery,
  openDrafts,
  readStyle,
  readStyleChoice,
  saveDraft,
  saveRecovery,
  saveStyle,
  saveStyleChoice,
  type StorageLike,
} from './draft';
import {
  freeFromSections,
  joinSbar,
  openStyle,
  parseStoredStyle,
  parseStyle,
  SBAR_HEADING,
  SBAR_KEYS,
  sectionsFromText,
  type HandoffStyle,
  type SbarKey,
  type SbarPair,
  type SbarSections,
} from './sbar';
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
  STYLE_FREE,
  STYLE_LEGEND,
  STYLE_SBAR,
  STYLE_SBAR_HINT,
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
  const [style, setStyle] = useState<HandoffStyle>('free');
  /** The four boxes and the text they join to. They are shown only while that text is still the hand-off. */
  const [boxes, setBoxes] = useState<{ sections: SbarSections; joined: string } | null>(null);
  const [pair, setPair] = useState<SbarPair | null>(null);
  /** True once the stored draft and style have been read. State, so the effects below wait one render for them. */
  const [ready, setReady] = useState(false);

  useEffect(() => {
    storage.current = browserStorage();
    const opened = openDrafts(storage.current, ids, openAttemptId);
    const stored = openAttemptId ? parseStoredStyle(readStyle(storage.current, ids, openAttemptId)) : null;
    const open = openStyle(stored, opened.draft, parseStyle(readStyleChoice(storage.current)));
    setStorageOk(opened.available);
    setStyle(open.mode);
    setBoxes(open.sections ? { sections: open.sections, joined: opened.draft ?? '' } : null);
    setPair(open.pair);
    dispatch({ type: 'stored', draft: opened.draft, recovery: opened.recovery });
    restored.current = true;
    setReady(true);
  }, [ids, openAttemptId]);

  const persist = (ok: boolean) => {
    if (!ok) setStorageOk(false);
  };

  function edit(text: string) {
    dispatch({ type: 'edit', text });
    if (restored.current && state.phase === 'editing' && state.attemptId) persist(saveDraft(storage.current, ids, state.attemptId, text));
  }

  const sections = boxes !== null && boxes.joined === state.text ? boxes.sections : sectionsFromText(state.text, pair);

  // Text that arrived from outside the boxes (a restored draft, unsent text copied in, a new attempt) is put
  // into them, and the hand-off becomes the joined text, so the count is always of what would be submitted.
  useEffect(() => {
    if (!ready || style !== 'sbar' || state.phase !== 'editing') return;
    if (boxes !== null && boxes.joined === state.text) return;
    const next = sectionsFromText(state.text, pair);
    const joined = joinSbar(next);
    setBoxes({ sections: next, joined });
    if (joined !== state.text) {
      setPair({ free: state.text, sections: next });
      edit(joined);
    }
  });

  // The style and the boxes are kept beside the draft, so a reload puts each word back in its own box.
  useEffect(() => {
    if (!ready || state.phase !== 'editing' || !state.attemptId) return;
    const entry = JSON.stringify({ mode: style, sections: style === 'sbar' && boxes !== null ? boxes.sections : null, pair });
    if (!saveStyle(storage.current, ids, state.attemptId, entry)) setStorageOk(false);
  }, [ready, state.phase, state.attemptId, style, boxes, pair, ids]);

  function editSection(key: SbarKey, value: string) {
    const next = { ...sections, [key]: value };
    const joined = joinSbar(next);
    setBoxes({ sections: next, joined });
    edit(joined);
  }

  /** Switching never drops a character. Switching back without an edit restores exactly what was there. */
  function chooseStyle(next: HandoffStyle) {
    if (next === style || state.phase !== 'editing') return;
    if (next === 'sbar') {
      const into = sectionsFromText(state.text, pair);
      const joined = joinSbar(into);
      setPair({ free: state.text, sections: into });
      setBoxes({ sections: into, joined });
      if (joined !== state.text) edit(joined);
    } else {
      const free = freeFromSections(sections, pair);
      setPair({ free, sections });
      if (free !== state.text) edit(free);
    }
    setStyle(next);
    persist(saveStyleChoice(storage.current, next));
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
          <fieldset className="handoff-style" disabled={state.phase !== 'editing'}>
            <legend className="handoff-label">{STYLE_LEGEND}</legend>
            {(['free', 'sbar'] as const).map((s) => (
              <label key={s} className="handoff-style__option">
                <input type="radio" name="handoff-style" value={s} checked={style === s} onChange={() => chooseStyle(s)} />
                <span>{s === 'free' ? STYLE_FREE : STYLE_SBAR}</span>
              </label>
            ))}
          </fieldset>
          {style === 'free' ? (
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
            </>
          ) : (
            <div className="handoff-sections" role="group" aria-label={HANDOFF_LABEL}>
              <p id="handoff-sbar-hint" className="muted-text">
                {STYLE_SBAR_HINT}
              </p>
              {SBAR_KEYS.map((k) => (
                <div key={k} className="handoff-section">
                  <label className="handoff-label" htmlFor={`handoff-sbar-${k}`}>
                    {SBAR_HEADING[k]}
                  </label>
                  <textarea
                    id={`handoff-sbar-${k}`}
                    className="handoff-textarea handoff-textarea--section"
                    value={sections[k]}
                    onChange={(e) => editSection(k, e.target.value)}
                    readOnly={state.phase !== 'editing'}
                    aria-describedby="handoff-sbar-hint handoff-hint handoff-count"
                    rows={4}
                    spellCheck
                  />
                </div>
              ))}
            </div>
          )}
          <p className="handoff-meta">
            <span id="handoff-hint" className="muted-text">
              {state.phase === 'editing' ? HANDOFF_EDIT_HINT : ''}
            </span>
            <span id="handoff-count" className={length > HANDOFF_MAX_CHARS ? 'handoff-count handoff-count--over' : 'handoff-count'}>
              {handoffCounterText(length)} characters
            </span>
          </p>
          <button className="button button--primary" type="button" onClick={submit} disabled={busy || (state.phase === 'editing' && state.text.trim() === '')}>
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
