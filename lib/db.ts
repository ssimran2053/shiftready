// Ticket L1.2. The one Postgres client for routes and server actions. Server-only:
// DATABASE_URL never reaches the browser (CLAUDE.md §6, Data and privacy).

import postgres from 'postgres';

export type Sql = ReturnType<typeof postgres>;

let client: Sql | undefined;

/** Lazy, so importing this file never opens a connection and tests can pass their own client. */
export function db(): Sql {
  if (typeof window !== 'undefined') throw new Error('lib/db.ts is server-only.');
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set. Add it to .env.local (see .env.example).');
    // prepare: false (ticket L2.1): the hosted app connects through Supabase's transaction pooler,
    // which hands each transaction to a different backend, so named prepared statements can't be
    // reused. Every lock in this codebase is transaction-level, so pooling per transaction is safe.
    client = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
  }
  return client;
}
