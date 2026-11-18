# Handoff — Wed Nov 18, 2026 (judge access open and checked live; S2, S3, S4 and the portal submission left)

## 1. Current Objective
**Phase L5, Submission: S3 (form answers) and S2 (deck), then Sim's S4 recording and the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. Hosted judge access (KNOWN_ISSUES C02; REQ-NONFUNC-026, REQ-FUNC-008) is open since Nov 18. **B4 and B5 stay unticked; hand-off scoring and results stay Partial. E6 (huddle) is Planned and unbuilt.**

## 2. Repository State
- Branch `main`. `origin/main` = `b76c25b` (pushed Nov 18, `6616bb3..b76c25b`, records only). Local is ahead by records commits only: `f32efd1`, `4ade06e`, `e307d5c`, and this handoff commit. Confirm with `git status -sb`.
- No uncommitted changes after the handoff commit. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- **Hosted database** (Supabase project ref `ojrblswdyizaucdnikln`, session pooler 5432), last read Nov 18 about 23:14 UTC: patient `synthetic-bed12`; scenario title "Bed 12: Patient hand-off"; guest creation open (168 hours, 10 per address per hour, 100 per hour); kill switch on, both budgets 0, no price row; 32 profiles, 6 guests, 15 attempts, 0 audit rows.
- **Production:** Vercel deployment `5ReYX6fs2HA2Tt6t7gbbSSdKfwgo`, Production (Current) on `shiftready-mauve.vercel.app`, source `b76c25b` (app code as `6616bb3`).
- **Local database** (`shiftready_test`): not changed in this session; its settings were not re-read. Dev server not started.

## 3. State of Play
- [VERIFIED on `e307d5c`] `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,229 passed, 30 files; `pnpm build` passed.
- [VERIFIED, hosted, Nov 18; records `85a5fb2`] C21: `scripts/rename-patient-id.ts` dry run 46 + 1 + 1, then `--apply`, then `already_renamed`; internal patient id kept, old id nowhere.
- [VERIFIED, hosted, Nov 18; records `03e92c1`] C20: Sim ran `DEMO_AS_OF=2026-11-19T18:00:00-08:00 pnpm tsx --env-file=.env.hosted scripts/seed.ts`; read-back equals local seed-owned data; 4-West deterioration Alert unchanged.
- [VERIFIED, hosted, Nov 18; records `b76c25b`] C02 reopened by one guarded `update access_limits`; nothing else changed.
- [VERIFIED, live site, Nov 18; records `4ade06e`] Judge flow in Chrome Incognito: guest learner (`typed-2` notice, neutral title, badge `FHIR R4 Patient/synthetic-bed12`, locked submission, "Scoring is paused for this demo") and guest educator (demo date Nov 19 6:00 PM PST, 4-West Alert, "Review evidence" drill-down). The educator ran in the learner's Incognito session, not a separate window.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] S4 recording and runtime; the portal submission and its confirmation (S5 unticked); pushing the local records commits; the rest of B4 Part B (not authorized); D4.
- [NOT STARTED] S2, S3; E6; B6.

## 4. Modified & Key Files
- `submission/feature-status.md`, `submission/video-script.md`: approved S1 and S4 wording; the source for S2 and S3 claims.
- `submission/backtest/`: back-test reports (the 10-seed mean is the deck headline).
- `docs/CHANGELOG.md` (2026-11-18 entries: C21 hosted, C20 hosted, C02 reopened, push and S5 pre-check, mapping and Incognito), `docs/KNOWN_ISSUES.md` (C02, C20, C21).
- `scripts/rename-patient-id.ts`, `scripts/seed.ts`: the hosted tools used today; unchanged.
- No code file changed in this session.

## 5. Active Decisions & Constraints
- **Huddle wording for the deck and form (Sim, Nov 18):** "Educators can review the evidence behind an Alert. Huddle drafting and approval are planned."
- **Status wording:** scoring and results Partial; 9.46 s belongs to the original Nov 18 scoring run only, one observation. Hosted scoring is closed, so no judge can open a results page.
- **Guests (D2, D3, D10):** cleanup-eligible at the 168-hour expiry; cleanup only on new guest creation or `pnpm guests:cleanup`. **At the end of judging: close guest creation and run the cleanup.** D4 stays open.
- **Notice `typed-2`:** "seven days" and "currently paused" are fixed text; change the text and bump the version if either changes.
- **Video:** local footage, Sim alone; educator segment in Chrome, learner segment in the original results pane; captions carry the potassium cue and the 3 and 1 report split.
- Paid calls, hosted changes and every push need Sim's approval for that step. Commit format `CLAUDE.md` §9; stage files by name; gate commits on real exit status.

## 6. Risks & Failing Checks
- No failing checks known.
- Guest creation is open to anyone with the URL; exposure is database rows only (10 per address and 100 overall per hour; five new attempts per guest per hour).
- The original local results-pane guest is still on `typed-1`: Sim accepts the notice there once before recording. If that cookie is lost, the Nov 18 result cannot be opened.
- Sim's two hosted Chrome guests (expire Nov 24 02:14 UTC) are still on `typed-1`; Claude never accepted for them. Four test guests and two test attempts from Claude's checks expire Nov 25.
- Not read: Vercel's `MODEL_KILL_SWITCH` and `DEMO_AS_OF` (the live Alert shows the date matches). Not checked on hosted: the 429 attempt limit, sign-in limits, runtime logs after reopening.
- No CI workflow runs the tests. Prompt loading on Vercel is still open.
- Deadline Fri Nov 20, 10:29 AM PT; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- Claude's Chrome tools cannot open or close Incognito windows; they reach Incognito only after Sim opens one and clicks the extension there. An Incognito session survived two "close all and reopen" tries (cause unknown).
- The app's browser pane is not signed in to Vercel; read Vercel pages in Sim's Chrome.
- A hash comparison across databases without `set local time zone 'UTC'`: timestamps render differently and give false differences.
- Chaining a commit after a filtered test command hid a failing test. Use the test's own exit status.
- `http://127.0.0.1:3000` as an isolated dev origin: use `http://app.localhost:3000`.
- Carried over: `psql` through a shell variable in zsh; `.ts` scratch scripts with top-level `await`; reading `.env.local`; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Draft `submission/form-answers.md` (S3) from `submission/feature-status.md`, with character counts, then the deck (S2). Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and @submission/feature-status.md. Verify `git status -sb` and run `pnpm vitest run`. Then plan S3 and S2 in Plan Mode and wait for my approval."
