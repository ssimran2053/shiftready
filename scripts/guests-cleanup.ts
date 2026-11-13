// pnpm guests:cleanup — ticket L1.2. Deletes expired guest profiles and their private rows.
// Deletion is eligibility-based: this runs when someone runs it, and on new guest sign-ins.
// audit_log, model_usage, seeded profiles and seeded attempts are never touched (migration 0002).

import path from 'node:path';
import postgres from 'postgres';
import { loadLocalEnv, requireDatabaseUrl } from './migrate';

type Sql = ReturnType<typeof postgres>;

/** Runs cleanup in batches until nothing is left to delete. Returns the number of guests removed. */
export async function cleanupGuests(sql: Sql, batch = 200): Promise<number> {
  let total = 0;
  for (;;) {
    const rows = await sql<{ n: number }[]>`select cleanup_expired_guests(${batch}::int) as n`;
    const n = rows[0]?.n ?? 0;
    total += n;
    if (n < batch) return total;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  loadLocalEnv();
  const sql = postgres(requireDatabaseUrl(), { onnotice: () => {}, max: 1 });
  try {
    console.log(`Removed ${await cleanupGuests(sql)} expired guest profile(s).`);
  } catch (err) {
    console.error('Guest cleanup failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
