# ShiftReady Project State & Phase Tracker (`PROJECT_STATE.md`)

**Current Active Phase**: Lean Build, Phase L3: Hand-off and scoring (Phases L1 and L2 done)
**Current Active Ticket**: A5 Typed hand-off attempt, submit, lock (A3 and A4 done. L2.1 done: deployment verified; **hosted guest access closed**, see CHANGELOG 2026-11-14. Model calls closed.)
**Target Tech Stack (lean)**: Next.js 16, TypeScript, Postgres (hosted on Supabase) via `postgres`, plain SQL migrations, Claude (Anthropic SDK), Vercel
**Last Updated**: Sun Nov 15, 2026

**Deadline: Fri Nov 20, 10:29 AM Pacific** (Hack2skill portal). Plan to submit Thu Nov 19.

**Read first:** `docs/CHANGELOG.md` (lean-scope decision and back-test findings), then `docs/09_Readiness_Resolution.md`. Where this file and an older spec disagree on *scope or stack*, this file and `docs/CHANGELOG.md` win. Specs still govern *behavior* (thresholds, rules, wording).

**Legend.** `F025` = REQ-FUNC-025, `N011` = REQ-NONFUNC-011. Ranges include both ends. Tick a ticket only after its Verify command passes and an Evidence Log row is added. All tickets run SEQ unless marked PAR.

---

## Lean scope (approved by Sim, Nov 9)

**In:** typed hand-off on Bed 12 and Claude scoring with quote check (2.A, 2.B), synthetic incidents and Unit Early Warning (2.E), educator huddle with approval (E6), back-test (2.F), guest access for judges.
**Out for Nov 20 (roadmap only):** voice escalation call (2.D, Deepgram), policy Q&A (2.C, Voyage), Beds 7 and 21, `DEMO_MODE`, tester accounts, SMART on FHIR.
**Stack simplifications:** no Drizzle (plain SQL in `db/migrations/`), no Supabase Auth or RLS (signed guest cookie + server-side role and unit checks; all data synthetic). See `docs/CHANGELOG.md`.

---

## Sim-only checklist

| Done | By | Task |
|---|---|---|
| [x] | Nov 10 | Register on Hack2skill — **done**: team "ShiftReady", solo, Challenge "Population and Workforce Health Early Warning" |
| [ ] | Nov 13 | Accounts: Supabase, Vercel and the GitHub repo are **done** (Nov 14). Still open: Anthropic (API key + spending cap), needed for B4 |
| [ ] | Nov 18 | Decide D2, D3, D10 (guest cleanup timing and trigger, retention sentence), then reopen hosted guest access for judges (KNOWN_ISSUES C02) |
| [ ] | Nov 13 | Decide: test early-warning rule variants next to the locked rule `uew-1.0`? (see CHANGELOG findings) |
| [ ] | Weekly | Stay active on Hack2skill channels and checkpoints (team-wide disqualification risk) |
| [ ] | Nov 14 | Watch the recorded "Population Health: Challenge Explainer Session" (Interactions tab) |
| [ ] | Nov 14 | Claim Azure credits (Resources tab) — optional |
| [ ] | Nov 15 | Ask the nursing student for informal scenario-realism feedback; get OK to credit them as "student reviewer" (not a team member) |
| [ ] | Nov 18 | Record the under-3-minute demo video (captions on, link viewable by anyone) |
| [ ] | Nov 19 | Submit: deck PDF in Hack2skill template (≤ 5 MB), form answers, video link, live URL with guest access |

## Risk gates

| Date | Check | If failed |
|---|---|---|
| Fri Nov 13 | Accounts exist, repo pushed | Keep building locally; deploy blocks everything after Nov 15 |
| Sat Nov 14 | Seeded 4-West Alert shows on `/educator` locally | Stop other work until it does |
| Sun Nov 15 | Live URL works in an incognito window with "Continue as Guest". **Status Nov 14: blocked.** The deployment is verified, but hosted guest access was closed again after the check; a visitor sees "Guest access is not open yet." until D2, D3, D10 are settled | Fix deploy before any new feature |
| Mon Nov 16 | Typed hand-off scores end to end with real Claude call | Ship dashboard + back-test only; scoring shown as Partial |
| Tue Nov 17 | Feature freeze | Bug fixes and submission work only |
| Thu Nov 19 | Submitted | Submit whatever works; deadline is Fri 10:29 AM PT |

