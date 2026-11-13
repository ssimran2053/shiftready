// Ticket L1.3 (F009). Exact text from REQ-FUNC-009. Show it on scenario and order content without reviewer sign-off.
export const NOT_REVIEWED_TEXT = 'Not clinically reviewed';

export function NotReviewedBadge() {
  return (
    <span className="not-reviewed-badge status-with-icon">
      <svg className="status-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 10.5v6m0-9.5v.2" />
      </svg>
      <span>{NOT_REVIEWED_TEXT}</span>
    </span>
  );
}
