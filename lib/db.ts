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
    // Ticket L2.1. The hosted app must use Supabase's SESSION pooler (port 5432). Measured on
    // Nov 14, 2026 with postgres 4.1.0: through the transaction pooler (port 6543), queries queued
    // on one connection stalled or received another query's result. Do not point DATABASE_URL at
    // port 6543. prepare: false is kept; it passed the same checks on the session pooler.
    client = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
  }
  return client;
}
