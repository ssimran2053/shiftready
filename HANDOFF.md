# Handoff — Thu Nov 12, 2026 (after E1)

## 1. Current Objective
E1 (incident generator; F070, F071, F073, F074) is **done** on `957aeca`. Next ticket: **A2**, the seed script: units, synthetic learners (12 on 4-West, 6 on 3 North), Bed 12 scenario and key, demo attempts that reproduce `06a` §7. Reqs: F005, F010, F117. File boundary: `scripts/seed.ts`, `content/scenarios/`. Deps: A1 ✓, E1 ✓.

## 2. Repository State
- Branch `main`. E1 code is on `957aeca`; the state commit after it holds `PROJECT_STATE.md` and this file. Not pushed.
- Untracked junk that isn't part of the project: `.DS_Store`, `db/.DS_Store`, `lib/.DS_Store`, `.idea/`, `.claude/settings.local.json`. Never `git add -A`.

## 3. State of Play
- [VERIFIED] `pnpm vitest run tests/unit/incidents.test.ts` → 24/24 on `957aeca`.
- [VERIFIED] `pnpm vitest run` → 101/101, `pnpm tsc --noEmit` → exit 0, on `957aeca`.
- [VERIFIED] Threshold check: the existing rule `uew-1.0` computes deterioration threshold **2.875** (mean 0.875, SD 0.599, count 4, fires) and fall safety **2.375** (mean 0.375, SD 0.484, count 3, fires) from the eight baseline weeks. Nothing is hard-coded; the test reads the values from `evaluateUnitWarning`.
- [VERIFIED] `writeIncidents` smoke test on the local DB with a temporary unit: 25 rows on each of two runs (idempotent), 25 synthetic, feed status upserted, current-week deterioration = 3 `delayed_escalation` + 1 `missed_lab_followup`. Temporary unit and rows deleted afterward. This was a throwaway script, not a committed test; A2's `tests/db/seed.test.ts` should cover it.
- [DONE] `docs/CHANGELOG.md` has the E1 defaults entry (2026-11-12). Sim unlocked that one file for Claude on Nov 12: `.claude/settings.json` now denies edits to each other `docs/` file by name, so a new file added to `docs/` is not protected until it is listed there.
- [DONE, needs Sim's read] CHANGELOG entries for the L1.1 exception and gap and the A1 decisions are drafted by Claude from the Evidence Log, commit messages, and code comments (2026-11-12). Two rationales were not on record and are marked or left out: why the `audit_log` TRUNCATE gap was accepted, and why chart line #8 needed a decision.
- [BLOCKED on Sim] Deploy accounts (Anthropic, Supabase, Vercel).

## 4. Modified & Key Files
- `content/incidents/plan.json`: seed, timezone, coverage start, week-start dates, per-unit weekly counts.
- `scripts/incidents.ts`: `validatePlan` (fails closed), `generateIncidents(plan, asOf)` (pure, never reads the clock), `writeIncidents(sql, unitId, unit)` (one transaction; replaces `source = 'seed'` rows, upserts `incident_feed_status`), `weeklyCounts`, `loadPlan`. CLI is a dry run: `pnpm tsx scripts/incidents.ts --as-of 2026-11-18T23:59:00-08:00`.
- `tests/unit/incidents.test.ts`: 24 pure tests.

## 5. E1 synthetic defaults (approved by Sim, Nov 12)
These are user-approved synthetic-data choices, not facts from the specs.

**Seed:** 2026. 4-West uses stream `seed`, 3 North uses `seed + 1`, so editing one unit never shifts the other.
**Week mapping:** baseline arrays are oldest first. Value 1 = week starting Mon Sep 21, then Sep 28, Oct 5, Oct 12, Oct 19, Oct 26, Nov 2; value 8 = Nov 9. "Current" = week starting Mon Nov 16, through `DEMO_AS_OF = 2026-11-18T23:59:00-08:00`. Weeks are counted by `reported_at`.

| 4-West family | Baseline (Sep 21 → Nov 9) | Current | Source |
|---|---|---:|---|
| `deterioration_recognition` | 1,0,1,2,1,1,0,1 | 4 | `06a` §7.2 |
| `fall_safety` | 0,1,0,0,1,0,0,1 | 3 | `06a` §7.2 |
| `handoff_completeness` | 1,0,1,0,0,1,0,1 | 1 | Approved default |
| `medication_safety` | 0,1,0,0,1,0,1,0 | 0 | Approved default |

1. **Hand-off and medication counts.** `06a` §7.3 only says Signal B is "None". Low, uneven counts look like a live feed and stay far below the threshold.
2. **3 North.** Same coverage start; 0 or 1 per family per week from the seed. The specs cover only its 6 learners. A cap of 1 is below `INCIDENT_MIN_COUNT`, so Signal B can't fire; the generator rejects a higher cap. Generated totals with seed 2026: 17 reports.
3. **Heartbeat.** `last_heartbeat_at = DEMO_AS_OF` for both units. Keeps the feed fresh without implying data after the evaluation instant.
4. **Current-week deterioration categories.** 3 `delayed_escalation` + 1 `missed_lab_followup`. Baseline totals are as specified; baseline categories are seeded. Shows both categories feed one family (SRS §6.4).
5. **Severity and shift.** Severity seeded: `no_harm` 55%, `minor` 35%, `moderate` 10%, no `severe` rows in the demo seed only. Shift follows the seeded event time (07:00-18:59 local = `day`). Report delay is 1-48 hours. The back-test generator keeps its severe events.

**Banner wording.** `lib/warning/display.ts` (E3, unchanged) says "…and delayed-escalation and missed-lab reports are above baseline." The `06a` §7.3 example says only "delayed-escalation reports are above baseline." The combined wording is deliberate: Signal B counts the whole `deterioration_recognition` family, so naming one category would misdescribe the count. The first half of the banner also differs from `06a` ("a critical recognizing deterioration cue" vs "the potassium and pending-lab cue"); that is E3's existing text and E1 did not touch it.

## 6. Tests still owed (add as each layer lands)
E1 covers these at the generator + pure rule + display level. Repeat them against real rows when the layer exists:
- **A2 (`tests/db/seed.test.ts`):** seeded DB has the weekly totals above; 12 learners on 4-West, 6 on 3 North; `writeIncidents` is idempotent.
- **E4 (`tests/db/warning-load.test.ts`):** loader output gives 4-West deterioration **Alert** with the combined-category banner, fall safety **Watch**, hand-off and medication quiet; 3 North incident signals quiet and its 6 learners suppressed; evaluation uses `DEMO_AS_OF` whatever the real clock says.
- **E5:** manual check of the dashboard against `06a` §7.3.
If any check fails: stop, report the mismatch and a proposed correction, and wait for Sim before changing any value.

## 7. Risks & Open Questions
- **`DEMO_AS_OF` settled (Sim, Nov 12): `2026-11-18T23:59:00-08:00`**, the `06a` §7 and SDD §4 value. `.env.example` used to say `2026-11-19T18:00:00-08:00` and now matches. Sim's own `.env.local` may still hold the old value; Claude can't read or edit it, so Sim should check it before A2. With this instant the 7-day Signal A window is (Nov 11 23:59, Nov 18 23:59], so A2's attempts dated Nov 12-18 all count.
- The schema tests skip without `DATABASE_URL`.
- Claude must not read `.env.local`. Scripts may call `loadLocalEnv()`.

## 8. Dead Ends (Do Not Retry)
- `git push --force*` is blocked by `.claude/hooks/block-destructive.sh`.
- `corepack enable pnpm` fails. Use `/opt/homebrew/bin/pnpm`.
- `pnpm install` without the esbuild allow-list → `ERR_PNPM_IGNORED_BUILDS`.
- `tsx` scripts outside the repo can't resolve `postgres` or `@/`. Run throwaway scripts from inside the repo and delete them.

## 9. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A2 in Plan Mode and wait for my approval."
