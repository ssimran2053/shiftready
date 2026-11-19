// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Rules and fixed texts for demo accounts.
// Client-safe: no database, no hashing, no secrets. The form and the server both import this file.
// Values approved by Sim on Nov 18, 2026 (docs/CHANGELOG.md). The username pattern is repeated in
// db/migrations/0005_demo_accounts.sql: change them together.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
/** For USERNAMES only. Passwords have no pattern: any characters, in any order (see passwordProblems). */
export const USERNAME_PATTERN = /^[A-Za-z0-9._@-]{3,20}$/;
/**
 * Password rules (Sim, Nov 18, 2026, replacing the 15-character passphrase rule): 8 to 128 characters,
 * with at least 2 of the 4 character types in any order: uppercase, lowercase, digit, special.
 * All 4 are recommended, not required. A space counts as a special character.
 */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const PASSWORD_MIN_TYPES = 2;

export type CharType = 'upper' | 'lower' | 'digit' | 'special';
/** Which of the four character types the password contains. Order and position do not matter. */
export function passwordTypes(password: string): CharType[] {
  const out: CharType[] = [];
  if (/\p{Lu}/u.test(password)) out.push('upper');
  if (/\p{Ll}/u.test(password)) out.push('lower');
  if (/\p{Nd}/u.test(password)) out.push('digit');
  if (/[^\p{L}\p{Nd}]/u.test(password)) out.push('special');
  return out;
}

/** Account session length. The account itself lasts access_limits.account_days after the last sign-in. */
export const ACCOUNT_SESSION_SECONDS = 7 * 24 * 60 * 60;
/** Sign-in attempts that have not succeeded, per window. */
export const LOGIN_WINDOW_SECONDS = 15 * 60;
export const LOGIN_LIMIT_PER_USERNAME = 10;
export const LOGIN_LIMIT_PER_ADDRESS = 30;

/**
 * A small local list. No outside breach lookup is made (a lookup would send data to another service).
 * Compared after lowercasing and removing spaces.
 */
const COMMON_PASSWORDS: readonly string[] = [
  'password1', 'password12', 'password123', 'password1234', 'password!', 'password1!', 'passw0rd', 'p@ssw0rd', 'p@ssword1',
  '12345678a', 'a12345678', '1234567a', 'abc12345', 'abc123456', 'abcd1234', '1234abcd', 'qwerty123', 'qwerty12', 'qwerty1234',
  '1q2w3e4r', '1qaz2wsx', 'q1w2e3r4', 'zaq12wsx', 'iloveyou1', 'welcome1', 'welcome123', 'admin123', 'admin1234', 'letmein1',
  'letmein123', 'monkey123', 'dragon123', 'football1', 'baseball1', 'sunshine1', 'princess1', 'trustno1', 'changeme1', 'test1234',
  'testtest1', 'guest123', 'guest1234', 'demo1234', 'shiftready1', 'shiftready123', 'nurse123', 'nurse1234', 'learner1', 'educator1',
  'passwordpassword', 'password12345678', 'password123456789', 'passwordpassword1', '123456789012345', '1234567890123456',
  '12345678901234567890', '0123456789012345', '123456789123456', '987654321098765', '111111111111111', '1111111111111111',
  '000000000000000', '0000000000000000', 'qwertyuiopasdfg', 'qwertyuiopasdfgh', 'qwertyuiopasdfghjkl', 'qwertyuiop123456',
  'qwerty1234567890', 'asdfghjklqwertyuiop', '1q2w3e4r5t6y7u8i', '1q2w3e4r5t6y7u8i9o0p', 'abcdefghijklmno', 'abcdefghijklmnop',
  'abcdefghijklmnopqrstuvwxyz', 'abc123abc123abc123', 'letmeinletmeinletmein', 'iloveyouiloveyou', 'adminadminadminadmin',
  'welcomewelcomewelcome', 'changemechangeme', 'correcthorsebatterystaple', 'thisismypassword', 'mypasswordispassword',
  'shiftreadyshiftready', 'aaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa',
];

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, '');
const oneCharRepeated = (s: string) => new Set(s).size <= 2;

