// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). The client-safe rules, and that the
// browser form cannot reach the server-only module.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACCOUNT_TERMS, PASSWORD_MAX, PASSWORD_MIN, PILOT_NOTE, SWITCH_WARNING, USERNAME_PATTERN, passwordProblems, passwordTypes, usernameProblems } from '@/lib/account-rules';
import { ACCOUNT_NOTICE_LINES, NOTICE_LINES, NOTICE_VERSION, noticeLinesFor, sessionKind } from '@/lib/auth';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

describe('demo account rules', () => {
  it('username: 3 to 20 of letters, digits, . _ - @', () => {
    for (const ok of ['abc', 'Judge.One', 'a_b-c', 'made@up.example', 'x'.repeat(20)]) expect(usernameProblems(ok), ok).toEqual([]);
    expect(usernameProblems('ab')).toEqual(['length']);
    expect(usernameProblems('x'.repeat(21))).toEqual(['length']);
    expect(usernameProblems('has space')).toEqual(['characters']);
    expect(usernameProblems('émile')).toEqual(['characters']);
    for (const u of ['abc', 'has space', 'ab']) expect(USERNAME_PATTERN.test(u)).toBe(usernameProblems(u).length === 0);
  });

  it('password: 8 to 128 characters with any 2 of the 4 types, in any order', () => {
    expect(PASSWORD_MIN).toBe(8);
    expect(PASSWORD_MAX).toBe(128);
    expect(passwordTypes('aB3$')).toEqual(['upper', 'lower', 'digit', 'special']);
    expect(passwordTypes('$3Ba')).toEqual(['upper', 'lower', 'digit', 'special']);
    expect(passwordTypes('a b')).toEqual(['lower', 'special']);
    // Two types are enough, whichever two and wherever they sit.
    for (const ok of ['7seven77', 'seven777', 'sev7en77', 'UPPERlow', '!?#$ABCD', '1234!!!!', 'two words', 'Xy9$mixed']) expect(passwordProblems(ok, 'someone'), ok).toEqual([]);
    expect(passwordProblems('lowercase', 'someone')).toEqual(['too_few_types']);
    expect(passwordProblems('12345678', 'someone')).toEqual(['too_few_types']);
    expect(passwordProblems('Ab3$', 'someone')).toEqual(['too_short']);
    expect(passwordProblems(`Aa1!${'x'.repeat(125)}`, 'someone')).toEqual(['too_long']);
    expect(passwordProblems('Password123', 'someone')).toEqual(['common']);
    expect(passwordProblems('Pass word 123', 'someone')).toEqual(['common']);
    expect(passwordProblems('aaaa1111', 'someone')).toEqual(['common']);
    // Two different characters repeated count as too common, whatever their types.
    expect(passwordProblems('!!!!AAAA', 'someone')).toEqual(['common']);
    expect(passwordProblems('Judge1 is here', 'judge1')).toEqual(['contains_username']);
  });

  it('the texts shown before creation say what is stored, that there is no recovery, and the 60 days', () => {
    const t = ACCOUNT_TERMS.join(' ');
    expect(t).toContain('salted password hash');
    expect(t).toContain('no email recovery');
    expect(t).toContain('60 days');
    expect(SWITCH_WARNING).toContain('does not transfer');
    expect(PILOT_NOTE).toMatch(/Planned for a pilot, not in this build/);
  });

  it('the account notice keeps the shared disclosures and leaves the guest notice unchanged', () => {
    expect(NOTICE_VERSION).toBe('typed-4');
    expect(NOTICE_LINES).toHaveLength(11);
    for (const i of [0, 1, 2, 3, 5, 6]) expect(ACCOUNT_NOTICE_LINES).toContain(NOTICE_LINES[i]);
    for (const t of ACCOUNT_TERMS) expect(ACCOUNT_NOTICE_LINES).toContain(t);
    const text = ACCOUNT_NOTICE_LINES.join(' ');
    expect(text).not.toMatch(/guest profile|seven days|as a guest/);
    expect(text).toContain('audit records');
    expect(noticeLinesFor({ isGuest: true, kind: 'demo_account' })).toBe(ACCOUNT_NOTICE_LINES);
    expect(noticeLinesFor({ isGuest: true })).toBe(NOTICE_LINES);
    expect(sessionKind({ isGuest: true })).toBe('guest');
    expect(sessionKind({ isGuest: false })).toBe('member');
  });

  it('client components import the rules, never the server-only account module or the database', () => {
    for (const f of ['components/auth/AccountForm.tsx', 'components/shared/AccountSettings.tsx']) {
      const s = read(f);
      expect(s, f).toMatch(/^'use client';/);
      expect(s, f).toContain("from '@/lib/account-rules'");
      expect(s, f).not.toMatch(/@\/lib\/(accounts|account-routes|db|auth)'/);
      expect(s, f).not.toMatch(/localStorage|sessionStorage/);
    }
    expect(read('lib/account-rules.ts')).not.toMatch(/node:crypto|@\/lib\/db|postgres/);
  });

  it('the operator function is named only by the operator script and the migration', () => {
    for (const f of ['lib/accounts.ts', 'lib/account-routes.ts', 'lib/auth.ts', 'lib/api.ts']) expect(read(f), f).not.toContain('provision_demo_account');
    expect(read('scripts/demo-accounts.ts')).toContain('provision_demo_account');
  });

  it('the sign-in page keeps both guest buttons and shows the account form', () => {
    const s = read('app/(auth)/login/page.tsx');
    expect(s).toContain('Continue as Guest — Learner');
    expect(s).toContain('Continue as Guest — Educator');
    expect(s).toContain('<AccountForm />');
  });

  it('a refused guest sign-in points to the demo account and does not stay in the address (L1.2 follow-up)', () => {
    const s = read('app/(auth)/login/page.tsx');
    expect(s).toContain("guest_limit: 'Too many guest sign-ins right now. Try again later, or sign in with a demo account below.'");
    // The address is cleared only when a message is shown, and the message itself stays on screen.
    expect(s).toContain('{message ? <ClearLoginError /> : null}');
    const c = read('components/auth/ClearLoginError.tsx');
    expect(c.startsWith("'use client';")).toBe(true);
    expect(c).toContain("window.history.replaceState(null, '', window.location.pathname)");
    expect(c).toContain("has('error')");
    expect(c).not.toMatch(/fetch\(|document\.cookie|localStorage/);
  });
});
