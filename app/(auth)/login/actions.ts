'use server';
// Ticket L1.2 (F001 lean deviation). The only server actions in the app, and the only mutation outside
// withApi. Both take no arguments: the role is a literal here, and the unit is fixed in create_guest.

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { clientAddress, continueAsGuest, cookieOptions, COOKIE_NAMES, GuestError, sessionSecret, type GuestLogin, type Role } from '@/lib/auth';
import { db } from '@/lib/db';

async function signIn(role: Role): Promise<never> {
  const h = await headers();
  const jar = await cookies();
  let login: GuestLogin | null = null;
  let failure: string | null = null;
  try {
    login = await continueAsGuest(role, {
      sql: db(),
      secret: sessionSecret(),
      existingToken: jar.get(COOKIE_NAMES[role])?.value ?? null,
      origin: h.get('origin'),
      host: h.get('host'),
      address: clientAddress(h),
    });
  } catch (err) {
    if (!(err instanceof GuestError)) throw err;
    failure = err.code;
  }
  if (!login) redirect(`/login?error=${failure ?? 'guest_closed'}`);
  jar.set(COOKIE_NAMES[role], login.token, cookieOptions(login.expiresAt));
  redirect(`/notice?as=${role}`);
}

export async function continueAsLearner(): Promise<void> {
  await signIn('learner');
}

export async function continueAsEducator(): Promise<void> {
  await signIn('educator');
}
