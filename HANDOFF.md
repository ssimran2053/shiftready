# Handoff — Wed Nov 18, 2026, late night (demo accounts are live; S4 and S5 left)

## 1. Current Objective
**Phase L5, Submission: Sim's S4 recording on the live build, then the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. This session built and released ticket **"L1.2 follow-up — Demo accounts"** (REQ-FUNC-001, documented partial): username and password accounts beside guest access. S1, S2, S3 and E6 are ticked (S2 and S3 on the new wording). S4, S5, B4, B5 and B6 are unticked.

## 2. Repository State
- Branch `main`. Pushed through `1699df8` (live). HEAD is the handoff commit, with `dce9c96` and `9b13046` under it, **local only** (a push redeploys production). Confirm with `git status -sb`.
- Branch `demo-accounts` is merged; it can be deleted.
- No uncommitted changes. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- Hosted database: migrations 0001 to 0006; `account_signup_open` true, `account_days` 60; kill switch off, daily $2, total $5 (Sim: leave as is); 7 demo accounts (6 judge, 1 Sim's test), about 13 guests.
- Local database: 0001 to 0006; signup open; kill switch on, budgets 0; six local judge accounts and three check accounts.

## 3. State of Play
- [VERIFIED on `63975db`] `pnpm tsc --noEmit` exit 0; `pnpm test` 1,382 passed, 41 files; `pnpm build` passed.
- [VERIFIED locally, `ea3824e`, dev server with `SCORING_FAKE_PROVIDER=ok`] A demo learner's fake-scored result reopened after sign-out and sign-in; a second demo educator did not see the first one's approved private huddle.
- [VERIFIED on hosted, operator connection] `Applied: 0005, 0006`; `shiftready_app` cannot execute `provision_demo_account`, the owner can; the app's connections run as `shiftready_app` (`pg_stat_activity`).
- [VERIFIED on the live site, `63975db`, browser] Existing guest cookies work with no new notice; fresh guest learner and educator; signup refused while closed; `learner1` and `educator1` signed in (Sim typed the passwords); public signup: Sim registered, signed out, signed back in.
- [VERIFIED after the push of `1699df8`] Vercel `success`; `/api/health` 200; `/login` 200.
- [VERIFIED] Counts by script: summary 1,991 of 2,000 (1,999 if a line break counts as two); built 1,489 of 1,500 (1,497). Deck 16 pages, 663,783 bytes; pages 4, 8, 9, 11 changed and viewed. Sim approved the wording.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] S4 recording and link; S5 portal submission and any personal attestation.

## 4. Modified & Key Files
- `db/migrations/0005_demo_accounts.sql` (254 lines): accounts, sessions, attempts; locked issue, change, rename; cleanup.
- `db/migrations/0006_app_role.sql` (76): `shiftready_app`, table grants, four owner-run credential functions.
- `lib/account-rules.ts` (123): client-safe rules and fixed texts. `lib/accounts.ts` (262): server-only hashing and account calls. `lib/account-routes.ts` (135): route options, cookies.
- `lib/auth.ts`: account notice 44-59; `SessionKind` 64; `loadSession` 169-207; `continueAsGuest` 250-293 (C35 revoke); `acceptNotice` 297.
- `app/api/account/{signup,signin,signout,username,password}/route.ts`.
- `components/auth/AccountForm.tsx`, `components/shared/AccountSettings.tsx`; settings pages under `/learn/settings`, `/educator/settings`; `app/globals.css` 2043 onward.
- `scripts/demo-accounts.ts`: operator provisioning of the six judge accounts.
- Tests: `tests/db/demo-accounts.test.ts`, `tests/db/app-role.test.ts`, `tests/unit/account-rules.test.ts`.
- `submission/*`: slide 11, risks and data slides, both form answers, feature status.

## 5. Active Decisions & Constraints
- **A demo account is a private guest profile with a password** (`isGuest` stays true), so a self-registered educator can never publish to the unit. `Session.kind` comes from the database.
- **Password rule (Sim): 8 to 128 characters, any two of four character types.** Demo policy; revisit for a pilot.
- **Accounts last 60 days from the last sign-in; sessions 7 days.** "60 days" is fixed text tied to `account_days`.
- **The app connects as `shiftready_app`; operator scripts use the owner role.** Every new table or function needs a grant in its migration (`app-role.test.ts` enforces tables).
- **Hosted scoring stays open** on the $5 budget; the texts say so.
- **Supabase Data API is off** (Sim, saved and reloaded). The `anon` and `authenticated` grants on 25 tables remain: revoke them before ever turning it on.
- No Supabase Auth, no RLS, no Google sign-in, no email verification, no password recovery.
- Claude does not type passwords into the live site. Paid calls, hosted changes, every push and any portal action need Sim's approval for that step.

## 6. Risks & Failing Checks
- No failing checks known.
- **The six hosted judge passwords are in a chat transcript** (the command was run from the chat). Replace them if that chat could be seen by others; the script never resets a password, so that needs a manual step.
- Not run on hosted as a demo account or under the app role: a scored hand-off and a huddle draft (paid).
- Not checked on hosted: an educator registered through the public form; rename; password change.
- `video-script.md` still describes guest-only access; the sign-in page now shows the account form.
- The texts say 1,332 tests (measured earlier on Nov 18); the suite is now 1,382.
- `shiftready.app` (Porkbun) fails TLS; no text uses it. A Vercel redirect to it briefly took the live address down on Nov 18.
- Deadline Fri Nov 20, 10:29 AM Pacific; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- A request to `/rest/v1/` without a key answers 401 whether the Data API is on or off; it proves nothing.
- GitHub has no deployment records for this repository; the Vercel dashboard needs Sim's sign-in.
- A second `next dev` in this folder conflicts with a running one: use a detached worktree with a symlinked `.env.local` and env vars passed on the command line.
- The fake scoring provider is refused under `next start`.
- Reading `.env.local` from a one-off `node -e` is denied; use a `tsx` script that calls `loadLocalEnv`.
- Earlier dead ends still hold (see Git history of this file).

## 8. Exact Next Step
Sim records S4 on the live build. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md and @HANDOFF.md. Run `git status -sb` and `pnpm vitest run`. Report the test count and the unpushed commits, then wait for my S4 video link before preparing S5."