---

## Done (before this file was rewritten)

| ID | Ticket | Reqs | Files | Verify | Status |
|---|---|---|---|---|---|
| 0.1 | Repo with `docs/`, `SPEC.md`, `CLAUDE.md`, this file | N036 | repo root | `git log --oneline -1` | [x] |
| 0.1b | Bootstrap: `package.json`, pnpm, `tsx`, TypeScript 5.9, Vitest, `.env.example` | N036 | root config | `pnpm tsc --noEmit` | [x] |
| 1.2 | `constants.ts` and lock test from SRS §3 | N037 | `lib/config/`, `tests/unit/constants.lock.test.ts` | `pnpm vitest run tests/unit/constants.lock.test.ts` | [x] |
| 1.3 | Locked settings: `settings.locked.json` copied over `settings.json` (constant lock + Stop hook on) | N036 | `.claude/` | Edit to `constants.ts` is denied | [x] |
| E2 | `evaluateUnitWarning` (pure) | F075-F083, F091, N009 | `lib/warning/evaluate.ts`, `time.ts`, `types.ts` | `pnpm vitest run tests/unit/warning.test.ts` | [x] |
| E3 | Display layer and suppression | F087-F089, N016-N018, N030 | `lib/warning/display.ts` | `pnpm vitest run tests/unit/warning-display.test.ts` | [x] |
| G1 | Timeline generator with hidden truth | F100, F101, F103 | `scripts/backtest/generate.ts` | `pnpm vitest run tests/unit/backtest-generate.test.ts` | [x] |
| G2 | Week replay and missing-data modes | F102, F104, N020 | `scripts/backtest/replay.ts`, `score.ts` | `pnpm vitest run tests/unit/backtest-replay.test.ts` | [x] |
| G3 | Report and saved run (+ 10-seed summary) | F105-F107, N010, N019 | `scripts/backtest.ts`, `submission/backtest/` | `pnpm backtest --seed 2026` and `pnpm backtest --multi` | [x] |

---

## Phase L1: Database, seed, guest access (Nov 12-14)

| Done | ID | Ticket | Reqs | File boundary | Deps | Verify |
|---|---|---|---|---|---|---|
| [x] | L1.1 | SQL schema: copy the SDD §12.2 DDL **verbatim** (same names, columns, enums, checks) for this lean subset: the 7 enum types; `units`, `profiles`, `patients`, `chart_lines`, `scenarios`, `scenario_secrets`, `scoring_keys`, `scoring_key_items`, `attempts`, `feedback`, `feedback_items`, `educator_reviews`, `audit_log` (append-only trigger), `incident_reports`, `incident_feed_status`, `unit_warnings`, `preceptor_weekly_digests` (huddles use `kind = 'huddle'`), `backtest_runs`, `reviewer_signoffs` (stays empty); plus the §12 rate-limit function. **Skip** `policies`, `policy_versions`, `policy_chunks` (no `vector` extension), `qa_answers`, `escalation_rules`, `voice_leases`, `action_reservations`, `competency_frameworks`, `learner_skill_snapshots`, `content_revisions`, and all RLS. Add a migrate script | F017, F072, F114, N036 | `db/migrations/`, `scripts/migrate.ts`, `tests/db/schema.test.ts` | — | `pnpm vitest run tests/db/schema.test.ts` (needs local Postgres) |
| [x] | A1 | Import FHIR bundles, write Bed 12 chart lines | F013, F017, N022 | `scripts/synthea-to-chart.ts`, `content/` | L1.1 | `pnpm vitest run tests/unit/chart-import.test.ts` |
| [x] | E1 | Incident generator: 4-West (≥ 8 weeks coverage, Alert-producing week), 3 North (group too small) | F070, F071, F073, F074 | `scripts/incidents.ts`, `content/` | L1.1 | `pnpm vitest run tests/unit/incidents.test.ts` |
| [x] | A2 | Seed units, synthetic learners (≥ 12 on 4-West, < 10 on 3 North), Bed 12 scenario and key, demo attempts that reproduce `06a` §7 | F005, F010, F117 | `scripts/seed.ts`, `content/scenarios/` | A1, E1 | `pnpm seed && pnpm vitest run tests/db/seed.test.ts` |
| [x] | L1.2 | Guest auth: "Continue as Guest — Learner" and "— Educator" create a private synthetic profile per guest; signed per-role cookies; role, unit and ownership guard; guest mutations denied by default; notice with version; API wrapper; 60-per-hour limit plus shared budget estimate and kill switch; one audited provider path; guest cleanup. **Ships closed** until Sim sets limits (D1-D11, CHANGELOG 2026-11-13) | F001, F008, F113, F115, N026 | `lib/auth.ts`, `lib/api.ts`, `lib/audit.ts`, `lib/rate-limit.ts`, `lib/db.ts`, `app/(auth)/`, `app/api/notice/accept/`, `db/migrations/0002_guest_access.sql`, `scripts/guests-cleanup.ts` | L1.1 | `pnpm vitest run tests/unit/auth.test.ts tests/unit/api.test.ts tests/unit/routes-guard.test.ts tests/db/guest-access.test.ts` |
| [x] | E4 | Loader with `DEMO_AS_OF`, warning API. Snapshots are computed and stored by `pnpm seed`; reads are read-only (CHANGELOG 2026-11-13 E4) | F125 | `lib/warning/load.ts`, `lib/warning/api.ts`, `app/api/educator/unit-warnings/`, `scripts/seed.ts` (step 7) | E3, A2, L1.2 | `pnpm vitest run tests/db/warning-load.test.ts` |
| [x] | L1.3 | Layout, synthetic-data and limitations banners, `/limitations`, health route | F007, F009, F116, N041 | `app/layout.tsx`, `app/limitations/`, `app/api/health/`, `components/shared/` | L1.2 | `pnpm build` |

