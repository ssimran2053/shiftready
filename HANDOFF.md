# Handoff — Wed Nov 18, 2026 (hosted guests open; production on `b76c25b` confirmed; Incognito judge flow passed; portal submission outstanding)

## 1. Current Objective
**S5, with S4, S2, S3. Hosted judge access (C02) is open as of Nov 18.** REQ-NONFUNC-026, REQ-FUNC-008; S tickets REQ-NONFUNC-022, 027, 041, 042. Open in order, each on Sim's own approval: hosted patient-id rename (C21), hosted reseed (C20), reopen guest creation, S5 checks. In parallel: Sim's recording (S4), then S2 (deck) and S3 (form answers). **B4 and B5 stay unticked; hand-off scoring and results stay Partial.** Plan file of this session: `/Users/simranpalsingh/.claude/plans/gentle-honking-music.md`.

## 2. Repository State
- Branch `main`. `origin/main` = `b76c25b` (pushed Nov 18, `6616bb3..b76c25b`, six records commits). Local is ahead by two records commits: `f32efd1` (S5 pre-check) and the mapping and Incognito commit. Confirm with `git status -sb`.
- No uncommitted changes after the handoff commit. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- **Local database** (`shiftready_test`), read back after the last browser check: kill switch on, both budgets $0, audit rows 14. Dev server stopped.
- **Hosted:** production serves `6616bb3` (Vercel deployment `3LontH9v4`). Hosted database (project ref `ojrblswdyizaucdnikln`, confirmed by Sim), read back Nov 18: patient id `synthetic-bed12` (C21 applied), kill switch on, both budgets 0, no price row, 0 audit rows. **Guest creation open since Nov 18 22:51 UTC: 168 hours, 10 per address per hour, 100 per hour.** 30 profiles, 4 guests, 14 attempts after the live check (two test guests and one test attempt from Claude's check, left to expire Nov 25). **Reseeded by Sim (C20): title "Bed 12: Patient hand-off", 4-West deterioration Alert unchanged.** Two unexpired guest profiles (expire 2026-11-24 02:14 UTC) and `access_limits.updated_at` 2026-11-17 02:15:08 UTC: observed, origin unconfirmed, left alone. Vercel's `MODEL_KILL_SWITCH` not read.

## 3. State of Play
- [VERIFIED on `d5bcbc7`, unchanged since] `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,229 passed, 30 files, 15 of 15 consecutive runs by exit status (7.4 to 7.9 s); `pnpm build` passed.
- [VERIFIED, local] C23: a guest's sixth new hand-off attempt in an hour gets 429 with the `05b` text; reuse and submit are not limited (`78b01c9`). Body cap 65,536 bytes (`5c4e041`). Notice `typed-2`, ten lines (`c755f10`). Browser: returning guest re-accepted and hit the limit; a new guest on `http://app.localhost:3000` saw and accepted the notice.
- [VERIFIED, hosted, Nov 18] Vercel maps `shiftready-mauve.vercel.app` to `6616bb3`. Signed out: `/learn` and `/educator` redirect to `/login`; both guest buttons show "Guest access is not open yet." Runtime logs: no errors.
- [VERIFIED] S1: `submission/feature-status.md` (`2d08378`), wording approved, ticked. S4 script `submission/video-script.md` approved; learner and educator paths rehearsed locally.
- [IN PROGRESS] Nothing.
- [VERIFIED, hosted, Nov 18] C21: dry run 46 + 1 + 1 rolled back with an identical read-back; apply `APPLIED: renamed`; second run `already_renamed`; internal id `7f34fad2-c6fc-4f3a-bb04-1386acb8150f` kept, old id nowhere, 20 chart lines and 1 scenario on the patient (CHANGELOG 2026-11-18, C21 hosted).
- [VERIFIED, hosted, Nov 18] C20: seed run by Sim with `DEMO_AS_OF=2026-11-19T18:00:00-08:00`; read-back equals the local seed-owned data; non-seed attempt, both guests and `access_limits` unchanged; `readUnitWarnings` returns the Alert. No deployed page opened (CHANGELOG 2026-11-18, C20 hosted).
- [VERIFIED, hosted, Nov 18] C02 reopened: fresh guest learner (neutral title, `Patient/synthetic-bed12` badge, hand-off saved, scoring paused) and fresh guest educator (4-West Alert, demo date Nov 19 6:00 PM PST) on the live site, in the app's browser pane; not a literal incognito window (CHANGELOG 2026-11-18, C02 reopened).
- [VERIFIED, hosted, Nov 18, after the redeploy, existing test sessions, not incognito] Educator demo date, Alert and the "Review evidence" drill-down; learner neutral title, badge and listed submission; database unchanged.
- [VERIFIED, Nov 18] Vercel: deployment `5ReYX6fs2HA2Tt6t7gbbSSdKfwgo` is Production (Current) on `shiftready-mauve.vercel.app`, source `main` at `b76c25b`.
- [VERIFIED, hosted, Nov 18, Chrome Incognito] Judge flow: new guest learner (`typed-2` notice, neutral title, `synthetic-bed12` badge, locked submission, scoring-paused message) and new guest educator (demo date, 4-West Alert, "Review evidence" drill-down). The educator ran in the learner's Incognito session, not a separate window. Hosted now: 32 profiles, 6 guests, 15 attempts, 0 audit rows (CHANGELOG 2026-11-18, mapping and Incognito).
- [BLOCKED on Sim] The portal submission and its confirmation (S5 unticked); reading Vercel's `DEMO_AS_OF` and `MODEL_KILL_SWITCH`; the recording and its runtime (S4 unticked); the rest of B4 Part B (not authorized); the token count before quota; pushing the local records commits.
- [NOT STARTED] S2, S3; E6; B6.

## 4. Modified & Key Files
- `lib/attempts.ts`: `MAX_NEW_HANDOFF_ATTEMPTS_PER_HOUR`, `startAttempt` (per-learner lock, reuse first, guest count).
- `lib/api.ts`: `MAX_BODY_BYTES`, `readBody` (bounded stream read before authentication).
- `lib/auth.ts`: `NOTICE_VERSION` `typed-2`, `NOTICE_LINES`.
- `vitest.config.ts`: projects `unit` and `db`; database files run one at a time (C33).
- `tests/db/attempts.test.ts`, `tests/unit/api.test.ts`, `tests/unit/auth.test.ts`: the new cases.
- `submission/feature-status.md`, `submission/video-script.md`.
- `docs/CHANGELOG.md` (2026-11-18: S1 and S4; judge access), `docs/KNOWN_ISSUES.md` (C02, C23, C33).

## 5. Active Decisions & Constraints
- **D2, D3, D10 (Sim, Nov 18):** eligible for cleanup at the 168-hour expiry; cleanup only when a new guest is created or by `pnpm guests:cleanup`; run it at the end of judging. **D4 stays open.**
- **Notice:** "seven days" and "currently paused" are fixed text; if the session length or hosted scoring changes, change the text and bump the version.
- **C23:** five new attempts per guest per rolling hour, a demo limit; guests only.
- **Huddle wording for the deck and form (Sim, Nov 18):** "Educators can review the evidence behind an Alert. Huddle drafting and approval are planned." E6 is Planned and unbuilt; the live drill-down says "Huddle drafting is not available yet."
- **Status wording:** scoring and results Partial; 9.46 s belongs to the original Nov 18 scoring run only, one observation.
- **Video:** local footage, Sim alone; educator segment in Chrome, learner segment in the original results pane; the caption carries the potassium cue and the 3 and 1 report split (not on screen).
- **Reopen values:** 168 hours, 10 per address per hour, 100 overall; kill switch on, budgets $0.
- Paid calls, hosted changes and every push need Sim's approval for that step. Commit format `CLAUDE.md` §9; stage files by name; gate commits on real exit status.

## 6. Risks & Failing Checks
- No failing checks known.
- The original results-pane guest is still on `typed-1`: Sim accepts the notice there once before recording. If that cookie is lost, the Nov 18 result cannot be opened (fallback is Sim's choice).
- Sim's Chrome holds valid hosted learner and educator sessions; closed creation does not end them. Neither accepted `typed-2`.
- Hosted guest creation is open to anyone with the URL until Sim closes it; scoring is closed, so the cost exposure is database rows only (limits 10 per address and 100 overall per hour, five new attempts per guest per hour). Close it and run `pnpm guests:cleanup` at the end of judging.
- No CI workflow runs the tests; the new scheduling makes the full run about 7.7 s.
- First sign-in on a production build was not checked in a browser. Prompt loading on Vercel is still open. Hosted scoring closed, so no judge can open a results page.
- Deadline Fri Nov 20, 10:29 AM PT; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- Chaining a commit after a filtered test command: the filter's status hid a failing test. Use the test's own exit status.
- Shrinking one test file's pool to cure the connection-capacity failure: it only lowered the rate. The fix was file scheduling.
- `http://127.0.0.1:3000` as an isolated dev origin: Next.js blocks its dev scripts there. Use `http://app.localhost:3000`.
- Treating "Continue as Guest" in Sim's Chrome as a fresh guest: existing sessions are reused, locally and hosted.
- Carried over: `psql` through a shell variable in zsh; `.ts` scratch scripts with top-level `await`; checking Vercel prompt packaging with bounds unset; reading `.env.local`; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim's recording (S4), then S2 (deck) and S3 (form answers), then Sim submits on the portal and saves the confirmation (S5). The live judge flow is already checked in Incognito. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and KNOWN_ISSUES C02, C20, C21. Verify `git status -sb` and run `pnpm vitest run`. Then plan S5, S2 and S3 in Plan Mode and wait for my approval of each step."
