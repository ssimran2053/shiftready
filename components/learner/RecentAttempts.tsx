// Ticket B5 (C18; SDD §3 RecentAttempts). The signed-in learner's own submitted hand-offs, newest first.
// It takes only OwnAttempt fields: the neutral scenario title, the time and whether item feedback exists.
import Link from 'next/link';
import { RECENT_HEADING, RECENT_NOT_SCORED, resultsHref, SEE_ITEM_FEEDBACK } from '@/components/results/labels';
import type { OwnAttempt } from '@/lib/results';

const when = (d: Date | null): string => (d ? `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC` : '');

export function RecentAttempts({ attempts }: { attempts: readonly OwnAttempt[] }) {
  if (attempts.length === 0) return null;
  return (
    <section className="recent-attempts" aria-labelledby="recent-attempts-title">
      <h2 id="recent-attempts-title">{RECENT_HEADING}</h2>
      <ul>
        {attempts.map((a) => (
          <li key={a.attemptId}>
            <span>
              {a.scenarioTitle} <span className="muted-text">{when(a.submittedAt)}</span>
            </span>
            {a.scored ? <Link href={resultsHref(a.attemptId)}>{SEE_ITEM_FEEDBACK}</Link> : <span className="muted-text">{RECENT_NOT_SCORED}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