## Phase L2: Educator dashboard and deploy (Nov 14-15)

| Done | ID | Ticket | Reqs | File boundary | Deps | Verify |
|---|---|---|---|---|---|---|
| [x] | E5 | Dashboard, banner, drill-down with "why" (signals, weeks, baseline, threshold), recommendation and responsible role | F084, F085, F086, F090 | `app/(educator)/educator/`, `components/educator/`, plus `readWarningDetail` in `lib/warning/load.ts` (CHANGELOG 2026-11-13 E5) | E4, L1.3 | Manual check against `06a` §7 demo values |
| [x] | L2.1 | Done as "deployment verified; hosted guest access closed" (CHANGELOG 2026-11-14; N040 keep-alive added). Deploy: Supabase Postgres, `pnpm db:migrate && pnpm seed` against it, Vercel env vars (`DEMO_AS_OF` must equal the value the seed ran with, or the warning API answers unavailable), guest link works in incognito | N039 | Vercel, Supabase | E5 | Open live URL in incognito, Continue as Guest — Educator, see Alert |

## Phase L3: Hand-off and scoring (Nov 15-16)

| Done | ID | Ticket | Reqs | File boundary | Deps | Verify |
|---|---|---|---|---|---|---|
| [x] | A3 | Scenario list and Bed 12 chart view (F011 partial until A5, B4, B5) | F011, F012, F014 | `app/(learner)/learn/`, `components/chart/` | A2 | Manual |
| [x] | A4 | Normalization | F022, F051 | `lib/normalize.ts` | — | `pnpm vitest run tests/unit/normalize.test.ts` |
| [ ] | A5 | Typed hand-off attempt, submit, lock | F018-F021, F023, F024, F037 | `app/api/attempts/`, `components/handoff/` | A3, A4 | `pnpm vitest run tests/unit/attempts.test.ts` |
| [ ] | B1 | Two-step quote check (0.86 / 0.90 with numbers) | F031, F032, F131 | `lib/scoring/quotes.ts` | A4 | `pnpm vitest run tests/unit/quotes.test.ts` |
| [ ] | B2 | Confidence and tiers (0.92 / 0.70) | F033, F066 | `lib/confidence.ts` | B1 | `pnpm vitest run tests/unit/confidence.test.ts` |
| [ ] | B3 | Causal rules and acuity inversion (code only) | F028-F030, F131 | `lib/scoring/causal.ts` | B1 | `pnpm vitest run tests/unit/causal.test.ts` |
| [ ] | B4 | Score route, `prompts/handoff-score.v2.md`, storage, one retry, audit row | F025-F027, F129, N005 | `lib/scoring.ts`, `prompts/`, `app/api/attempts/[id]/submit/` | B2, B3, A5 | `pnpm vitest run tests/unit/score-route.test.ts` |
| [ ] | B5 | Results page with counts (never pass/fail) | F034-F036, F067 | `app/(learner)/learn/attempts/`, `components/results/` | B4 | Manual |

