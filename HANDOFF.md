# Handoff — Thu Nov 12, 2026 (after E1)

## 1. Current Objective
E1 (incident generator; REQ-FUNC-070, 071, 073, 074) is **done**. Next ticket: **A2**, the seed script: units, synthetic learners (12 on 4-West, 6 on 3 North), Bed 12 scenario and key, demo attempts that reproduce `06a` §7. Reqs: REQ-FUNC-005, 010, 117. File boundary: `scripts/seed.ts`, `content/scenarios/`. Deps: A1 ✓, E1 ✓.

## 2. Repository State
- Branch `main`, pushed. Code and docs work ends at `dd686d7`; `bea09ab` and the commit after it hold only `PROJECT_STATE.md` and this file.
- No uncommitted project changes. Untracked junk, not part of the project: `.DS_Store`, `db/.DS_Store`, `lib/.DS_Store`, `.idea/`, `.claude/settings.local.json`.

## 3. State of Play
- [VERIFIED] `pnpm vitest run tests/unit/incidents.test.ts` → 24/24 on `957aeca`.
- [VERIFIED] `pnpm vitest run` → 101/101 and `pnpm tsc --noEmit` → exit 0 on `bea09ab`.
- [VERIFIED] Rule `uew-1.0` computes the thresholds itself from the eight baseline weeks (the test reads them from `evaluateUnitWarning`, `957aeca`): deterioration 2.875, count 4, fires; fall safety 2.375, count 3, fires. Matches `06a` §7.2.
- [VERIFIED] `pnpm tsx scripts/incidents.ts --as-of 2026-11-18T23:59:00-08:00` on `957aeca` → 4-West 25 reports, 3 North 17, weekly counts as planned.
- [VERIFIED] `writeIncidents` throwaway smoke run on the local DB (`957aeca`): 25 rows on each of two runs, feed status upserted, temp unit removed. Not a committed test.
- [VERIFIED] `docs/CHANGELOG.md` has Nov 12 entries for L1.1, A1, and E1 (`dd686d7`). The L1.1 and A1 entries were drafted by Claude from existing records; Sim has not confirmed reading them.
- [BLOCKED] Deploy accounts (Anthropic, Supabase, Vercel), on Sim. Risk gate is Fri Nov 13.
- [BLOCKED] Rule-variant decision (ticket V1), on Sim.

## 4. Modified & Key Files
- `content/incidents/plan.json` (1-28): seed 2026, coverage start, week-start dates, per-unit weekly counts.
- `scripts/incidents.ts` (1-244): `validatePlan` (L84, fails closed), `generateIncidents(plan, asOf)` (L140, pure, never reads the clock), `loadPlan` (L193), `writeIncidents(sql, unitId, unit)` (L203, one transaction), `weeklyCounts` (L221), dry-run CLI (L228).
- `tests/unit/incidents.test.ts` (1-215): 24 pure tests through the rule and `toView`.
- `docs/CHANGELOG.md` (25-64): L1.1, A1, and E1 entries. The E1 entry holds the full defaults table, week mapping, and rationale.
- `.claude/settings.json` (11-24): the `docs/` deny rule lists each spec file by name, so only `CHANGELOG.md` is editable.
- `.env.example` and `tests/unit/incidents.test.ts` (L11): `DEMO_AS_OF=2026-11-19T18:00:00-08:00`.

## 5. Active Decisions & Constraints
- **E1 defaults are user-approved synthetic choices, not spec facts** (Sim, Nov 12). Full record: CHANGELOG 2026-11-12 E1 entry. In short: 4-West hand-off `1,0,1,0,0,1,0,1 | 1` and medication `0,1,0,0,1,0,1,0 | 0`; 3 North 0-1 per family per week from stream `seed + 1`; heartbeat = `DEMO_AS_OF`; current-week deterioration = 3 `delayed_escalation` + 1 `missed_lab_followup`; no `severe` rows in the demo seed.
- **`DEMO_AS_OF` is `2026-11-19T18:00:00-08:00`** (Sim changed it on Nov 12, away from the `06a` §7 / SDD §4 value; see the CHANGELOG entry). The Signal A window is (Nov 12 18:00, Nov 19 18:00] Pacific. `06a` §7.1 dates the attempts Nov 12-18, so A2 must keep every seeded attempt inside the window: nothing before 18:00 on Nov 12.
- **Banner wording** is "delayed-escalation and missed-lab reports are above baseline" (existing `display.ts`), not the `06a` single-category example, because Signal B counts the whole family.
- A2 should import `generateIncidents`, `loadPlan`, `writeIncidents`, and A1's `buildChart` / `writeChart`. Units must be seeded before `writeIncidents`, which needs a unit id.
- **Tests owed as layers land.** A2 (`tests/db/seed.test.ts`): weekly totals in the DB, 12 and 6 learners, idempotent write. E4 (`tests/db/warning-load.test.ts`): 4-West deterioration Alert with the combined banner, fall safety Watch, hand-off and medication quiet, 3 North quiet and suppressed, evaluation at `DEMO_AS_OF` whatever the real clock says. If any fails: stop, report the mismatch and a proposed fix, wait for Sim.
- Commit format: `CLAUDE.md` §9. Run `pnpm tsc --noEmit && pnpm vitest run` first; `pnpm build` can't pass until `app/` exists (L1.3). Never `git add -A`.
- New schema changes go in `0002_*.sql`. DB scripts call `loadLocalEnv()` from `scripts/migrate.ts`.

## 6. Risks & Failing Checks
- No failing checks.
- Sim's `.env.local` must hold `DEMO_AS_OF=2026-11-19T18:00:00-08:00`. Claude can't read or edit it; Sim to check before A2.
- The 4-West incident dry run in §3 was re-run at the new instant (uncommitted at the time of writing): same 25 and 17 reports, same weekly counts.
- A new file added to `docs/` is not edit-protected until it is listed in `.claude/settings.json`.
- Two rationales were not on record and the CHANGELOG says so: why the `audit_log` TRUNCATE gap was accepted, and why chart line #8 needed a decision.
- `CLAUDE.md` §3 still calls `docs/` "read-only specs".
- Commit `bea09ab` lists `HANDOFF.md` in its message but changed only `PROJECT_STATE.md`; the write to this file failed and landed in the next commit.
- DB tests skip without `DATABASE_URL`.

## 7. Dead Ends (Do Not Retry)
- `tsx` scripts outside the repo can't resolve `postgres` or `@/`, and a `.ts` file there fails on top-level await. Run throwaway scripts from inside the repo and delete them.
- A deny rule can't exempt one file under `docs/**`; deny beats allow. That is why the rule lists files by name.
- `git push --force*` is blocked by `.claude/hooks/block-destructive.sh`.
- `corepack enable pnpm` fails. Use `/opt/homebrew/bin/pnpm`.
- `pnpm install` without the esbuild allow-list → `ERR_PNPM_IGNORED_BUILDS`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A2 in Plan Mode and wait for my approval."
