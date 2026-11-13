# Handoff — Fri Nov 13, 2026 (after A2)

## 1. Current Objective
A2 (seed script; REQ-FUNC-005, 010, 117) is **done**. Next ticket: **L1.2**, guest auth: "Continue as Guest — Learner" and "— Educator", signed cookie, role and unit guard; API wrapper with audit row and rate limit. Reqs: REQ-FUNC-001, 008, 113, 115, REQ-NONFUNC-026. File boundary: `lib/auth.ts`, `lib/api.ts`, `lib/audit.ts`, `lib/rate-limit.ts`, `app/(auth)/`. Deps: L1.1 ✓.

## 2. Repository State
- Branch `main`. `origin/main` = `914d86d`, which holds `2254f8f` (`DEMO_AS_OF`), `8ebfe22` (`writeChart`), `6739c0e` (A2) and the A2 records. The handoff commit after `914d86d` changes only `PROJECT_STATE.md` and this file and is local, not pushed.
- No uncommitted project changes. Untracked junk, not part of the project: `.DS_Store`, `db/.DS_Store`, `lib/.DS_Store`, `.idea/`, `.claude/settings.local.json`.

## 3. State of Play
- [VERIFIED] `pnpm vitest run tests/db/seed.test.ts` → 16/16 on `6739c0e` (local Postgres, throwaway schema).
- [VERIFIED] `pnpm vitest run` → 117/117 and `pnpm tsc --noEmit` → exit 0 on `6739c0e`.
- [VERIFIED] `pnpm db:migrate && pnpm seed`, then `pnpm seed` again, on the local DB: both runs give 2 units, 26 profiles, 20 chart lines, 11 key items, 12 seeded attempts, 25 incident reports for 4-West and 17 for 3 North.
- [VERIFIED] Seeded rows through rule `uew-1.0` (in the test, nothing mocked): H4 has 12 active, 9 missed, 1 partial, CVI 1.50, fires. H5 also fires at 1.50 because it is blocked wherever H4 is missed. No other family fires Signal A.
- [VERIFIED] Incident dry run at the new `DEMO_AS_OF`: weekly counts unchanged.
- [BLOCKED] Deploy accounts (Anthropic, Supabase, Vercel), on Sim. Risk gate is Fri Nov 13.
- [BLOCKED] Rule-variant decision (ticket V1), on Sim.

## 4. Modified & Key Files
- `scripts/seed.ts`: `seed(sql, { asOf })` (units, profiles, chart, scenario and key, incidents, seeded attempts), `seedProfiles()`, `seedId(name)`, `loadScenario()`, `loadSeedAttempts(scenario, asOf)` (fails closed), constants `UNIT_WEST`, `UNIT_NORTH`, `SEED_MODEL`.
- `content/scenarios/bed12.scenario.json`: scenario, H1-H11 key (`05a` §2), server-only cue phrases (`06a` §2.3).
- `content/scenarios/bed12.seed-attempts.json`: three synthetic hand-off texts, per-cue quotes, 12-row roster.
- `tests/db/seed.test.ts`: 16 tests; the seed runs twice before any check.
- `scripts/synthea-to-chart.ts` (`writeChart`): chart lines are upserted on `(patient_id, line_no)`, so line ids are stable.
- `docs/CHANGELOG.md`: Nov 12 entries for the `DEMO_AS_OF` move and the A2 choices.
- `.env.example` and `tests/unit/incidents.test.ts` (L11): `DEMO_AS_OF=2026-11-19T18:00:00-08:00`.

## 5. Active Decisions & Constraints
- **`DEMO_AS_OF` is `2026-11-19T18:00:00-08:00`** (Sim, Nov 12; deviates from `06a` §7 and SDD §4). Signal A window is (Nov 12 18:00, Nov 19 18:00] Pacific. The seed throws if a seeded attempt falls outside it.
- **Profile ids are stable and derived**: `seedId('profile:<key>')`, keys `educator:4W`, `admin`, `learner:4W-01`..`12`, `learner:3N-01`..`06`, `judge-learner:1`..`5`, `judge-educator`. L1.2 picks which rows the two guest buttons sign in as (the judge rows on 4-West are the natural fit) and should import `seedProfiles()` instead of copying ids.
- **Guest and judge attempts must keep `is_synthetic_seed = false`**, so they never enter the demo Alert (TS-33). A reseed deletes only `is_synthetic_seed` attempts.
- **No cue-code column.** "H4" exists only in the content file; in the database a key item is found by its id (`seedId('key-item:bed12:handoff:H4')`) or label.
- **`status = 'approved'` means demo release.** The UI must show `scenario_json.reviewStatus` ("DRAFT: NOT CLINICALLY REVIEWED").
- **Seeded feedback is placeholder data**: model `synthetic-seed`, confidence 0.80, tier `standard_sample`. Never report these as model results.
- **E1 defaults** are user-approved synthetic choices (CHANGELOG 2026-11-12 E1 entry). Banner wording is "delayed-escalation and missed-lab reports are above baseline".
- **Tests owed.** E4 (`tests/db/warning-load.test.ts`): 4-West deterioration Alert with the combined banner, fall safety Watch, hand-off and medication quiet, 3 North suppressed, evaluation at `DEMO_AS_OF` whatever the real clock says, only `is_synthetic_seed` attempts read for demo units. E4 also has to define `pendingReview` (no mapping exists yet) and `simulationLastAt`.
- Commit format: `CLAUDE.md` §9. Run `pnpm tsc --noEmit && pnpm vitest run` first; `pnpm build` can't pass until `app/` exists (L1.3). Never `git add -A`.
- New schema changes go in `0002_*.sql`. DB scripts call `loadLocalEnv()` from `scripts/migrate.ts`.

## 6. Risks & Failing Checks
- No failing checks.
- Sim has not confirmed reading the L1.1, A1 and A2 CHANGELOG entries. The three seeded hand-off texts were approved on Nov 13.
- Claude can't read `.env.local`. `pnpm seed` printed the Nov 19 18:00 value, so the local file was correct on Nov 13.
- The H5 cue appears in the drill-down at the same 75% as H4. Expected, but E5 should not present it as a second independent finding.
- The call key C1-C4 and `script_json` are not seeded (voice is cut). REQ-FUNC-126 stays unmet for Nov 20.
- A new file added to `docs/` is not edit-protected until it is listed in `.claude/settings.json`.
- `CLAUDE.md` §3 still calls `docs/` "read-only specs".
- DB tests skip without `DATABASE_URL`.

## 7. Dead Ends (Do Not Retry)
- `postgres` 4.1.0 removed `sql.array()`: pass a plain JS array as the parameter.
- `tsx` scripts outside the repo can't resolve `postgres` or `@/`, and a `.ts` file there fails on top-level await. Run throwaway scripts from inside the repo and delete them.
- A deny rule can't exempt one file under `docs/**`; deny beats allow. That is why the rule lists files by name.
- `git push --force*` is blocked by `.claude/hooks/block-destructive.sh`.
- `corepack enable pnpm` fails. Use `/opt/homebrew/bin/pnpm`.
- `pnpm install` without the esbuild allow-list → `ERR_PNPM_IGNORED_BUILDS`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket L1.2 in Plan Mode and wait for my approval."
