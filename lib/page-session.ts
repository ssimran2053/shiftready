// Page guard for server components: the signed-in guest for `role`, or a redirect.
// No session → /login. Notice not accepted → /notice. API routes use withApi instead.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE_NAMES, loadSession, sessionSecret, type Role, type Session } from '@/lib/auth';
import { db } from '@/lib/db';

export async function requirePageSession(role: Role): Promise<Session> {
  const jar = await cookies();
  const session = await loadSession(db(), jar.get(COOKIE_NAMES[role])?.value ?? null, role, sessionSecret());
  if (!session) redirect('/login');
  if (!session.noticeAccepted) redirect(`/notice?as=${role}`);
  return session;
}