export type UsernameProblem = 'length' | 'characters';
export type PasswordProblem = 'too_short' | 'too_long' | 'too_few_types' | 'common' | 'contains_username';

export function usernameProblems(username: string): UsernameProblem[] {
  const out: UsernameProblem[] = [];
  if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) out.push('length');
  if (!/^[A-Za-z0-9._@-]*$/.test(username)) out.push('characters');
  return out;
}

/** Spaces and pasted text are allowed. Any 2 of the 4 character types are enough, in any order. */
export function passwordProblems(password: string, username: string): PasswordProblem[] {
  const out: PasswordProblem[] = [];
  if (password.length < PASSWORD_MIN) out.push('too_short');
  if (password.length > PASSWORD_MAX) out.push('too_long');
  if (passwordTypes(password).length < PASSWORD_MIN_TYPES) out.push('too_few_types');
  const p = squash(password);
  if (COMMON_PASSWORDS.includes(p) || (password.length >= PASSWORD_MIN && oneCharRepeated(p))) out.push('common');
  const u = squash(username);
  if (u.length >= USERNAME_MIN && p.includes(u)) out.push('contains_username');
  return out;
}

export const USERNAME_HELP = `${USERNAME_MIN} to ${USERNAME_MAX} characters: letters, digits, and . _ - @`;
export const PASSWORD_HELP = `${PASSWORD_MIN} to ${PASSWORD_MAX} characters, with at least ${PASSWORD_MIN_TYPES} of these in any order: uppercase, lowercase, digit, special character. All four are recommended.`;

export const USERNAME_MESSAGE: Record<UsernameProblem, string> = {
  length: `Use ${USERNAME_MIN} to ${USERNAME_MAX} characters.`,
  characters: 'Use only letters, digits, and . _ - @',
};
export const PASSWORD_MESSAGE: Record<PasswordProblem, string> = {
  too_short: `Use at least ${PASSWORD_MIN} characters.`,
  too_long: `Use at most ${PASSWORD_MAX} characters.`,
  too_few_types: `Use at least ${PASSWORD_MIN_TYPES} of these: uppercase, lowercase, digit, special character.`,
  common: 'That password is too common. Choose another.',
  contains_username: 'The password must not contain the username.',
};

export const USERNAME_TAKEN = 'That username is taken. Choose another.';
export const SIGN_IN_FAILED = 'The username or password is not correct.';
export const SIGN_IN_THROTTLED = 'Too many sign-in attempts. Try again later.';
export const SIGNUP_CLOSED = 'New demo accounts are not open right now. Guest access still works.';
export const SIGNUP_LIMIT = 'Too many new profiles right now. Try again later.';
export const CURRENT_PASSWORD_WRONG = 'The current password is not correct.';
export const ACCOUNT_ONLY = 'Only a signed-in demo account can change a username or password.';

/**
 * Shown before an account is created. Wording approved by Sim, Nov 18, 2026.
 * "60 days" is fixed text describing access_limits.account_days (migration 0005): change them together
 * and bump ACCOUNT_NOTICE_VERSION in lib/auth.ts.
 */
export const ACCOUNT_TERMS: readonly string[] = [
  "Use a made-up username and a password you don't use elsewhere.",
  'We store your username and a salted password hash.',
  'There is no email recovery for a forgotten password.',
  'Your demo account expires 60 days after creation or your most recent successful sign-in.',
  'After expiry, your account and its associated work become eligible for cleanup.',
];
/** Shown beside the sign-in and create actions. Wording approved by Sim, Nov 18, 2026. */
export const SWITCH_WARNING =
  "Signing in switches this browser to your demo account. You'll lose access from this browser to work saved under your current guest sessions. That work does not transfer to the account.";
/** Planned, not built. */
export const PILOT_NOTE =
  'Demo accounts are not verified. Planned for a pilot, not in this build: Google sign-in, verified email addresses, new accounts as learners only, and educator accounts set up by an administrator.';
export const ROLE_PICKER_NOTE = 'Choosing a role here is for this demo only.';
