# Handoff — Sun Nov 15, 2026 (A3, A4 and C21 closed; pushed; A5 next)

## 1. Current Objective
**A5**, typed hand-off attempt, submit, lock (REQ-FUNC-018, 019, 020, 021, 023, 024, 037; `app/api/attempts/`, `components/handoff/`; depends on A3 and A4, both done). Verify: `pnpm vitest run tests/unit/attempts.test.ts`.

L3 order from the Deps column: A5 → B1 → B2 → B3 → B4 → B5.

## 2. Repository State
- Branch `main`. Last code commit `cdda43d`; HEAD is this handoff commit. **Pushed to `origin/main` on Nov 15 at Sim's request.** Confirm with `git status -sb` (expect no "ahead").
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app` deploys from `main`, so it now builds A3 and A4. Hosted guest creation is 0 and 0, so no visitor can sign in; kill switch on; no Anthropic key.
- **Hosted database: still the old patient id `synthea-bed12` and the old scenario title.** Not touched (C21, C20).
- Local database: seeded, patient id `synthetic-bed12`, neutral title; guest limits open; local test guests exist.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit`: exit 0, on `a175943`.
- [VERIFIED] `pnpm vitest run`: 686 passed, 21 files, on `a175943`.
- [VERIFIED] `pnpm build`: passed with `/learn/scenarios/[id]`, on `a175943`.
- [VERIFIED] `pnpm vitest run tests/db/seed-legacy-guard.test.ts`: 13 passed, on `cdda43d`. `tests/db/rename-patient-id.test.ts`: 21 passed, on `98b06a0`.
- [VERIFIED] Browser, local dev server, guest learner, on `98b06a0`: list and chart read "Bed 12: Patient hand-off"; lines #1 to #20; Line #1 badge `FHIR R4 Patient/synthetic-bed12`; no "synthea" and no descriptive title in the served pages.
- [VERIFIED] Subagent spec review: A4 twice, A3 once (on `6512c98`). Not repeated for the content decisions or C21.
- [BLOCKED] Nov 15 public-access gate (today): needs D2, D3, D10 and the hosted steps in §5, then Sim reopens hosted guests. Model calls: D7-D9 and an Anthropic key with a cap.

## 4. Modified & Key Files
- `lib/scenarios.ts:62-117`: `listScenarios`, `readScenarioChart`; what a learner may read before submitting.
- `app/(learner)/learn/page.tsx`, `app/(learner)/learn/scenarios/[id]/page.tsx`: A5's panel replaces the "Hand-off" section of the second.
- `components/chart/ChartView.tsx`, `components/learner/ScenarioList.tsx`, `components/learner/labels.ts`.
- `scripts/rename-patient-id.ts:96`: `renamePatientId`. `scripts/synthea-to-chart.ts:174-220`: `LEGACY_PATIENT_IDS`, `assertNoLegacyPatient`. `scripts/seed.ts:201`: the guard call.
- `content/scenarios/bed12.scenario.json`: neutral `title`; `secrets.scriptJson.resultsTitle`.
- `lib/normalize.ts:1-49`, `:219-263`. `lib/auth.ts:222-240`: `attemptOwner`, `getOwnedAttempt`.
- Tests: `tests/db/scenarios.test.ts` (`FORBIDDEN` markers, `*_KEYS`), `tests/unit/learner-pages.test.ts`, `tests/db/seed-legacy-guard.test.ts`.

## 5. Active Decisions & Constraints
- **C21 and C20, hosted database, a separately reviewed step, in this order, before hosted guests are reopened:** (1) `pnpm tsx --env-file=.env.hosted scripts/rename-patient-id.ts --from synthea-bed12 --to synthetic-bed12` (dry run; expect 46, 1, 1); (2) the same with `--apply`; (3) hosted reseed with the same `DEMO_AS_OF` (C07). Until then the live learner pages would show the old title and a "synthea" badge to anyone who could sign in. The seed refuses a database with the old id. The guard is read-only by Sim's rule: no automatic rename, deletion or merge.
- **C19, attempt-first:** nothing from `scenario_secrets`, the key, `scenario_json`, attempts or feedback reaches the browser before `submitted`. A field added to `lib/scenarios.ts` needs an allowlist entry and a marker.
- **C20, title:** before submission the scenario is "Bed 12: Patient hand-off" in text, metadata, labels and page data. The descriptive title is only in `scenario_secrets.script_json.resultsTitle`; B5 may return it for a submitted attempt owned by the caller. `scenario_json` holds no finding word.
- **C18:** a learner sees only their own attempts; seeded and other learners' attempts exist.
- **A5:** guest POSTs need `guestMutation`, and the `owner` rule still applies. Voice is cut: typed only, no audio. Ask before returning cue hashes from `POST /api/attempts`.
- **C15:** `normalize` is not idempotent (Sim); normalize original text once. **C16:** plain `cant`, `wont` kept. **C13:** B3 maps matches back to the original text; B1 compares numbers as whole tokens.
- **Partial:** F011 until A5, B4, B5. F012: say "Vitals and blood-pressure trend". Line #11 stays "Sinus tachycardia with new PVCs"; SRS §6.2 is Sim's to reconcile. **C17:** `GET /api/scenarios` deferred.
- Hosted `DATABASE_URL` stays on port 5432 (C10). Every route uses `withApi`; every server page `requirePageSession`; model calls only through `runModelAction`.
- Open: D2, D3, D4, D7-D11. Commit format `CLAUDE.md` §9. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks. Not tried in a browser: an unapproved scenario id, an educator-only cookie. The new learner pages have not been exercised on Vercel (no guest can sign in).
- Reopening hosted guests before the §5 steps would show the descriptive title to learners.
- Schedule: scoring gate is Mon Nov 16, and A5, B1 to B4 are all still to do; freeze Tue Nov 17; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- Making `normalize` idempotent, or expanding plain `cant`/`wont` without a context rule: rejected by Sim.
- The descriptive title in `scenario_json`: an A2 test rightly forbids finding words there.
- A leak test that searches for real key text; use planted markers.
- The rename as a file in `db/migrations/`: it would run before the content changes. A guard only inside `writeChart`: the seed writes units and profiles first.
- Editing `docs/03_SRS.md` or `docs/06a_*`: on the Edit deny list; prepare a patch for Sim.
- A named export other than route config in a `page.tsx` breaks the build.
- In Edit and Write, a `\u` escape is stored as the raw character. A Write is refused when the file changed on disk since the last Read: check the result before committing. Never write a commit id into a record before the commit exists.
- Supabase transaction pooler (6543). The Bash hook blocks heredocs with SQL writes. Do not read `.env.local` or `.env.hosted*`. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A5 in Plan Mode and wait for my approval."
