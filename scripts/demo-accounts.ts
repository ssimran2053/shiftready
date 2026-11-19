// pnpm demo:accounts — ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). OPERATOR ONLY.
// Creates the six judge accounts (learner1-3, educator1-3) through provision_demo_account, which works while
// public signup is closed. Each new password is generated here and printed ONCE to this terminal; only its
// salted hash is stored. Nothing is written to a file. Keep the output out of Git, logs and public materials,
// and give each pair to one judge.
//
// A rerun never resets a password: an existing operator-made account is reported as "exists". A reserved
// name held by any other profile is reported as a COLLISION and must not be handed out.
// OPEN HOSTED DECISION (migration 0005): this script and the app share one database role today.

import { randomInt } from 'node:crypto';
import path from 'node:path';
import postgres from 'postgres';
import { passwordProblems } from '../lib/account-rules';
import { hashPassword, type HashCost } from '../lib/accounts';
import { loadLocalEnv, requireDatabaseUrl } from './migrate';

type Sql = ReturnType<typeof postgres>;
type Role = 'learner' | 'educator';
export const JUDGE_ACCOUNTS: readonly { username: string; role: Role }[] = [
  { username: 'learner1', role: 'learner' },
  { username: 'learner2', role: 'learner' },
  { username: 'learner3', role: 'learner' },
  { username: 'educator1', role: 'educator' },
  { username: 'educator2', role: 'educator' },
  { username: 'educator3', role: 'educator' },
];

// No look-alike characters (0/O, 1/l/I), so a judge can type it from a page.
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const DIGIT = '23456789';
const pick = (set: string, n: number) => Array.from({ length: n }, () => set[randomInt(set.length)]).join('');

/** Four groups joined by hyphens, e.g. Kqmz-7h4p-Xw9r-tb3n: all four character types, about 90 bits. */
export function generatePassword(username: string): string {
  for (;;) {
    const p = [pick(UPPER, 1) + pick(LOWER, 3), pick(LOWER + DIGIT, 3) + pick(DIGIT, 1), pick(UPPER, 1) + pick(LOWER + DIGIT, 3), pick(LOWER + DIGIT, 4)].join('-');
    if (passwordProblems(p, username).length === 0) return p;
  }
}

export type ProvisionResult =
  | { username: string; role: Role; status: 'created'; password: string }
  | { username: string; role: Role; status: 'exists' }
  | { username: string; role: Role; status: 'collision'; detail: string };

/** Never changes an existing account. A password is returned only for an account created in this call. */
export async function provisionJudgeAccounts(sql: Sql, cost?: HashCost, accounts = JUDGE_ACCOUNTS): Promise<ProvisionResult[]> {
  const out: ProvisionResult[] = [];
  for (const a of accounts) {
    const found = async () =>
      (await sql<{ role: string; addr_hash: string }[]>`
        select p.role, g.addr_hash from demo_accounts d
          join profiles p on p.id = d.profile_id join guest_profiles g on g.profile_id = d.profile_id
         where d.username_key = ${a.username.toLowerCase()}`)[0];
    const classify = (row: { role: string; addr_hash: string }): ProvisionResult =>
      row.addr_hash === 'operator' && row.role === a.role
        ? { ...a, status: 'exists' }
        : { ...a, status: 'collision', detail: row.addr_hash === 'operator' ? `operator-made, but with the role ${row.role}` : 'registered through public signup' };
    const existing = await found();
    if (existing) {
      out.push(classify(existing));
      continue;
    }
    const password = generatePassword(a.username);
    const hash = await hashPassword(password, cost);
    try {
      await sql`select profile_id from provision_demo_account(${a.role}::user_role, ${a.username}, ${hash})`;
      out.push({ ...a, status: 'created', password });
    } catch (err) {
      if (!(err instanceof Error) || !err.message.includes('username_taken')) throw err;
      // Someone took the name between the check and the insert. The generated password is discarded.
      const row = await found();
      out.push(row ? classify(row) : { ...a, status: 'collision', detail: 'taken during provisioning' });
    }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  loadLocalEnv();
  const sql = postgres(requireDatabaseUrl(), { onnotice: () => {}, max: 1 });
  try {
    const results = await provisionJudgeAccounts(sql);
    for (const r of results) {
      if (r.status === 'created') console.log(`created    ${r.username.padEnd(10)} ${r.role.padEnd(8)} password: ${r.password}`);
      else if (r.status === 'exists') console.log(`exists     ${r.username.padEnd(10)} ${r.role.padEnd(8)} password unchanged (not shown; it was printed when the account was created)`);
      else console.log(`COLLISION  ${r.username.padEnd(10)} ${r.role.padEnd(8)} ${r.detail}. Do NOT hand this name out.`);
    }
    if (results.some((r) => r.status === 'created')) console.log('\nPasswords are shown once and are not stored. Keep them out of Git, logs and public materials.');
    if (results.some((r) => r.status === 'collision')) process.exitCode = 2;
  } catch (err) {
    console.error('Provisioning failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
