// Ticket L1.2 (F008, typed-only wording approved Nov 13). The notice a guest must accept before anything else.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE_NAMES, loadSession, NOTICE_LINES, sessionSecret, type Role } from '@/lib/auth';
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
    <main>
      <h1>Before you start</h1>
      <ul>
        {NOTICE_LINES.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <NoticeAccept as={as} next={HOME[as]} />
    </main>
  );
}
