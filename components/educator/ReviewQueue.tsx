'use client';
// Ticket B6 (REQ-FUNC-068, 069). The educator review queue: items in the order lib/reviews.ts returns them
// (priority first), with Confirm and Override on each. All labels are code text; the page text has no spec
// wording and is a draft for Sim to confirm. A decision is saved through POST /api/educator/reviews and
// belongs to the signed-in educator only.
import { useRef, useState } from 'react';
import { VERDICT_LABEL, SBAR_LABEL, CRITICAL } from '@/components/results/labels';
import type { SbarSection } from '@/lib/results';
import { NOTE_MAX_CHARS, OVERRIDE_VERDICTS, TIER_ORDER, type MyReview, type OverrideVerdict, type QueueItem, type TriageTier } from '@/lib/reviews-shared';

export const REVIEW_QUEUE = 'Review queue';
export const TIER_LABEL: Readonly<Record<TriageTier, string>> = {
  priority_review: 'Priority review',
  standard_sample: 'Standard sample',
  auto_approved: 'Auto-approved',
};
export const QUEUE_INTRO =
  'These are scored items from seeded synthetic hand-offs on your unit. A hand-off typed by a guest is not shown here.';
export const QUEUE_EFFECT =
  'Your decision is saved to your own profile. It does not change the original result, any learner’s results page or the early warning.';
export const QUEUE_GUEST = 'Other guest educators do not see your decisions.';
export const QUEUE_EMPTY = 'No seeded items are available for your unit.';
export const NO_QUOTE = 'No quote is stored for this item.';
export const SAVE_FAILED = 'Your decision was not saved. Try again.';
export const NOTE_REQUIRED = 'Write a note to save an override.';
export const reviewedLine = (reviewed: number, total: number): string => `You have reviewed ${reviewed} of ${total} items.`;
export const attemptLabel = (n: number): string => `Seeded hand-off ${n}`;
export const decisionLine = (r: Pick<MyReview, 'decision' | 'overrideVerdict'>): string =>
  r.decision === 'confirm' || r.overrideVerdict === null ? 'Your decision: confirmed' : `Your decision: changed to ${VERDICT_LABEL[r.overrideVerdict]}`;

type Saved = Pick<MyReview, 'decision' | 'overrideVerdict' | 'note'>;

function ReviewItem({ item, onSaved }: { item: QueueItem; onSaved: (had: boolean) => void }) {
  const [mine, setMine] = useState<Saved | null>(item.myReview);
  const [open, setOpen] = useState(false);
  const choices = OVERRIDE_VERDICTS.filter((v) => v !== item.verdict);
  const [verdict, setVerdict] = useState<OverrideVerdict>(choices[0]!);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** One request at a time, even for two clicks in the same frame. */
  const inFlight = useRef(false);

  async function save(body: { decision: 'confirm' } | { decision: 'override'; overrideVerdict: OverrideVerdict; note: string }) {
    if (inFlight.current) return;
    if (body.decision === 'override' && body.note.trim() === '') {
      setError(NOTE_REQUIRED);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/educator/reviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ feedbackItemId: item.itemId, ...body }),
      });
      const data = (await res.json().catch(() => null)) as (Saved & { error?: { message?: unknown } }) | null;
      if (!res.ok || !data || typeof data.decision !== 'string') {
        setError(typeof data?.error?.message === 'string' ? data.error.message : SAVE_FAILED);
        return;
      }
      onSaved(mine !== null);
      setMine({ decision: data.decision, overrideVerdict: data.overrideVerdict, note: data.note });
      setOpen(false);
      setNote('');
    } catch {
      setError(SAVE_FAILED);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const noteId = `note-${item.itemId}`;
  const verdictId = `verdict-${item.itemId}`;
  return (
    <li className="surface review-item">
      <p className="review-item__meta">
        <span className="review-chip">{TIER_LABEL[item.tier]}</span>
        {item.critical ? <span className="review-chip review-chip--critical">{CRITICAL}</span> : null}
        <span>{SBAR_LABEL[item.sbarSection as SbarSection] ?? item.sbarSection}</span>
        <span>{attemptLabel(item.attemptNo)}</span>
      </p>
      <h3>{item.label}</h3>
      <dl className="metric-list">
        <div>
          <dt>Original result</dt>
          <dd>{VERDICT_LABEL[item.verdict]}</dd>
        </div>
      </dl>
      {item.quote ? <blockquote className="review-quote">{item.quote}</blockquote> : <p className="muted-text">{NO_QUOTE}</p>}

      {mine ? (
        <p className="review-decision" role="status">
          {decisionLine(mine)}
          {mine.note ? <span className="review-decision__note"> Note: {mine.note}</span> : null}
        </p>
      ) : null}
      {error ? (
        <p className="message message--error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="review-actions">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => save({ decision: 'confirm' })}>
          Confirm
        </button>
        <button type="button" className="button button--secondary" disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>
          Override
        </button>
      </div>
      {open ? (
        <div className="review-form">
          <label htmlFor={verdictId}>Change the result to</label>
          <select id={verdictId} value={verdict} disabled={busy} onChange={(e) => setVerdict(e.target.value as OverrideVerdict)}>
            {choices.map((v) => (
              <option key={v} value={v}>
                {VERDICT_LABEL[v]}
              </option>
            ))}
          </select>
          <label htmlFor={noteId}>Note (required)</label>
          <textarea id={noteId} className="review-note" value={note} maxLength={NOTE_MAX_CHARS} disabled={busy} onChange={(e) => setNote(e.target.value)} />
          <p className="muted-text">Do not enter real patient information or real names.</p>
          <div className="review-actions">
            <button type="button" className="button button--primary" disabled={busy} onClick={() => save({ decision: 'override', overrideVerdict: verdict, note })}>
              Save override
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function ReviewQueue({ items, reviewed, isGuest }: { items: QueueItem[]; reviewed: number; isGuest: boolean }) {
  const [done, setDone] = useState(reviewed);
  return (
    <section className="review-queue" aria-labelledby="review-queue-title">
      <div className="surface detail-section">
        <h2 id="review-queue-title">{REVIEW_QUEUE}</h2>
        <p>{QUEUE_INTRO}</p>
        <p>
          {QUEUE_EFFECT}
          {isGuest ? ` ${QUEUE_GUEST}` : ''}
        </p>
        <p role="status">{items.length === 0 ? QUEUE_EMPTY : reviewedLine(done, items.length)}</p>
      </div>
      {TIER_ORDER.map((tier) => {
        const group = items.filter((i) => i.tier === tier);
        if (group.length === 0) return null;
        return (
          <div key={tier}>
            <div className="section-heading">
              <h2>
                {TIER_LABEL[tier]} ({group.length})
              </h2>
            </div>
            <ol className="review-list">
              {group.map((item) => (
                <ReviewItem key={item.itemId} item={item} onSaved={(had) => (had ? undefined : setDone((d) => d + 1))} />
              ))}
            </ol>
          </div>
        );
      })}
    </section>
  );
}