## Phase L4: Huddle (Nov 16-17, cut first if late)

| Done | ID | Ticket | Reqs | File boundary | Deps | Verify |
|---|---|---|---|---|---|---|
| [ ] | E6 | Huddle generate (≤ 110 words), educator edit and approve, learner sees only approved | F093-F099, F128 | `lib/huddle.ts`, `prompts/huddle-generator.v1.md`, `app/api/educator/huddle*/`, `components/educator/HuddleEditor.tsx` | E5 | `pnpm vitest run tests/unit/huddle.test.ts` |
| [ ] | B6 | Minimal educator review queue (S) | F068, F069 | `app/(educator)/educator/review/` | B5 | Manual |
| [ ] | V1 | Optional, only if Sim approves: rule-variant comparison in the back-test (locked `uew-1.0` stays the shipped rule) | F105 | `scripts/backtest/` | G3 | `pnpm backtest --multi` |

## Phase L5: Submission (Nov 17-19)

| Done | ID | Ticket | Reqs | File boundary | Verify |
|---|---|---|---|---|---|
| [ ] | S1 | Tag every feature Built, Partial, or Planned; honest-claims pass (`05b` §10-11) | N022, N027, N041 | `submission/` | No banned wording; every number labeled design target, modeled, or measured |
| [ ] | S2 | Fill the 16-slide Hack2skill template from `06b`, `02a`, `02b`, `05b`; architecture diagram; back-test slide uses the **10-seed mean** as headline | N042 | `submission/` | PDF ≤ 5 MB; slide 11 has guest instructions |
| [ ] | S3 | Draft every portal form field (summary ≤ 2,000 chars; "built during the challenge" ≤ 1,500 chars; stage = Prototype; tech = AI agent + Software application + Analytics; conflict = None; Software) | — | `submission/form-answers.md` | Character counts checked |
| [ ] | S4 | Video script under 3 minutes with real numbers | N041 | `submission/` | No `[RESULT` placeholders |
| [ ] | S5 | Re-test live URL in incognito, submit, save confirmation | — | Portal | Confirmation saved |

### Deferred past Nov 20

Voice escalation (2.D), policy Q&A (2.C), Beds 7 and 21, `DEMO_MODE`, tester accounts, SMART on FHIR (F120), weekly digest (F121), licensed reviewer kappa (F112), RLS + Supabase Auth.

---

## Evidence Log

