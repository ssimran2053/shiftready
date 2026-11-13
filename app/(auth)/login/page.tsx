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
    <main>
      <h1>ShiftReady</h1>
      <p>Training prototype. Every patient, chart and incident report is synthetic.</p>
      {message ? <p role="alert">{message}</p> : null}
      <form action={continueAsLearner}>
        <button type="submit">Continue as Guest — Learner</button>
      </form>
      <form action={continueAsEducator}>
        <button type="submit">Continue as Guest — Educator</button>
      </form>
    </main>
  );
}
