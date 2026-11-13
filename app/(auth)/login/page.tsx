// Ticket L1.2 (F001 lean deviation): guest access for judges. No email or password.
import { continueAsEducator, continueAsLearner } from './actions';

const ERRORS: Record<string, string> = {
  guest_closed: 'Guest access is not open yet.',
  guest_limit: 'Too many guest sign-ins right now. Try again later.',
  forbidden: 'That request could not be verified. Reload the page and try again.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  const message = typeof error === 'string' ? ERRORS[error] : undefined;
  return (
    <main className="page-shell auth-shell">
      <section className="auth-card" aria-labelledby="login-title">
        <div className="brand-mark" aria-hidden="true">SR</div>
        <div className="page-heading">
          <h1 id="login-title">ShiftReady</h1>
          <p>Training prototype. Every patient, chart and incident report is synthetic.</p>
        </div>
        {message ? <p className="message message--error status-with-icon" role="alert">{message}</p> : null}
        <div className="button-stack">
          <form action={continueAsLearner}>
            <button className="button button--primary button--full" type="submit">Continue as Guest — Learner</button>
          </form>
          <form action={continueAsEducator}>
            <button className="button button--secondary button--full" type="submit">Continue as Guest — Educator</button>
          </form>
        </div>
      </section>
    </main>
  );
}