| Ticket | Commit | Command | Result | Open failures |
|---|---|---|---|---|
| 1.2, E2, E3 | b1956cc | `pnpm vitest run` | 41 passed | None |
| G1-G3 | f538cfe | `pnpm vitest run`; `pnpm backtest --seed 2026`; `pnpm backtest --multi` | 51 passed. Seed 2026: sens 60%, PPV 33%, 0.14 false Alerts / 26 control wk, lead 1 wk, 0 Alerts in outage. 10-seed mean: sens 33%, PPV 25%, 0.07 false Alerts | Sensitivity and PPV below design targets (reported, not tuned) |
| layout | 14ad8cd | `pnpm vitest run` | 51 passed after moving back-test to `scripts/backtest/` | None |
| L1.1 | 7b257b2 | `pnpm vitest run tests/db/schema.test.ts`; `pnpm vitest run`; `pnpm tsc --noEmit`; `pnpm db:migrate` ×2 | 11 passed (local Postgres 17.12, `.env.local`); 62 passed; tsc exit 0; migrate applied 0001, then "No pending migrations" | `action_reservations` kept for `reserve_action` (Sim, Nov 12; see CHANGELOG). Audit TRUNCATE not guarded, as in SDD |
| A1 | e313fb3 | `pnpm vitest run tests/unit/chart-import.test.ts`; `pnpm vitest run`; `pnpm tsc --noEmit`; importer CLI ×2 on local DB | 15 passed; 77 passed; tsc exit 0; 1 patient + 20 chart_lines both runs, #14 = `Observation/obs-k-31`, LOINC 2823-3 | Source is the hand-built 06a bundle, not Synthea. Sim's calls (Nov 12): Bed 12 stays "male"/"man" (SRS §6.3 says "unknown"); `is_abnormal` all false; line #8 ref `med-bed12-1` |
| E1 | 957aeca | `pnpm vitest run tests/unit/incidents.test.ts`; `pnpm vitest run`; `pnpm tsc --noEmit`; dry-run CLI; `writeIncidents` smoke ×2 on local DB (temp unit, removed) | 24 passed; 101 passed; tsc exit 0; rule `uew-1.0` computes deterioration threshold 2.875 (count 4, fires) and fall 2.375 (count 3, fires); 25 rows both runs | Hand-off, medication, 3 North, heartbeat, category split, severity are Sim-approved synthetic defaults (Nov 12), see HANDOFF.md §5 and CHANGELOG 2026-11-12. `.env.example` `DEMO_AS_OF` differs from 06a §7 |
| docs, config | dd686d7 | `pnpm vitest run`; `pnpm tsc --noEmit`; `git push origin main` | 101 passed; tsc exit 0; `origin/main` = `dd686d7` | CHANGELOG entries for L1.1, A1, E1 added (L1.1 and A1 drafted by Claude, Sim to read). `.env.example` `DEMO_AS_OF` set to the 06a value. `.claude/settings.json` now denies each `docs/` spec by name so only `CHANGELOG.md` is editable |
| A2 | 8ebfe22, 6739c0e | `pnpm vitest run tests/db/seed.test.ts`; `pnpm vitest run`; `pnpm tsc --noEmit`; `pnpm db:migrate && pnpm seed` ×2 on local DB | 16 passed; 117 passed; tsc exit 0; both seed runs: 2 units, 26 profiles, 20 chart lines, 11 key items, 12 seeded attempts, 25 + 17 incident reports. H4 through rule `uew-1.0`: 12 active, 9 missed, 1 partial, CVI 1.50, fires | Seeded feedback is labeled `synthetic-seed` with placeholder confidence 0.80 (not measured). H5 also at CVI 1.50 (blocked follows H4). `status = 'approved'` means demo release, not clinical approval. `writeChart` (A1) changed to keep line ids. Call key C1-C4 not seeded. See CHANGELOG 2026-11-12 A2 |
| docs, config | 2254f8f, 914d86d | `pnpm vitest run`; `pnpm tsc --noEmit`; `git push origin main` | 101 passed on `2254f8f`, 117 passed on `6739c0e` (records commit `914d86d` changed no code); tsc exit 0; `origin/main` = `914d86d` | `DEMO_AS_OF` is `2026-11-19T18:00:00-08:00`, a deliberate deviation from `06a` §7 and SDD §4 (Sim, Nov 12; reason not recorded) |
| Retest fixes R01-R03 (no ticket; E3 and A1 files) | 457e99e, 5f55c7d | `pnpm tsc --noEmit`; `pnpm vitest run`; `pnpm backtest --multi`; reviewer's `tests/review/independent.test.ts` (run, not added to the repo); `git push origin main` | tsc exit 0; 122 passed on `457e99e` (117 before, 5 added; 27 of them DB tests on local Postgres); 10-seed means unchanged (sens 33%, PPV 25%, 0.07 false Alerts); reviewer's R01 ×2, R02, R03 pass in a scratch copy with the same fixes; `origin/main` = `5f55c7d` | Reviewer's R04, R05 ×2, R06, R07 tests still fail by decision: judged edge cases, listed as open in `docs/KNOWN_ISSUES.md`. Past-tense banner wording is new, not in `06a` §7.3. E4 loader must use feed timestamps at or before `asOf` (KNOWN_ISSUES C01) |
| L1.2 | e1a148c, 52a0ffc | `pnpm tsc --noEmit`; `pnpm vitest run tests/unit/auth.test.ts tests/unit/api.test.ts tests/unit/routes-guard.test.ts tests/db/guest-access.test.ts`; `pnpm vitest run`; `pnpm db:migrate` ×2 and `pnpm seed` on local DB | tsc exit 0; 112 passed (61 unit, 51 DB); 234 passed in all (122 before); `0002` applied once, then "No pending migrations"; seed: 26 profiles, 12 seeded attempts, 25 + 17 incidents. Concurrency tests run on separate connections blocked together on one advisory lock (70 calls for one guest: exactly 60 admitted) | Guest access and model calls are closed by default: nothing works for a judge until Sim sets D1, D5, D6. Budget is an estimate, not a hard cap. `pnpm build` and browser checks not run (no root layout until L1.3). `tests/db/schema.test.ts` (L1.1) updated for the new tables. Not pushed |
| L1.3 | 08909da | `pnpm tsc --noEmit`; `pnpm vitest run`; `pnpm build`; browser test on the local dev server | tsc exit 0; 239 passed (234 before); build passed, 6 routes; browser: guest creation, session reuse, learner and educator side by side, notice acceptance, expired session refused, sign-in limit message all behaved as designed (CHANGELOG 2026-11-13) | Limitations, footer and health response are drafts with no spec text. `/learn` and `/educator` are guarded placeholder pages until A3 and E5 (added after this commit). Private attempt access and the hourly limit message not browser-testable until A5, B4. Guest limits applied to the local database only. Not pushed |
| Placeholder pages, Figma restyle (no ticket; A3 and E5 files, UI only) | 7b0e769, edf2c8e | `pnpm tsc --noEmit`; `pnpm vitest run`; `pnpm build`; browser check on the local dev server | tsc exit 0; 239 passed; build passed on the `edf2c8e` tree; `/learn` and `/educator` render for a signed-in guest and answer 307 to `/login` without a cookie; restyled login, notice, limitations pages render, no horizontal scroll at 375 px, no console errors | Preview components (`components/educator`, `components/learner`, `components/ui`) are unused until E5, A3, B5. Figma's `next.config.ts` edit and `.figma/` folder not taken. "Inter" font named but not loaded. Not pushed |
| E4 | 232145c, 0a85743 | `pnpm tsc --noEmit`; `pnpm vitest run tests/db/warning-load.test.ts` ×4; `pnpm vitest run`; `pnpm build`; `pnpm db:migrate && pnpm seed` ×2 on local DB; browser check on the local dev server | tsc exit 0; 27 passed each run; 267 passed in all (239 before); build passed with `/api/educator/unit-warnings`; seed: 8 snapshots, 4-West deterioration Alert, fall safety Watch, others None, same rows after the second seed and after browser GETs; browser: 403 before the notice, 200 with the Alert ("about 75%", 4 against 0.875), 403 for a 3 North id, 400 for bad input. Concurrency tests confirm lock overlap in `pg_locks` | `:id` drill-down route deferred to E5. 3 North card has no page yet (E5 owes the HTML test). 503 "unavailable" seen in tests only. Banner cooldown idle in the app (K09). Subagent spec review not run. Nothing on Vercel. Not pushed |
| E5 | 531f4ca, d08a845 | `pnpm tsc --noEmit`; `pnpm vitest run tests/db/warning-load.test.ts` ×2; `pnpm vitest run`; `pnpm build`; browser check on the local dev server, plus one run with another `DEMO_AS_OF` | tsc exit 0; 36 passed each run; 295 passed in all (267 before); build passed with `/educator/alerts/[id]`; browser: 4-West deterioration Alert ("about 75%", 4 against mean 0.875, SD 0.599, threshold 2.875, index 1.5), fall safety Watch, others None, 3 North card with name and note only, fixed-date label, F090 sentence; 3 North, random and malformed ids 404; no cookie or forged cookie 307 to `/login`; "not available yet" on both pages with the other date; no horizontal scroll at 375 px; no server errors | Button reads "Review evidence" (temporary deviation from `06a` §7.3, K11). `:id` API route still deferred (C09). Huddle is E6. Cue names not shown (K12). Several labels are drafts. Learner-only cookie and unaccepted notice not re-tried in a browser on these pages. Subagent spec review not run. Nothing on Vercel. Not pushed |
| E5 spec review (E5 files and `lib/warning/display.ts`) | 39e4d7f | Subagent review against the spec; `pnpm tsc --noEmit`; `pnpm vitest run`; `pnpm build`; browser check on the local dev server | Review: 1 gap and 3 smaller findings, no leak or access gap. 3 fixed with tests (suppressed-unit labels, hidden-cue pending count, "2-minute" removed). tsc exit 0; 301 passed (295 before); build passed; browser shows the Alert, labels and new recommendation text | Rounding and "past 7 days" read current constants (K13). Suppressed-own-unit page seen in a render test only. Nothing on Vercel. Not pushed |
| L2.1 | 5fc58d4, 1e0fdfa | `pnpm tsc --noEmit`; `pnpm vitest run`; `pnpm build`; `pnpm db:migrate` and `pnpm seed` on the hosted database; pooler checks on ports 6543 and 5432; browser checks on `https://shiftready-mauve.vercel.app`; `guests:cleanup` on the hosted database; `gh workflow run keep-alive.yml` | tsc exit 0; 301 passed; build passed. Hosted: `0001` and `0002` applied, 26 profiles, 12 attempts, 25 + 17 incidents, 8 snapshots. Session pooler passed every check. Live: health 200 `no-store`, region `sfo1`; closed message on both buttons; with access opened, guest educator saw the 4-West Alert ("about 75%", 4 against 0.875, threshold 2.875) and the drill-down, 3 North and bad ids 404, guest learner reached `/learn`. Then guest creation set back to 0, the two recorded test profiles expired by id and removed, their cookies refused (307, 401), a new sign-in refused. Keep-alive run 43680025163: success | **Deployment verified; hosted guest access closed. The Nov 15 public-access gate is still blocked** (D2, D3, D10). Transaction pooler failed (wrong results, stalls), so the app uses the session pooler (C10). N039 not exercised: no Anthropic key yet (C11). Built-in browser pane, not a literal incognito window. Vercel logs not read. Workflow failure path and scheduled run not seen |
| L2.1 records, handoff | d15985c | `pnpm tsc --noEmit`; `pnpm vitest run`; `pnpm build`; `git push origin main` | tsc exit 0; 301 passed; build passed (records changed no code); `origin/main` = `d15985c` | `.env.hosted.tx` deleted by Sim. The handoff commit after `d15985c` is not pushed. D2, D3, D10 still open |
| A4 | b4cc7cc | `pnpm tsc --noEmit`; `pnpm vitest run tests/unit/normalize.test.ts`; `pnpm vitest run`; `pnpm build` | tsc exit 0; 148 passed; 449 passed in all, 17 files (301 before); build passed. Bed 12 cue phrases, allowed numbers, and the three seeded texts with their 30 quotes equal hand-written canonical forms. **Withdrawn:** "idempotent on 5,000 generated phrases" (faulty generator; see the row for `8219969`) | Typed digits are never rewritten (`3 point 1` stays), a change from the approved plan (CHANGELOG 2026-11-14 A4). Offsets are not original-text offsets: B3 must map back (C13). Unconverted forms listed in C14. Nothing calls `normalize` yet. Subagent spec review not run. Not pushed |
| A4 follow-up and spec review | 5ce9f29, 075c581 | Subagent review against the spec; `pnpm tsc --noEmit`; `pnpm vitest run tests/unit/normalize.test.ts`; `pnpm vitest run`; `pnpm build` | Review: 4 findings confirmed by running the function and fixed with tests, 1 more found by the new test, 1 reported bug not real, no spec-order, cue, negation-word or guardrail gap. tsc exit 0; 241 passed; 542 passed in all, 17 files; build passed. `3 point 1` → `3.1` restored; 20-word apostrophe-free allowlist tested. **Withdrawn:** the generated-phrase tests inside these counts (faulty generator) | Supersedes the row above on typed digits. A mark beside "point" does not stop a decimal: Claude's resolution of a contradiction, Sim to confirm (C15). `cant` and `wont` expand in every sense (C15). B1 must match numbers as whole tokens (C13). Review not repeated after its fixes. Not pushed |
| A4: boundaries without exception, second review | 8219969, 1f5bc79 | Second subagent review; `pnpm tsc --noEmit`; `pnpm vitest run tests/unit/normalize.test.ts`; `pnpm vitest run`; `pnpm build` | Review: 2 findings confirmed by running and fixed with tests (misplaced apostrophe, two look-alikes), boundaries, mixed decimals and `cant`/`wont` clean. tsc exit 0; 275 passed; 576 passed in all, 17 files; build passed. "3, point 1" → `3 point 1`; `3 point 1` → `3.1`; plain `cant`, `wont` unchanged | Supersedes the row above on the exception beside "point", idempotence and the allowlist. **`normalize` is not idempotent by Sim's decision: callers normalize original text once (C15).** "he wont eat" has no `not` (C16). The Nov 14 generated-phrase tests were weak (generator fault, fixed). Review not repeated a third time. Not pushed |
| A4 closed: type checks, evidence superseded | 76d8367 | `pnpm tsc --noEmit`; `pnpm vitest run tests/unit/normalize.test.ts`; `pnpm vitest run`; `pnpm build` | tsc exit 0 with 4 expected-error lines (a `NormalizedText` variable, field and nested call rejected; a plain string not assignable to `NormalizedText`) and string, literal, template and expression arguments accepted; 276 passed; 577 passed in all, 17 files; build passed. **This row and the one above are the valid generated-phrase evidence for A4** (32-bit generator, more than 2,000 distinct results asserted) | Sim accepted A4 on Nov 15, including the `k plus` boundary. The type guard is lost through `.slice()`, widening, a template literal or `normalize<string>` (tested), so C15 stays a caller rule. C15, C16 open for B1, B3, B4. Not pushed |
| A3 | 6512c98, 200842a | `pnpm tsc --noEmit`; `pnpm vitest run tests/db/scenarios.test.ts tests/unit/learner-pages.test.ts`; `pnpm vitest run`; `pnpm build`; browser check on the local dev server; subagent spec review | tsc exit 0; 64 passed; 641 passed in all, 19 files (577 before); build passed with `/learn/scenarios/[id]`. Browser: list with banner and Bed 12 card; chart with lines #1 to #20, 14 badges, Line #14 `FHIR R4 Observation/obs-k-31 \| LOINC 2823-3`; random and malformed ids 404; no cookie redirects; no scroll at 375 px; no server errors. Leak test: 32 unique markers in forbidden fields, none returned; exact field allowlist. Review: 1 gap fixed (banner missing on the list), 1 fixture corrected, access and exposure clean | **F011 is partial.** Four questions for Sim, nothing changed (KNOWN_ISSUES Q1 to Q4): the title names "Low Potassium" before submission; Line #11 wording; "synthea-bed12" in a badge; only BP is a trend. `GET /api/scenarios` deferred (C17). RecentAttempts deferred (C18). Unapproved id and educator-only cookie not tried in a browser. Review not repeated after the fix. Nothing on Vercel. Not pushed |

