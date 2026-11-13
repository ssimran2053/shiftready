// Placeholder until ticket A3 builds the scenario list (F011, F012, F014). Guarded like the real page will be.
import Link from 'next/link';
import { requirePageSession } from '@/lib/page-session';

export const metadata = { title: 'Learner — ShiftReady' };

export default async function LearnPage() {
  await requirePageSession('learner');
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">4-West Med-Surg</p>
        <h1>Learner practice</h1>
        <p>You are signed in as a guest learner on 4-West Med-Surg (synthetic unit).</p>
        <p>The scenario list and the Bed 12 hand-off are not built yet. They are the next part of this prototype.</p>
      </header>
      <p className="page-actions">
        <Link href="/limitations">Limits and assumptions</Link> · <Link href="/login">Back to sign-in</Link>
      </p>
    </main>
  );
}
