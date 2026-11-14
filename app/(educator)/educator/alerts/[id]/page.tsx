// Ticket E5 (REQ-FUNC-085, 086). Drill-down for one stored warning of the educator's own unit.
// readWarningDetail applies the educator, notice and unit checks; an unknown id and another unit's id are both a 404.
import { notFound } from 'next/navigation';
import { AlertDrilldown } from '@/components/educator/AlertDrilldown';
import { WarningNotice } from '@/components/educator/EducatorDashboard';
import { db } from '@/lib/db';
import { requirePageSession } from '@/lib/page-session';
import { readWarningDetail, WARNINGS_UNAVAILABLE } from '@/lib/warning/load';

export const metadata = { title: 'Early warning evidence — ShiftReady' };
export const dynamic = 'force-dynamic';

export default async function AlertPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePageSession('educator');
  const { id } = await params;
  const read = await readWarningDetail(db(), session, id);
  if (read.status === 'not_found') notFound();
  return (
    <main className="page-shell app-shell">
      <header className="page-heading page-heading--wide">
        <p className="eyebrow">Unit Early Warning</p>
        <h1>Early warning evidence</h1>
      </header>
      {read.status === 'ok' ? <AlertDrilldown detail={read.detail} /> : <WarningNotice title="Unit Early Warning" message={WARNINGS_UNAVAILABLE} />}
    </main>
  );
}