## Latest Session Handoff Summary
* **Last Completed Step**: A3 on `6512c98` and `200842a` (641 tests, build passes, browser check and spec review done), committed locally and not pushed; REQ-FUNC-011 is partial until A5, B4, B5. Before it, A4, accepted and closed by Sim on Nov 15. Code on `b4cc7cc`, `5ce9f29`, `075c581`, `8219969`, `1f5bc79`; type tests on `76d8367` (577 tests, build passes; end-of-module spec review done twice), committed locally and not pushed. `normalize` is not idempotent by decision: callers normalize original text once (KNOWN_ISSUES C15). Before it, L2.1 on `5fc58d4` and `1e0fdfa`, with records `d15985c`; `origin/main` is at `d15985c`. The app is live at `https://shiftready-mauve.vercel.app` (Vercel `sfo1`, Supabase `us-west-1`, session pooler). A guest educator saw the seeded 4-West Alert there; afterwards hosted guest creation was closed again and the two test guests were revoked and removed. The keep-alive workflow ran once manually and passed.
* **Exact Next Step**: A5 (typed hand-off attempt, submit, lock; REQ-FUNC-018 to 021, 023, 024, 037; depends on A3 and A4, both done). Order for the rest of L3, from the Deps column of the L3 table: A5, then B1 (needs A4), B2 (needs B1), B3 (needs B1), B4 (needs B2, B3, A5), B5 (needs B4). A5 must keep the attempt-first rule (C19) and show a learner only their own attempts (C18). B1 normalizes original text once (C15); B3 maps quote matches back to the original text (C13). Sim's answers to KNOWN_ISSUES Q1 to Q4 are open. Opening prompt for Claude Code: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A5 in Plan Mode and wait for my approval."
* **Known Blockers / Dead Ends**: **The Nov 15 public-access gate is blocked**: hosted guest access is closed until Sim settles D2, D3 and D10 and reopens it (KNOWN_ISSUES C02). Model calls are closed (D7-D9 open) and no Anthropic key exists yet (C11). The hosted `DATABASE_URL` must stay on the session pooler, port 5432 (C10). D4 and D11 are open. `DEMO_AS_OF` deviates from `06a` §7 and SDD §4. Rule-variant decision pending from Sim. No licensed reviewer (never claim clinical validation). Open issues R04-R07, S1, K02-K13 and constraints C02-C12 are in `docs/KNOWN_ISSUES.md`; Sim has not confirmed the past-tense banner wording from R02 or the `typed-1` notice wording, or the E5 draft labels (CHANGELOG 2026-11-13 E5).
