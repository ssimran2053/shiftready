# Handoff — Sun Nov 15, 2026 (A3 and A4 closed, A5 next)

## 1. Current Objective
**A5**, typed hand-off attempt, submit, lock (REQ-FUNC-018, 019, 020, 021, 023, 024, 037; `app/api/attempts/`, `components/handoff/`; depends on A3 and A4, both done). Verify: `pnpm vitest run tests/unit/attempts.test.ts`.

L3 order from the Deps column: A5 → B1 → B2 → B3 → B4 → B5.

## 2. Repository State
- Branch `main`, HEAD is a records commit; the last code commit is `cdda43d`. `origin/main` = `d15985c`; **24 local commits, none pushed**. Check with `git log --oneline origin/main..HEAD`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app` runs `d15985c` (no A3, no A4). Hosted guest creation 0 and 0, session hours null, kill switch on, no Anthropic key.
- Local database: seeded; guest limits open (100, 10, 168 h); kill switch on; one or more local test guests exist.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit`: exit 0, on `cdda43d`.
- [VERIFIED] `pnpm vitest run`: 686 passed, 21 files, on `cdda43d`.
- [VERIFIED] `pnpm vitest run tests/db/seed-legacy-guard.test.ts`: 13 passed, on `cdda43d`.
- [VERIFIED] `pnpm vitest run tests/db/rename-patient-id.test.ts`: 21 passed, on `98b06a0`. Local database renamed in place and reseeded: one patient, same internal id, old id nowhere.
- [VERIFIED] `pnpm vitest run tests/db/scenarios.test.ts tests/unit/learner-pages.test.ts`: 75 passed, on `98b06a0`.
- [VERIFIED] `pnpm build`: passed with `/learn/scenarios/[id]`, on `cdda43d`.
- [VERIFIED] Browser, local dev server, guest learner, on `cf75cd4`: list and chart read "Bed 12: Patient hand-off"; served HTML and serialized page data hold no descriptive title.
- [VERIFIED] Browser, local dev server, guest learner, on `200842a`: `/learn` shows the banner and the Bed 12 card; chart shows lines #1 to #20 and 14 badges; random and malformed ids 404; no scroll at 375 px.
- [VERIFIED] Subagent spec review of A3 on `6512c98`; the one confirmed gap (banner missing on the list) fixed in `200842a`. A4 reviewed twice earlier.
- [BLOCKED] Nov 15 public-access gate (today): needs D2, D3, D10, then Sim reopens hosted guests. Model calls: D7-D9 and an Anthropic key with a cap. The hosted database still needs the C21 rename and the reseed.

## 4. Modified & Key Files
- `lib/scenarios.ts:62-117`: `listScenarios`, `readScenarioChart`; `:1-11` the rule on what may be read.
- `app/(learner)/learn/page.tsx`, `app/(learner)/learn/scenarios/[id]/page.tsx`: guarded server pages. A5's panel replaces the "Hand-off" section of the second.
- `components/chart/ChartView.tsx`, `components/learner/ScenarioList.tsx`, `components/learner/labels.ts` (wording).
- `tests/db/scenarios.test.ts`: `FORBIDDEN` markers and the `*_KEYS` allowlists. `tests/unit/learner-pages.test.ts`.
- `lib/normalize.ts:1-49`, `:219-263`. `lib/auth.ts:222-240`: `attemptOwner`, `getOwnedAttempt`. `lib/api.ts`: `withApi`, `guestMutation`.

## 5. Active Decisions & Constraints
- **C19, attempt-first:** nothing from `scenario_secrets`, the key, `scenario_json`, attempts or feedback reaches the browser before `submitted`. A field added to `lib/scenarios.ts` needs an allowlist entry and a marker in its test. No chart line is highlighted before submission.
- **C18:** a learner sees only their own attempts; 12 seeded attempts and other learners' rows already exist.
- **A5:** guest POSTs are refused unless the route declares `guestMutation`, and the `owner` rule still applies. Voice is cut, so F023 and F024 reduce to "typed only, no audio". Salted cue hashes (SDD §6.3) belong to the cut voice call; ask before returning any from `POST /api/attempts`.
- **C15:** `normalize` is not idempotent (Sim). Normalize original text once; never normalize a result. **C16:** plain `cant`, `wont` are kept. **C13:** B3 maps matches back to the original text; B1 compares numbers as whole tokens.
- **C17:** `GET /api/scenarios` is deferred. **F011 is partial** until A5, B4, B5. **F012 is partial**: say "Vitals and blood-pressure trend", never "vitals trends".
- **C20, title:** before submission the scenario is "Bed 12: Patient hand-off" everywhere (visible text, metadata, labels, page data). The descriptive title is only in `scenario_secrets.script_json.resultsTitle`; B5 may return it for a submitted attempt owned by the caller. `scenario_json` must hold no finding word. **The hosted database still has the old title: reseed it before deploying A3.**
- **Line #11** stays "Sinus tachycardia with new PVCs" (Sim); SRS §6.2 is Sim's to reconcile. Do not edit `content/` beyond a recorded decision.
- **C21, patient id:** Bed 12 is `synthetic-bed12` in the specs, content, tests and the local database (renamed in place, nothing deleted). **The hosted database still has `synthea-bed12` and the old title.** Before deploying A3, as a reviewed step: `pnpm tsx --env-file=.env.hosted scripts/rename-patient-id.ts --from synthea-bed12 --to synthetic-bed12` (dry run), then `--apply`, then the hosted reseed. **Rename before seeding.** The seed and `writeChart` now refuse a database that still holds the old id (`assertNoLegacyPatient`, read-only by Sim's rule: no automatic rename, deletion or merge) and print these steps.
- Hosted `DATABASE_URL` stays on port 5432 (C10). Hosted scripts: `pnpm tsx --env-file=.env.hosted scripts/<name>.ts`. `DEMO_AS_OF` on Vercel must equal the seed's (C07).
- Every route uses `withApi`; every server page `requirePageSession`; model calls only through `runModelAction`.
- Open: D2, D3, D4, D7-D11. Commit format `CLAUDE.md` §9. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks. Not tried in a browser: an unapproved scenario id, an educator-only cookie. Nothing after `d15985c` has run on Vercel.
- Schedule: scoring gate is Mon Nov 16 and A5, B1-B4 are all still to do; freeze Tue Nov 17; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- Making `normalize` idempotent, or expanding plain `cant`/`wont` without a context rule: rejected by Sim.
- A leak test that searches for real key text: real chart text shares words with it. Use planted markers.
- A named export other than route config in a `page.tsx` breaks the build; put constants in `components/`.
- In Edit and Write, a `\u` escape is stored as the raw character. Never write a commit id into a record before the commit exists.
- A `%`-based linear congruential generator in JS barely varies; use `seeded` in `tests/unit/normalize.test.ts`.
- Supabase transaction pooler (6543) with `postgres` 4.1.0. The Bash hook blocks heredocs with SQL writes. `postgres` 4.1.0 has no `sql.array()`. Do not read `.env.local` or `.env.hosted*`. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A5 in Plan Mode and wait for my approval."
