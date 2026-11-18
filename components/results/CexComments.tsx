// Ticket B5 (REQ-FUNC-035). At most three hand-off comments. The text is model output, shown as plain text.
import { MAX_CEX, type CexComment } from '@/lib/results';
import { CEX_HEADING, CEX_NOTE, cexDomainLabel } from './labels';

export function CexComments({ comments }: { comments: readonly CexComment[] }) {
  const shown = comments.slice(0, MAX_CEX);
  if (shown.length === 0) return null;
  return (
    <section className="surface results-cex" aria-labelledby="results-cex-title">
      <h2 id="results-cex-title">{CEX_HEADING}</h2>
      <p className="muted-text">{CEX_NOTE}</p>
      <ul className="results-cex-list">
        {shown.map((c, i) => (
          <li key={i}>
            <strong>{cexDomainLabel(c.domain)}:</strong> {c.comment}
          </li>
        ))}
      </ul>
    </section>
  );
}
