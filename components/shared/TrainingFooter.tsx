// Ticket L1.3 (F007): the training-only notice in the footer of every screen.
import Link from 'next/link';

export const TRAINING_FOOTER_TEXT = 'Training prototype only. Not a clinical tool. Do not enter real patient information.';

export function TrainingFooter() {
  return (
    <footer className="training-footer">
      <div className="training-footer__inner">
        <p className="training-footer__notice">{TRAINING_FOOTER_TEXT}</p>
        <p className="training-footer__link">
        <Link href="/limitations">Limits and assumptions</Link>
        </p>
      </div>
    </footer>
  );
}
