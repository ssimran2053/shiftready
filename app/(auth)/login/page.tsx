// Ticket L1.2 (F001 lean deviation): guest access for judges.
// L1.2 follow-up (REQ-FUNC-001, partial): an unverified demo account beside the guest buttons (AccountForm).
// The two-column intro is UI only, ported from the Nov 13 frontend preview (no ticket).
import { AccountForm } from '@/components/auth/AccountForm';
import { ClearLoginError } from '@/components/auth/ClearLoginError';
import { LogoMark } from '@/components/shared/Logo';
import { StateIcon } from '@/components/ui/StateIcon';
import { continueAsEducator, continueAsLearner } from './actions';

const ERRORS: Record<string, string> = {
  guest_closed: 'Guest access is not open yet.',
  guest_limit: 'Too many guest sign-ins right now. Try again later, or sign in with a demo account below.',
  forbidden: 'That request could not be verified. Reload the page and try again.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  const message = typeof error === 'string' ? ERRORS[error] : undefined;
  return (
    <main className="page-shell auth-shell">
      <div className="auth-layout">
        <div className="auth-intro">
          <p className="eyebrow auth-brand">
            <LogoMark />
            ShiftReady
          </p>
          <h1>
            Hand-off practice.
            <br />
            Unit early warning.
          </h1>
          <p>A space for nursing practice and a clearer view of the learning needs across your unit.</p>
          <ul className="intro-features">
            <li>
              <StateIcon name="chart" />
              Understand the signals behind each warning
            </li>
            <li>
              <StateIcon name="group" />
              Keep the focus on learning, not ranking
            </li>
            <li>
              <StateIcon name="info" />
              Explore safely with synthetic data
            </li>
          </ul>
        </div>
        <section className="auth-card" aria-labelledby="login-title">
          <div className="page-heading">
            <p className="eyebrow">Welcome to ShiftReady</p>
            <h2 id="login-title">Choose your workspace</h2>
            <p>Training prototype. Every patient, chart and incident report is synthetic.</p>
          </div>
          {message ? <p className="message message--error status-with-icon" role="alert">{message}</p> : null}
          {message ? <ClearLoginError /> : null}
          <div className="button-stack">
            <form action={continueAsLearner}>
              <button className="button button--primary button--full" type="submit">Continue as Guest — Learner</button>
            </form>
            <form action={continueAsEducator}>
              <button className="button button--secondary button--full" type="submit">Continue as Guest — Educator</button>
            </form>
          </div>
          <p className="auth-note">
            Guest access. No personal account needed.
            <br />
            You&apos;ll review a short notice before entering.
          </p>
          <AccountForm />
        </section>
      </div>
    </main>
  );
}
