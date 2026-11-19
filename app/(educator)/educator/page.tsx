// Ticket E5 (REQ-FUNC-084, 086, 087, 089, 090, 125). The educator's own unit, from the stored snapshot.
// Ticket E6 (F098): HuddleList shows the educator's own huddles and the unit's approved ones.
// Read-only: nothing is evaluated or written here. B6 adds the link to the review queue. The unit comes from the session, never from the request.
import Link from 'next/link';
import { EducatorDashboard, SuppressedUnit, WarningNotice } from '@/components/educator/EducatorDashboard';
import { HuddleList } from '@/components/educator/HuddleList';
import { NO_APPLICABLE_KEY } from '@/components/educator/labels';
import { db } from '@/lib/db';
import { listEducatorHuddles } from '@/lib/huddle';
import { requirePageSession } from '@/lib/page-session';
import { GROUP_TOO_SMALL } from '@/lib/warning/display';
import { readSuppressedDemoCard, readUnitWarnings, WARNINGS_UNAVAILABLE } from '@/lib/warning/load';

export const metadata = { title: 'Educator — ShiftReady' };
export const dynamic = 'force-dynamic';

export default async function EducatorPage() {
  const session = await requirePageSession('educator');
  const sql = db();
  const warnings = await readUnitWarnings(sql, session);
  const card = await readSuppressedDemoCard(sql, session);
  const huddles = await listEducatorHuddles(sql, session);
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">Unit Early Warning</p>
        <h1>Educator dashboard</h1>
        <p>{session.username ? `You are signed in as ${session.username} (demo account, educator). This view is read-only.` : session.isGuest ? 'You are signed in as a guest educator. This view is read-only.' : 'This view is read-only.'}</p>
        <p className="page-actions">
          <Link className="button button--secondary" href="/educator/review">
            Review queue
          </Link>
        </p>
      </header>
      {warnings.status !== 'ok' ? (
        <WarningNotice title="Unit Early Warning" message={WARNINGS_UNAVAILABLE} />
      ) : warnings.suppression !== null ? (
        // The educator's own unit is withheld: no level, count or percentage is rendered.
        <SuppressedUnit
          view={warnings.view}
          timezone={warnings.timezone}
          isDemoDate={warnings.res.isDemoDate}
          message={warnings.suppression === 'group_below_minimum' ? GROUP_TOO_SMALL : NO_APPLICABLE_KEY}
        />
      ) : (
        <EducatorDashboard
          view={warnings.view}
          warningIds={warnings.warningIds}
          timezone={warnings.timezone}
          isDemoDate={warnings.res.isDemoDate}
          suppressedCard={card}
        />
      )}
      <HuddleList huddles={huddles} />
      <p className="page-actions">
        <Link href="/limitations">Limits and assumptions</Link> · <Link href="/login">Back to sign-in</Link>
      </p>
    </main>
  );
}
