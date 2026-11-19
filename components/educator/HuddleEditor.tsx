'use client';
// Ticket E6 (REQ-FUNC-093, 095 to 098, 128, 132). Draft, edit, confirm and approve a huddle from an Alert.
// All labels are code text. The citation list and excerpts are rendered from the stored record, never
// from model text. The educator must confirm the excerpts support the final script and questions before
// approving; code cannot check that. A guest's huddle is private to that guest (D11).
import { useRef, useState } from 'react';
import {
  citationLine,
  CONTENT_PROBLEM_TEXT,
  countWords,
  HUDDLE_APPROVE_PRIVATE,
  HUDDLE_APPROVE_UNIT,
  HUDDLE_APPROVED_PRIVATE,
  HUDDLE_APPROVED_UNIT,
  HUDDLE_BUSY,
  HUDDLE_CITATION_INACTIVE,
  HUDDLE_CONFIRM_TEXT,
  HUDDLE_CONTENT_LABEL,
  HUDDLE_MAX_WORDS,
  HUDDLE_NEEDS_REREVIEW,
  HUDDLE_NO_POLICY,
  HUDDLE_PREVIEW_HIDE,
  HUDDLE_PREVIEW_LABEL,
  HUDDLE_PREVIEW_SHOW,
  learnerHuddleContent,
  QUESTION_STEP_LABEL,
  type EducatorHuddle,
  type HuddleCitation,
  type HuddleQuestion,
} from '@/lib/huddle-shared';
import { LearnerHuddleCard, UNIT_HUDDLES_HEADING } from '@/components/learner/UnitHuddles';

export const HUDDLE_INTRO =
  'Draft a short pre-shift huddle on the missed cue. The draft is written by an AI model from the chart line, the key item and approved mock policy text only. You edit and approve it.';
export const HUDDLE_DRAFT_BUTTON = 'Draft huddle';
export const HUDDLE_DRAFTING = 'Writing the draft…';
export const HUDDLE_GUEST_NOTE = 'You are a guest: your huddle is private. No learner and no other educator sees it.';
/** L1.2 follow-up: a demo account is private in the same way, and is not called a guest. */
export const HUDDLE_ACCOUNT_NOTE = 'This is a demo account: your huddle is private. No learner and no other educator sees it.';
export const HUDDLE_FAILED = 'That did not work. Try again.';
export const HUDDLE_SAVE = 'Save changes';
export const HUDDLE_REVISE = 'Revise huddle';
export const HUDDLE_UNSAVED = 'Save your changes before approving.';
export const HUDDLE_EXCERPTS_TITLE = 'Supporting policy excerpts';
export const HUDDLE_EXCERPTS_NOTE = 'Read each excerpt against the script and both questions. An excerpt supports only what it states.';
export const HUDDLE_NO_EXCERPTS = 'No approved policy excerpt supports this huddle now, so it cannot be approved.';
export const HUDDLE_OTHER_EDUCATOR = 'Approved by another educator of this unit. You can read it but not change it.';
export const HUDDLE_REVISE_NOTE = 'Revise returns the huddle to a draft with the current excerpts. It is not shown to learners until you approve it again.';
export const wordLine = (n: number): string => `${n} of ${HUDDLE_MAX_WORDS} words`;

type ApiError = { error?: { message?: unknown } };

