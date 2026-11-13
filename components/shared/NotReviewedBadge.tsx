// Ticket L1.3 (F009). Exact text from REQ-FUNC-009. Show it on scenario and order content without reviewer sign-off.
export const NOT_REVIEWED_TEXT = 'Not clinically reviewed';

export function NotReviewedBadge() {
  return <span className="not-reviewed-badge">{NOT_REVIEWED_TEXT}</span>;
}
