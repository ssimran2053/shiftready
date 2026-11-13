// Ticket L1.3 (F007). Exact text from REQ-FUNC-007. Show it wherever patient data appears.
export const SYNTHETIC_BANNER_TEXT = 'SYNTHETIC TRAINING PATIENT — NOT REAL PHI';

export function SyntheticBanner() {
  return (
    <p className="synthetic-banner" role="note">
      {SYNTHETIC_BANNER_TEXT}
    </p>
  );
}
