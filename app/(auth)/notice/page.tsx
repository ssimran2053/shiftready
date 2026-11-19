// Ticket L1.2 (F008, typed-only wording approved Nov 13). The notice a guest must accept before anything else.
// L1.2 follow-up: a demo account sees the account lines (lib/auth.ts ACCOUNT_NOTICE_LINES).
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE_NAMES, loadSession, noticeLinesFor, sessionSecret, type Role } from '@/lib/auth';
import { db } from '@/lib/db';
import { NoticeAccept } from './NoticeAccept';

const HOME: Record<Role, string> = { learner: '/learn', educator: '/educator' };

export default async function NoticePage({ searchParams }: { searchParams: Promise<{ as?: string | string[] }> }) {
  const { as } = await searchParams;
  if (as !== 'learner' && as !== 'educator') redirect('/login');
  const jar = await cookies();
  const session = await loadSession(db(), jar.get(COOKIE_NAMES[as])?.value ?? null, as, sessionSecret());
  if (!session) redirect('/login');
  if (session.noticeAccepted) redirect(HOME[as]);
  return (
    <main className="page-shell narrow-shell">
      <section className="surface notice-card" aria-labelledby="notice-title">
        <div className="page-heading">
          <h1 id="notice-title">Before you start</h1>
        </div>
        <ul className="notice-list">
        {noticeLinesFor(session).map((line) => (
          <li key={line}>{line}</li>
        ))}
        </ul>
        <NoticeAccept as={as} next={HOME[as]} />
      </section>
    </main>
  );
}
