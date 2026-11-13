// Ticket L1.3 (F007). Exact text from REQ-FUNC-007. Show it wherever patient data appears.
export const SYNTHETIC_BANNER_TEXT = 'SYNTHETIC TRAINING PATIENT — NOT REAL PHI';

export function SyntheticBanner() {
  return (
    <p className="synthetic-banner status-with-icon" role="note">
      <svg className="status-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3 2.8 19h18.4L12 3Zm0 5.2v5.6m0 3.2v.2" />
      </svg>
      <span>{SYNTHETIC_BANNER_TEXT}</span>
    </p>
  );
}
