'use client';
// Ticket B6 (REQ-FUNC-068, 069). The educator review queue: items in the order lib/reviews.ts returns them
// (priority first), with Confirm and Override on each. All labels are code text; the page text has no spec
// wording and is a draft for Sim to confirm. A decision is saved through POST /api/educator/reviews and
// belongs to the signed-in educator only.
import { useRef, useState } from 'react';
import { VERDICT_LABEL, SBAR_LABEL, CRITICAL } from '@/components/results/labels';
import type { SbarSection } from '@/lib/results';
import { NOTE_MAX_CHARS, OVERRIDE_VERDICTS, TIER_ORDER, type MyReview, type OverrideVerdict, type QueueItem, type TriageTier, type Verdict } from '@/lib/reviews-shared';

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
/** L1.2 follow-up: a demo account is private in the same way, and is not called a guest. */
export const QUEUE_ACCOUNT = 'Other educators do not see your decisions.';
export const QUEUE_EMPTY = 'No seeded items are available for your unit.';
export const NO_QUOTE = 'No quote is stored for this item.';
export const SAVE_FAILED = 'Your decision was not saved. Try again.';
export const NOTE_REQUIRED = 'Write a note to save an override.';
export const reviewedLine = (reviewed: number, total: number): string => `You have reviewed ${reviewed} of ${total} items.`;
export const attemptLabel = (n: number): string => `Seeded hand-off ${n}`;
export const decisionLine = (r: Pick<MyReview, 'decision' | 'overrideVerdict'>): string =>
  r.decision === 'confirm' || r.overrideVerdict === null ? 'Your decision: confirmed' : `Your decision: changed to ${VERDICT_LABEL[r.overrideVerdict]}`;


/** Filter by the original result (UI only, no ticket). Most serious first; "all" shows everything. */
export type ResultFilter = 'all' | Verdict;
export const FILTER_ORDER: readonly Verdict[] = ['missed', 'partial', 'covered', 'blocked_by_unrecognized_cue'];
export const FILTER_ALL = 'All';
export const FILTER_LABEL = 'Filter by original result';
export const matchesFilter = (item: Pick<QueueItem, 'verdict'>, filter: ResultFilter): boolean => filter === 'all' || item.verdict === filter;
export function verdictCounts(items: readonly Pick<QueueItem, 'verdict'>[]): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { covered: 0, partial: 0, missed: 0, blocked_by_unrecognized_cue: 0 };
  for (const i of items) counts[i.verdict] += 1;
  return counts;
}
export const showingLine = (shown: number, total: number): string => `Showing ${shown} of ${total} items.`;

type Saved = Pick<MyReview, 'decision' | 'overrideVerdict' | 'note'>;

function ReviewItem({ item, hidden, onSaved }: { item: QueueItem; hidden: boolean; onSaved: (had: boolean) => void }) {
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
    <li className="surface review-item" hidden={hidden}>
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

export function ReviewQueue({ items, reviewed, isGuest, demoAccount = false }: { items: QueueItem[]; reviewed: number; isGuest: boolean; demoAccount?: boolean }) {
  const [done, setDone] = useState(reviewed);
  const [filter, setFilter] = useState<ResultFilter>('all');
  const counts = verdictCounts(items);
  const shown = items.filter((i) => matchesFilter(i, filter)).length;
  return (
    <section className="review-queue" aria-labelledby="review-queue-title">
      <div className="surface detail-section review-overview">
        <div>
          <h2 id="review-queue-title">{REVIEW_QUEUE}</h2>
          <p>{QUEUE_INTRO}</p>
          <p>
            {QUEUE_EFFECT}
            {demoAccount ? ` ${QUEUE_ACCOUNT}` : isGuest ? ` ${QUEUE_GUEST}` : ''}
          </p>
        </div>
        <div className="review-progress">
          {items.length > 0 ? (
            <>
              <strong aria-hidden="true">
                {done}
                <small> / {items.length}</small>
              </strong>
              <progress aria-label="Items reviewed" value={done} max={items.length} />
            </>
          ) : null}
          <p role="status">{items.length === 0 ? QUEUE_EMPTY : reviewedLine(done, items.length)}</p>
        </div>
      </div>
      {items.length > 0 ? (
        <div className="review-filter" role="group" aria-label={FILTER_LABEL}>
          <span className="review-filter__label">{FILTER_LABEL}</span>
          <button type="button" className="review-filter__button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            {FILTER_ALL} ({items.length})
          </button>
          {FILTER_ORDER.map((v) => (
            <button key={v} type="button" className="review-filter__button" aria-pressed={filter === v} disabled={counts[v] === 0} onClick={() => setFilter(v)}>
              {VERDICT_LABEL[v]} ({counts[v]})
            </button>
          ))}
          <p className="review-filter__status muted-text" role="status">
            {showingLine(shown, items.length)}
          </p>
        </div>
      ) : null}
      {TIER_ORDER.map((tier) => {
        const group = items.filter((i) => i.tier === tier);
        if (group.length === 0) return null;
        const visible = group.filter((i) => matchesFilter(i, filter)).length;
        return (
          // A filtered-out item is hidden, not removed, so a decision saved on it is still shown when it returns.
          <div key={tier} hidden={visible === 0}>
            <div className="section-heading">
              <h2>
                {TIER_LABEL[tier]} ({visible})
              </h2>
            </div>
            <ol className="review-list">
              {group.map((item) => (
                <ReviewItem key={item.itemId} item={item} hidden={!matchesFilter(item, filter)} onSaved={(had) => (had ? undefined : setDone((d) => d + 1))} />
              ))}
            </ol>
          </div>
        );
      })}
    </section>
  );
}
