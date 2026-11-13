// No warning data is shown here until E4 and E5 load real values: a mock Alert on a live page would read as a result.
// Placeholder until tickets E4 and E5 build the early warning dashboard (F084-F086, F090). Guarded like the real page will be.
import Link from 'next/link';
import { requirePageSession } from '@/lib/page-session';

export const metadata = { title: 'Educator — ShiftReady' };

export default async function EducatorPage() {
  await requirePageSession('educator');
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">4-West Med-Surg</p>
        <h1>Educator dashboard</h1>
        <p>You are signed in as a guest educator on 4-West Med-Surg (synthetic unit).</p>
        <p>The Unit Early Warning dashboard is not built yet. It is the next part of this prototype.</p>
      </header>
      <p className="page-actions">
        <Link href="/limitations">Limits and assumptions</Link> · <Link href="/login">Back to sign-in</Link>
      </p>
    </main>
  );
}