function Excerpts({ citations }: { citations: HuddleCitation[] }) {
  return (
    <aside className="huddle-excerpts" aria-labelledby="huddle-excerpts-title">
      <h4 id="huddle-excerpts-title">{HUDDLE_EXCERPTS_TITLE}</h4>
      {citations.length === 0 ? (
        <p className="message message--error" role="status">
          {HUDDLE_NO_EXCERPTS}
        </p>
      ) : (
        <>
          <p className="muted-text">{HUDDLE_EXCERPTS_NOTE}</p>
          <ul className="huddle-excerpt-list">
            {citations.map((c) => (
              <li key={`${c.cueCode}-${c.policyId}-${c.version}-${c.section}`}>
                <p className="huddle-excerpt__source">
                  {citationLine(c)} · Section {c.section}: {c.sectionTitle}
                </p>
                <blockquote className="review-quote huddle-excerpt__text">{c.excerpt}</blockquote>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}

/** Read-only text of a huddle, with the correct option marked (educator view only). */
function HuddleText({ huddle }: { huddle: EducatorHuddle }) {
  return (
    <div className="huddle-readonly">
      <p className="huddle-script">{huddle.script}</p>
      <ol className="huddle-questions">
        {huddle.questions.map((q) => (
          <li key={q.step}>
            <p className="eyebrow">{QUESTION_STEP_LABEL[q.step]}</p>
            <p>{q.stem}</p>
            <ul>
              {q.options.map((o, i) => (
                <li key={i}>
                  {o}
                  {i === q.answerIndex ? <strong> (correct)</strong> : null}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * D11 preview (Sim, Nov 19, 2026): the owner's private huddle through the learner-facing display. It is
 * drawn in this browser from the huddle already on the page: no request, nothing published, and D11 is
 * unchanged, so no learner and no other educator can see it.
 */
export function LearnerPreview({ script, questions, citations }: { script: string; questions: HuddleQuestion[]; citations: HuddleCitation[] }) {
  return (
    <section id="huddle-preview" className="huddle-preview" aria-labelledby="huddle-preview-title">
      <p className="group-label status-with-icon huddle-label" role="note">
        {HUDDLE_PREVIEW_LABEL}
      </p>
      <h4 id="huddle-preview-title">{UNIT_HUDDLES_HEADING}</h4>
      <p className="group-label status-with-icon huddle-label" role="note">
        {HUDDLE_CONTENT_LABEL}
      </p>
      <div className="huddle-readonly">
        <LearnerHuddleCard huddle={learnerHuddleContent({ script, questions, citations })} />
      </div>
    </section>
  );
}

export function HuddleEditor({ warningId, initial, isGuest, demoAccount = false }: { warningId: string; initial: EducatorHuddle | null; isGuest: boolean; demoAccount?: boolean }) {
  const [huddle, setHuddle] = useState<EducatorHuddle | null>(initial);
  const [script, setScript] = useState(initial?.script ?? '');
  const [questions, setQuestions] = useState<HuddleQuestion[]>(initial?.questions ?? []);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  /** One request at a time, even for two clicks in the same frame. */
  const inFlight = useRef(false);

  function adopt(h: EducatorHuddle) {
    setHuddle(h);
    setScript(h.script);
    setQuestions(h.questions);
    setConfirmed(false);
  }

  async function send(url: string, method: 'POST' | 'PATCH', body: unknown, onOk: (data: unknown) => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as (ApiError & Record<string, unknown>) | null;
      if (!res.ok || !data) {
        setError(typeof data?.error?.message === 'string' ? data.error.message : HUDDLE_FAILED);
        return;
      }
      onOk(data);
    } catch {
      setError(HUDDLE_FAILED);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const generate = () =>
    send('/api/educator/huddle-generate', 'POST', { warningId }, (data) => {
      const r = data as { status?: string; reason?: string; huddle?: EducatorHuddle };
      if (r.status === 'draft' && r.huddle) adopt(r.huddle);
      else if (r.status === 'refused') setNotice(r.reason === 'citation_inactive' ? HUDDLE_CITATION_INACTIVE : HUDDLE_NO_POLICY);
      else setNotice(HUDDLE_BUSY);
    });
  const act = (path: '' | '/approve' | '/revise', method: 'POST' | 'PATCH', body: Record<string, unknown>) =>
    huddle ? send(`/api/educator/huddles/${huddle.huddleId}${path}`, method, { revision: huddle.revision, ...body }, (data) => adopt(data as EducatorHuddle)) : undefined;

  const label = (
    <p className="group-label status-with-icon huddle-label" role="note">
      {HUDDLE_CONTENT_LABEL}
    </p>
  );
  const messages = (
    <>
      {error ? (
        <p className="message message--error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="detail-callout" role="status">
          {notice}
        </p>
      ) : null}
    </>
  );

  if (!huddle || huddle.state === 'generating') {
    return (
      <div className="huddle-editor">
        <p>{HUDDLE_INTRO}</p>
        {isGuest ? <p className="muted-text">{demoAccount ? HUDDLE_ACCOUNT_NOTE : HUDDLE_GUEST_NOTE}</p> : null}
        {label}
        {huddle?.state === 'generating' ? <p role="status">{HUDDLE_BUSY}</p> : null}
        {messages}
        <div className="review-actions">
          <button type="button" className="button button--primary" disabled={busy || huddle?.state === 'generating'} onClick={generate}>
            {busy ? HUDDLE_DRAFTING : HUDDLE_DRAFT_BUTTON}
          </button>
        </div>
      </div>
    );
  }

  const approved = huddle.status === 'approved_published';
  const approvedText = huddle.audience === 'private' ? HUDDLE_APPROVED_PRIVATE : HUDDLE_APPROVED_UNIT;
  const stale = huddle.needsReReview ? (
    <p className="message message--error" role="status">
      {HUDDLE_NEEDS_REREVIEW}
    </p>
  ) : null;
  /** Only the owner of a private huddle gets the preview; a unit huddle is on `/learn` itself once approved. */
  const canPreview = huddle.mine && huddle.audience === 'private';
  const previewButton = canPreview ? (
    <button type="button" className="button button--secondary" aria-expanded={preview} aria-controls="huddle-preview" onClick={() => setPreview(!preview)}>
      {preview ? HUDDLE_PREVIEW_HIDE : HUDDLE_PREVIEW_SHOW}
    </button>
  ) : null;

  if (!huddle.mine || approved) {
    return (
      <div className="huddle-editor">
        {label}
        {approved ? (
          <p className="review-decision" role="status">
            {approvedText}
          </p>
        ) : null}
        {!huddle.mine ? <p className="muted-text">{HUDDLE_OTHER_EDUCATOR}</p> : null}
        {stale}
        {messages}
        <div className="huddle-layout">
          <HuddleText huddle={huddle} />
          <Excerpts citations={huddle.citations} />
        </div>
        {huddle.mine ? (
          <>
            <p className="muted-text">{HUDDLE_REVISE_NOTE}</p>
            <div className="review-actions">
              <button type="button" className="button button--secondary" disabled={busy} onClick={() => act('/revise', 'POST', {})}>
                {HUDDLE_REVISE}
              </button>
              {previewButton}
            </div>
            {canPreview && preview ? <LearnerPreview script={huddle.script} questions={huddle.questions} citations={huddle.citations} /> : null}
          </>
        ) : null}
      </div>
    );
  }

  const words = countWords(script);
  const tooLong = words > HUDDLE_MAX_WORDS;
  const dirty = script !== huddle.script || JSON.stringify(questions) !== JSON.stringify(huddle.questions);
  const canApprove = !busy && !dirty && confirmed && huddle.problems.length === 0 && !huddle.needsReReview;
  const setQuestion = (at: number, patch: Partial<HuddleQuestion>) => setQuestions(questions.map((q, i) => (i === at ? { ...q, ...patch } : q)));

  return (
    <div className="huddle-editor">
      {isGuest ? <p className="muted-text">{demoAccount ? HUDDLE_ACCOUNT_NOTE : HUDDLE_GUEST_NOTE}</p> : null}
      {label}
      {stale}
      <div className="huddle-layout">
        <div className="review-form">
          <label htmlFor="huddle-script">Huddle script</label>
          <textarea
            id="huddle-script"
            className="review-note huddle-script-input"
            value={script}
            disabled={busy}
            aria-describedby="huddle-words"
            onChange={(e) => setScript(e.target.value)}
          />
          <p id="huddle-words" className={tooLong ? 'message message--error' : 'muted-text'} role="status">
            {wordLine(words)}
            {tooLong ? `. ${CONTENT_PROBLEM_TEXT.too_long}` : ''}
          </p>
          <p className="muted-text">Do not enter real patient information or real names.</p>

          {questions.map((q, qi) => (
            <fieldset className="huddle-question" key={q.step} disabled={busy}>
              <legend>
                Question {qi + 1}: {QUESTION_STEP_LABEL[q.step]}
              </legend>
              <label htmlFor={`huddle-stem-${qi}`}>Question</label>
              <textarea id={`huddle-stem-${qi}`} className="review-note huddle-stem-input" value={q.stem} onChange={(e) => setQuestion(qi, { stem: e.target.value })} />
              {q.options.map((o, oi) => (
                <div className="huddle-option" key={oi}>
                  <input
                    type="radio"
                    id={`huddle-correct-${qi}-${oi}`}
                    name={`huddle-correct-${qi}`}
                    checked={q.answerIndex === oi}
                    onChange={() => setQuestion(qi, { answerIndex: oi })}
                    aria-label={`Option ${oi + 1} is the correct answer`}
                  />
                  <label htmlFor={`huddle-option-${qi}-${oi}`}>Option {oi + 1}</label>
                  <input
                    type="text"
                    id={`huddle-option-${qi}-${oi}`}
                    className="review-note huddle-option-input"
                    value={o}
                    onChange={(e) => setQuestion(qi, { options: q.options.map((x, i) => (i === oi ? e.target.value : x)) })}
                  />
                </div>
              ))}
              <p className="muted-text">Select the circle next to the correct option.</p>
            </fieldset>
          ))}
        </div>
        <Excerpts citations={huddle.citations} />
      </div>

      {huddle.problems.length > 0 ? (
        <ul className="huddle-problems" role="status">
          {huddle.problems.map((p) => (
            <li key={p}>{CONTENT_PROBLEM_TEXT[p]}</li>
          ))}
        </ul>
      ) : null}
      {messages}

      <div className="review-actions">
        <button type="button" className="button button--secondary" disabled={busy || !dirty || tooLong} onClick={() => act('', 'PATCH', { script, questions })}>
          {HUDDLE_SAVE}
        </button>
        {huddle.needsReReview ? (
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => act('/revise', 'POST', {})}>
            {HUDDLE_REVISE}
          </button>
        ) : null}
        {previewButton}
      </div>
      {canPreview && preview ? <LearnerPreview script={script} questions={questions} citations={huddle.citations} /> : null}

      <div className="huddle-approve">
        <label className="huddle-confirm" htmlFor="huddle-confirm">
          <input id="huddle-confirm" type="checkbox" checked={confirmed} disabled={busy || dirty} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>{HUDDLE_CONFIRM_TEXT}</span>
        </label>
        {dirty ? <p className="muted-text">{HUDDLE_UNSAVED}</p> : null}
        <div className="review-actions">
          <button type="button" className="button button--primary" disabled={!canApprove} onClick={() => act('/approve', 'POST', { confirmed })}>
            {huddle.audience === 'private' ? HUDDLE_APPROVE_PRIVATE : HUDDLE_APPROVE_UNIT}
          </button>
        </div>
      </div>
    </div>
  );
}
