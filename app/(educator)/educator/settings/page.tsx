// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Settings for the signed-in educator.
import { AccountSettings } from '@/components/shared/AccountSettings';
import { sessionKind } from '@/lib/auth';
import { requirePageSession } from '@/lib/page-session';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const session = await requirePageSession('educator');
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <h1>Settings</h1>
        <p>Username, password and sign-out for this profile.</p>
      </header>
      <AccountSettings as="educator" username={sessionKind(session) === 'demo_account' ? (session.username ?? null) : null} />
    </main>
  );
}
