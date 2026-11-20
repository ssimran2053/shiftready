# ShiftReady changelog

## 2026-11-09 — Lean-core build (approved by Sim)

**Scope.** With 10 days left and no code yet, Sim chose the lean core: typed hand-off and scoring, synthetic incidents, Unit Early Warning, huddle, back-test, guest login. Voice call (2.D) and policy Q&A (2.C) are cut for Nov 20 and shown as roadmap. Policy Q&A comes back only if time allows.

**Stack simplifications** (deviate from `CLAUDE.md` §6 Data and privacy; accepted for time):
- Plain SQL migrations with `postgres` instead of Drizzle.
- Guest judge login with signed cookies and server-side role and unit checks instead of Supabase Auth + RLS. All data is synthetic. RLS returns if the project continues past Nov 20.

**Facts confirmed on the Hack2skill dashboard (Nov 9):**
- Registered; team "ShiftReady", solo. Challenge: Population and Workforce Health Early Warning.
- Submission closes **Fri Nov 20, 10:29 AM Pacific**.
- Deck must use the 16-slide Hack2skill template, PDF ≤ 5 MB. Slide 11 needs judge credentials or "Continue as Guest".
- Demo video under 3 minutes, link viewable by anyone.

## 2026-11-09 — First back-test results (rule uew-1.0, no thresholds changed)

Seed 2026, full data: sensitivity 60%, PPV 33%, false Alerts 0.14 per 26 control unit-weeks, median lead time 1 week, 0 Alerts during a full incident-feed outage.

Across 10 seeds: mean sensitivity 33% (range 20-60%), mean PPV 25%, mean false Alerts 0.07 per 26 control unit-weeks. Seed 2026 is the best of the ten; report the 10-seed mean as the headline.

Finding: the rule is very quiet in controls but usually alerts late. The two-signal Alert waits for incident counts (Signal B), which rise slowly, and the severe event often lands during the ramp. Most "false" Alerts are the right problem alerting in or after the event week. Any rule change is Sim's decision and needs a re-run.

## 2026-11-12 — L1.1 lean schema: one exception and one known gap (Sim)

Commit `7b257b2`, `db/migrations/0001_lean_schema.sql`. The DDL is copied from SDD §12.2 and §12.3 for the lean subset, with no `vector` extension and no RLS.

- **Exception: `action_reservations` is kept.** The L1.1 ticket lists it under tables to skip, but the same ticket requires the §12 rate-limit function, and `reserve_action` (SDD §12.3) counts and inserts rows in `action_reservations`. Without the table the function can't run. Sim approved keeping it on Nov 12. `PROJECT_STATE.md` still lists the table under "Skip" in the L1.1 ticket text; this entry is the correction.
- **Known gap: `audit_log` is not guarded against `TRUNCATE`.** The SDD append-only trigger blocks `UPDATE` and `DELETE` only, and the schema follows the SDD verbatim. Left as is for the Nov 20 build; the reason for accepting it was not recorded. Closing it means a schema change in a new `0002_*.sql` migration and Sim's approval.

## 2026-11-12 — A1 Bed 12 chart import: spec-conflict decisions (Sim)

Commit `e313fb3`, `scripts/synthea-to-chart.ts`, `content/fhir/bed12.bundle.json`, `content/charts/bed12.overlay.json`.

- **Source is a hand-built synthetic bundle, not Synthea output.** The Bed 12 bundle is a copy of the `bed12` bundle in `docs/06a_fhir_bundles.json`, and a test enforces that they match. The script is still named `synthea-to-chart.ts` and the column is still `synthea_id`, as in the SDD. Logs, the deck, and the video must say "hand-built synthetic bundle" and must not say the data came from Synthea.
- **Bed 12 stays "male" / "72-year-old man".** `06a` §2 and §2.1 line #1 describe a 72-year-old man, while the SRS §6.3 example shows `"gender": "unknown"`. The spec order in `CLAUDE.md` §2 puts the SRS above `06a`, so this is a deliberate exception: Sim chose the `06a` wording on Nov 12. The bundle's `Patient.gender` is `male`, so the chart text and the bundle agree.
- **`is_abnormal` is `false` on all 20 chart lines.** The column exists in SDD §12.2 with default `false`, but no spec defines which lines are abnormal or how to decide. Per Sim (Nov 12) none are set. No code reads the column yet.
- **Chart line #8 points to `MedicationRequest/med-bed12-1`.** Line #8 is "IV furosemide 40 mg every 12 hours, last given 18:00". The bundle holds four medication requests (`med-bed12-1` to `-4`), and Sim confirmed `med-bed12-1` as the reference on Nov 12.

## 2026-11-12 — E1 demo incident seed: user-approved synthetic defaults (Sim)

These are synthetic-data choices approved by Sim, not facts from the specs. They fill gaps that `06a` §7 leaves open. No threshold, constant, or warning rule changed. All values live in `content/incidents/plan.json`; the generator is `scripts/incidents.ts` (`inc-gen-1.0`).

**Seed and dates.** Seed 2026 (the `generator_seed` example in SRS §6.5). Coverage starts Mon Sep 21, 2026, local midnight, `America/Los_Angeles`. Evaluation instant `DEMO_AS_OF = 2026-11-18T23:59:00-08:00` (`06a` §7, SDD §4). `.env.example` previously said `2026-11-19T18:00:00-08:00`; Sim chose the `06a` value on Nov 12 and `.env.example` now matches.

**Week mapping.** Each baseline array has 8 values, oldest first. Value 1 is the week starting Mon Sep 21, then Sep 28, Oct 5, Oct 12, Oct 19, Oct 26, Nov 2, and value 8 is Nov 9. "Current" is the week starting Mon Nov 16, counted through `DEMO_AS_OF`. Weeks are counted by `reported_at`.

| 4-West family | Baseline (Sep 21 → Nov 9) | Current (Nov 16) | Source |
|---|---|---:|---|
| `deterioration_recognition` | 1,0,1,2,1,1,0,1 | 4 | `06a` §7.2 |
| `fall_safety` | 0,1,0,0,1,0,0,1 | 3 | `06a` §7.2 |
| `handoff_completeness` | 1,0,1,0,0,1,0,1 | 1 | Approved default |
| `medication_safety` | 0,1,0,0,1,0,1,0 | 0 | Approved default |

1. **4-West hand-off and medication counts.** `06a` §7.3 says only that Signal B is "None" for these families. Rationale: low, uneven counts look like a live feed and stay far below the rule's threshold, so both families stay quiet.
2. **3 North incidents.** Same coverage start; 0 or 1 report per family per week, drawn from the fixed seed (stream `seed + 1`). Rationale: the specs cover only its 6 learners. A cap of 1 is below `INCIDENT_MIN_COUNT` (2), so no incident signal can fire, and the generator rejects a higher cap.
3. **Feed heartbeat.** `last_heartbeat_at = DEMO_AS_OF` for both units. Rationale: `06a` gives only the coverage start; a heartbeat at the evaluation instant keeps the feed fresh without implying data after it.
4. **Current-week deterioration categories.** 3 `delayed_escalation` + 1 `missed_lab_followup`. Baseline weekly totals are as specified; baseline category assignments are seeded. Rationale: matches the banner's emphasis on delayed escalation while showing that both categories feed one family (SRS §6.4).
5. **Severity and shift.** Severity is seeded (`no_harm` 55%, `minor` 35%, `moderate` 10%) with no `severe` rows in the demo seed. Shift follows the seeded event time (07:00-18:59 local is `day`). Rationale: nothing displays these fields, and a seeded severe event would imply a harm story the demo does not tell. The back-test generator (`scripts/backtest/generate.ts`) keeps its own severe events.

**Banner wording.** The banner reads "…and delayed-escalation and missed-lab reports are above baseline." The `06a` §7.3 example says "delayed-escalation reports are above baseline." The difference is deliberate: Signal B counts the whole `deterioration_recognition` family, which holds both categories, so naming only one would misdescribe the count.

**Threshold check (measured).** The existing rule `uew-1.0` computes, from the eight baseline weeks, deterioration mean 0.875, SD 0.599, threshold 2.875, current 4 (fires); fall safety mean 0.375, SD 0.484, threshold 2.375, current 3 (fires). Nothing is hard-coded. These match `06a` §7.2.

## 2026-11-12 — `DEMO_AS_OF` moved to Nov 19, 18:00 (Sim)

Sim changed the demo evaluation instant to `DEMO_AS_OF = 2026-11-19T18:00:00-08:00`. This replaces the `2026-11-18T23:59:00-08:00` value recorded in the E1 entry above. The reason was not recorded.

- **Deliberate deviation from the specs.** `06a` §7 and SDD §4 still say `2026-11-18T23:59:00-08:00`. Those files are read-only, so this entry is the correction.
- **Changed:** `.env.example` and the `DEMO_AS_OF` constant in `tests/unit/incidents.test.ts`. No threshold, constant, rule, or `content/incidents/plan.json` value changed.
- **Same unit week.** Nov 19 is in the week starting Mon Nov 16, so the week mapping and every weekly count in the E1 entry still hold. Measured at the new instant: 4-West 25 reports, deterioration current 4 (fires), fall safety current 3 (fires); 3 North 17 reports.
- **Current-week incident times moved.** Report times in the current week are drawn between Mon Nov 16 and `DEMO_AS_OF`, so they now spread through Thu Nov 19, 18:00, and the feed heartbeat is the new instant. `06a` §7.2 labels that row "Nov 16, through Nov 18"; read it as "through Nov 19".
- **Signal A window moved.** The 7-day window is now (Nov 12 18:00, Nov 19 18:00] Pacific. `06a` §7.1 dates the 12 attempts Nov 12-18, so an attempt before 18:00 on Nov 12 would fall outside it. A2 has to date every seeded attempt inside the window.

## 2026-11-12 — A2 seed: user-approved choices and one boundary crossing (Sim)

Commits `8ebfe22` and `6739c0e`. `scripts/seed.ts`, `content/scenarios/bed12.scenario.json`, `content/scenarios/bed12.seed-attempts.json`, `tests/db/seed.test.ts`. These are Sim's decisions from Nov 12 where the specs conflict or say nothing. No threshold, constant, or warning rule changed.

- **Accounts: the full REQ-FUNC-005 list.** 1 educator, 1 admin, 12 synthetic learners on 4-West, 6 on 3 North, 5 judge learners and 1 judge educator on 4-West: 26 profiles, all `is_synthetic = true`, with plain labels as names ("Synthetic Learner 4W-01", "Judge Learner 1"). The lean scope replaced judge logins with guest access, so L1.2 decides which of these rows the guest buttons use. Judge and guest attempts are never `is_synthetic_seed`.
- **`status = 'approved'` means released for the demo, not clinically approved.** REQ-FUNC-010 shows only approved scenarios, while the Bed 12 scenario and the `05a` §2 key are drafts with no clinical review. The scenario and key are seeded as `approved`, and `scenario_json.reviewStatus` is "DRAFT: NOT CLINICALLY REVIEWED" so the UI can label it.
- **Key content.** The 11 hand-off items are copied from `05a` §2 and §2.1 (the scored AACN code goes in `aacn_code`; the "AACN shown" code has no column and is not stored). `weight` stays at the schema default 1 because no spec gives weights. Cue phrases and allowed numbers from `06a` §2.3 go only in `scenario_secrets`. `script_json` is `{}`. The call key C1-C4 and the Dr. Patel script are not seeded: voice (2.D) is cut for Nov 20.
- **Seeded attempts hold all 11 results and a synthetic transcript.** `06a` §7.1 fixes only H4 (9 missed, 1 partial, 2 covered). Three hand-off texts were written for the seed; no learner typed them. H5 and H11 are `blocked_by_unrecognized_cue` wherever H4 is missed (code rule, `05a` §4); every other result is `covered` with a quote that is an exact substring of the text. Attempts are dated two per day, Nov 13 to Nov 18, at 10:00 and 15:00 Pacific, all inside the Signal A window.
- **Seed labels for rows no model scored.** `feedback.model = 'synthetic-seed'`, `prompt_version = 'none'`, `run_metadata = {"seed": true}`. Every seeded `feedback_items` row has `triage_tier = 'standard_sample'`, `confidence = 0.80`, `needs_review = false`. These are placeholders, not measured values, and must never be reported as model results. The seed writes no `audit_log` rows because it makes no model call.
- **3 North has no attempts.** Six learners and no attempts; the view is suppressed because the group is under 10.
- **H5 also reaches CVI 1.50 (measured).** Blocked counts as a miss (REQ-FUNC-078), so H5 follows H4 for the 9 learners. Both are in `deterioration_recognition`, so the levels still match `06a` §7.3. H2, H6, H7 and H10 are at 0.
- **Boundary crossing: `writeChart` (A1's file).** It used to delete and re-insert chart lines, which fails on a reseed once `scoring_key_items.chart_line_id` points at them. It now upserts on `(patient_id, line_no)` and deletes only line numbers past the end, so line ids stay stable. Sim approved this with the A2 plan.
- **Reseed rule.** Ids come from fixed names, rows are upserted, and only rows belonging to `is_synthetic_seed` attempts and `source = 'seed'` incidents are replaced. `audit_log`, `reviewer_signoffs`, and non-seed attempts are never touched.

## 2026-11-13 — Three fixes from the independent retest (approved by Sim)

Source: `ShiftReady_Retest.md` (Nov 12), findings R01-R03. No threshold or constant changed. Rule version stays `uew-1.0`.

- **R01: a feed timestamp after `asOf` counts as missing.** `lib/warning/evaluate.ts`. A future `simulationLastAt` or `lastHeartbeatAt` gave a negative age and passed the 14-day check. It now caps the level at Watch and names the feed, like a stale feed (REQ-FUNC-083, REQ-FUNC-102). A timestamp exactly at `asOf` is fresh. The SDD §9.2 pseudocode doesn't cover this case; this is a decision, not a spec reading.
- **Constraint on E4 from R01.** The demo runs after `DEMO_AS_OF`. `lib/warning/load.ts` must take feed timestamps only from data at or before `asOf`, or a tester attempt on Nov 20 would pause the demo Alert.
- **R02: banner wording for a paired earlier signal.** `lib/warning/display.ts`. An Alert can pair a signal firing now with one that fired within `ALERT_PAIRING_DAYS`. The banner used to describe both as current. The earlier one now reads "…were above baseline in the past 7 days" or "the miss rate for a critical … cue was above the threshold in the past 7 days". When both fire now the text is unchanged. The past-tense wording is new and isn't in `06a` §7.3.
- **R03: `AllergyIntolerance.patient` is checked.** `scripts/synthea-to-chart.ts`. The validator read only `subject.reference`, which allergies don't carry. Every non-Patient resource must now link to the bundle's Patient; a missing link is rejected too.
- **Measured.** `pnpm vitest run`: 122 passed (117 before, 5 added). `pnpm tsc --noEmit`: exit 0. `pnpm backtest --multi`: 10-seed means unchanged (sensitivity 33%, PPV 25%, 0.07 false Alerts per 26 control unit-weeks).
- **Not changed (R04-R07 and the two seed notes).** Judged edge cases or by design: no duplicate ids in the Bed 12 bundle; reported and raw episode counts match in all 40 runs; the DST week changes no back-test output.
- **New file: `docs/KNOWN_ISSUES.md`.** Lists fixed bugs and open known issues, including R04-R07 and the seed notes. Keep it current when a bug is fixed or an issue is accepted.

## 2026-11-13 — L1.2 guest auth: private guests, limits, and a closed default (Sim)

Commits `e1a148c` and `52a0ffc`. Sim's decisions from the L1.2 planning review on Nov 13. No threshold, constant, warning rule or clinical content changed.

**Decisions**
- **A new private profile per guest.** "Continue as Guest" creates a synthetic profile on 4-West for each new guest. The seeded judge rows are not used for guest sign-in; they stay as fixtures. A guest's attempts, rate limit and notice acceptance are its own.
- **Two cookies, one per role** (`sr_learner`, `sr_educator`): signed with `SESSION_SECRET`, `HttpOnly`, `SameSite=Lax`, `Secure` in production, expiring with the guest. A cookie only names a profile; role, unit, notice state and guest flag are loaded from the database on every request. A route names the role it needs, or (`role: 'selected'`) the request names it in `as`. There is no "first valid cookie" fallback.
- **Guest mutations are denied by default.** A guest POST, PUT, PATCH or DELETE is refused unless the route declares `guestMutation`, and a declaration never replaces the ownership check. An `owner` rule applies to reads as well: another profile's row is `not_found`.
- **Guest educators are read-only on shared unit data.** A separate educator profile is not isolation for shared data. E6 and B6 must either isolate their rows per guest or stay view-only for guests (decision D11).
- **Model budget estimate and kill switch.** Each model action reserves `ceil(attempts × (max input tokens × input price + max output tokens × output price) / 1,000,000)` micro-USD before any provider call, under one database lock, on top of the 60-per-hour limit per user. Settlement is idempotent; a conflicting second value is refused and the first stays. When any attempt's cost is unknown the full reservation is kept. This is an estimate from configured prices, **not a guaranteed dollar cap**. Whether the Anthropic console limit is a hard cap has not been verified.
- **One path to a provider.** `runModelAction` in `lib/audit.ts` reserves, writes a durable attempt marker, calls the provider, and writes one `audit_log` row per attempt, success or failure. If the audit row can't be written the result is withheld and nothing is settled.
- **Expiry is exact; deletion is eligibility.** An expired guest is refused on every request. Its data is deleted when cleanup next runs: on a new guest sign-in, or `pnpm guests:cleanup`. Nothing promises deletion at a fixed age.
- **Client address.** Read only on Vercel (`VERCEL=1`) from `x-vercel-forwarded-for`, which the platform sets (Vercel docs, "Request headers", read Nov 13). Elsewhere no forwarding header is trusted and all such requests share one bucket. Only a keyed hash is stored.

**Deviation: notice wording (REQ-FUNC-008).** The SRS notice says audio is sent to a speech provider. Voice is cut, so the notice (version `typed-1`, text in `lib/auth.ts`) says the build collects no audio and that a hand-off submitted for AI scoring is stored in the prototype's database and sent to Anthropic's Claude. The wording is a draft for Sim's review (D10). It has no retention sentence yet. If voice returns, the notice is rewritten and versioned before any audio is collected. L1.2 itself makes no model call; that sentence describes the scoring flow B4 will add.

**Schema: `db/migrations/0002_guest_access.sql`.** Not from the SDD. Adds `profiles.notice_version`, `guest_profiles`, `access_limits` (one row), `model_prices`, `model_usage`, and the functions `create_guest`, `reserve_model_action`, `start_model_attempt`, `settle_model_action`, `cleanup_expired_guests`, `microusd_for_tokens`, `model_cost_microusd`. `0001` and `reserve_action` are unchanged. `model_usage.attempts_reserved` and `start_model_attempt` were added during implementation so the database itself refuses more provider attempts than were reserved.

**Ships closed.** The migration sets the kill switch on, both budgets 0, both guest-creation limits 0, no session lifetime, and no model prices. In that state "Continue as Guest" answers "Guest access is not open yet." and no model action can be reserved. No proposed number is in code or in a migration. An approved value is applied with an `update access_limits …` and recorded here.

**What stays after a guest is deleted.** `model_usage` keeps the profile id, flow and cost numbers. `audit_log` keeps the profile id, an input reference, and the model output; scoring output will include evidence quotes, so short fragments of submitted text remain (D4). Neither holds a name or an address hash.

**File boundary, extended with Sim's approval.** `lib/db.ts`, `app/api/notice/accept/route.ts`, `db/migrations/0002_guest_access.sql`, `scripts/guests-cleanup.ts`, `package.json` (one script), `.env.example` (`MODEL_KILL_SWITCH`, from SDD §2.2), and four test files. One crossing found during the work: `tests/db/schema.test.ts` (L1.1) pins the exact table and migration lists, so it now lists the four new tables and `0002`.

**Changed from the approved plan.** The reservation amount is computed in SQL from the price table, not in TypeScript, so a caller can't under-reserve. The unit guard runs after input validation because it needs the validated `unitId`. The single-guest concurrency test uses 70 simultaneous calls, not 80, to leave room in a default 100-connection Postgres.

**Open decisions (none approved).** D1 guest session lifetime (proposal 7 days). D2 when expired data becomes eligible for deletion (proposal: at expiry). D3 cleanup trigger (proposal: sign-ins plus the manual command; alternative a daily Vercel cron). D4 retained audit quotes. D5 new guests per address per hour (proposal 10). D6 new guests per hour overall (proposal 100). D7 rolling 24-hour budget estimate (proposal US$5). D8 total budget estimate (proposal US$30). D9 model prices, verified token bounds, and what the console limit guarantees (B4). D10 notice wording and retention sentence. D11 guest educator in E6 and B6. Guest login needs D1, D5 and D6; paid calls need D7-D9.

**Measured.** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 234 passed (122 before; 61 unit and 51 database tests added; 78 database tests in all on local Postgres 17). The concurrency tests block every call on one advisory lock across separate connections before releasing. `pnpm db:migrate` twice and `pnpm seed` on the local database: `0002` applied once; 26 profiles, 12 seeded attempts, 25 + 17 incident reports.

**Not run.** `pnpm build` and any browser check: there is no `app/layout.tsx` until L1.3, so the login and notice pages are typechecked only.

## 2026-11-13 — Guest limits approved; L1.3 built; browser results (Sim)

**Approved by Sim (D1, D5, D6).** Guest session lifetime 7 days (`guest_session_hours = 168`), 10 new guests per address per hour, 100 new guests per hour overall. Applied to the **local** database on Nov 13 with one `update access_limits`. The hosted database does not exist yet and gets the same update at L2.1, only after Sim has seen the browser results below. The model kill switch stays on, both model budgets stay 0, and `model_prices` stays empty.

**What the approval covers.** Seven days is when a session stops working. It is not a promise that data is deleted after seven days. Cleanup behavior (D2, D3) and the retention sentence in the notice (D10) must be final before public access. D4 and D7-D11 are still open.

**L1.3 (commit `08909da`; F007, F009, F116, N041, N042).** `app/layout.tsx` with a training-only footer on every screen, `components/shared/` (`SyntheticBanner`, `NotReviewedBadge`, `TrainingFooter`), `/limitations`, `GET /api/health`.
- **Health contract.** No spec gives the response shape. It returns `{ "status": "ok" }` after one `select 1`, or the SDD §5 error shape with `upstream` and 503. No detail, no secrets. Sim to confirm.
- **Limitations and footer copy are drafts** written from the SRS §8 assumptions, the CHANGELOG and the back-test records; no spec gives the text. The back-test numbers on the page are the 10-seed means, labeled measured, next to the design targets.
- **Outside the ticket's file list:** `app/page.tsx` (the root redirects to `/login`; without it the site root is a 404), `app/globals.css`, `tests/unit/app-copy.test.ts`, and `tsconfig.json` (rewritten by `next build`, which added `.next/dev/types/**/*.ts` to `include`).
- L1.3 was built on Sim's instruction to continue, without a separate Plan Mode approval.

**Measured.** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 239 passed (234 before, 5 added). `pnpm build`: passed for the first time; routes `/`, `/login`, `/notice`, `/limitations`, `/api/health`, `/api/notice/accept`.

**Browser results (local dev server, built-in browser, Nov 13).**
- Guest creation: "Continue as Guest — Learner" created one synthetic profile on 4-West, expiring exactly 7 days after creation, with a 64-character address hash. The session cookies are not readable from page script.
- Session reuse: a second click on the same button created no new profile and went straight on.
- Learner and educator together: the educator button created a second profile; both sessions then worked side by side, each resolving to its own profile.
- Notice: the page shows the six `typed-1` lines. Accepting recorded version and server time on that profile only; the other profile stayed unaccepted until its own acceptance. A repeat returned the original timestamp. A missing selector, `as: "admin"`, and a body with a `profileId` were each refused with 400.
- Origin: a POST with no Origin, a foreign Origin, or `Origin: null` got 403; same-origin with no cookie or a forged cookie got 401.
- Expired session: after the learner guest's expiry was moved into the past, `/notice?as=learner` redirected to `/login` and the API answered 401 while the browser still held the cookie. The educator session was unaffected. The next learner sign-in created a new profile and showed the notice again.
- Sign-in limit: with 10 guests in the address bucket, an 11th sign-in showed "Too many guest sign-ins right now. Try again later." as an alert. An existing session still signed in at the limit.
- `/limitations`, the footer and `/api/health` (200, `no-store`) rendered as written. No server errors in the dev log.

**Not testable in a browser yet.** Private attempt access and the hourly practice-limit message ("You've reached the practice limit for this hour. Try again later.") need attempt routes, which arrive with A5 and B4. Both are covered by the unit and database tests only. `/learn` and `/educator` are 404 until A3 and E5, so a guest lands on a 404 after accepting the notice. The "Guest access is not open yet." message was not seen in a browser, because the local limits are now open; it is covered by database tests. Nothing was tested on Vercel, so the platform address header is untested in practice.

**Local test data.** The guests created for these tests were expired and removed with `pnpm guests:cleanup`; the local database is back to 26 profiles.

## 2026-11-13 — Placeholder pages at `/learn` and `/educator` (Sim reported the 404)

After sign-in and the notice, a guest landed on a 404 because `/learn` (A3) and `/educator` (E5) are not built. Both paths now have a placeholder page that says so plainly. Each is guarded by `requirePageSession` in the new `lib/page-session.ts`: no session redirects to `/login`, an unaccepted notice to `/notice`. A3 and E5 replace the page bodies and keep the guard. These files sit in the A3 and E5 boundaries and were added early at Sim's report. Checked in the browser: both render for a signed-in guest; without a cookie both answer 307 to `/login`. `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 239 passed.

## 2026-11-13 — Visual restyle from Figma Make (Sim)

Sim had Figma Make restyle the existing screens and returned a zip. It was reviewed file by file before anything was copied.

- **Taken (16 files):** `app/globals.css` (plain CSS, custom properties, no Tailwind, no UI library, no remote fonts or URLs), class names and wrappers in the login, notice, limitations, learner and educator pages, icons in `SyntheticBanner` and `NotReviewedBadge`, layout classes in `TrainingFooter`, and six new presentational components: `components/ui/StateIcon.tsx`, `components/educator/EducatorDashboardPreview.tsx`, `AlertDrilldownPreview.tsx`, `components/learner/ScenarioListPreview.tsx`, `ChartPreview.tsx`, `ResultsPreview.tsx`. No visible text, form action, fetch call, redirect or guard changed.
- **Changed on the way in:** Figma's `/educator` page rendered the dashboard preview with invented levels and sentences, and `/learn` rendered a scenario card with a button that does nothing. A mock Alert on a live page would read as a result, so both pages keep the new styling and show no preview data. The preview components stay unused until E5, A3 and B5 pass them real values.
- **Not taken:** the `next.config.ts` edit (allows Figma's preview origin) and the `.figma/` folder (Figma Make's own install and dev scripts and its handoff). Add them only if the repo is to be re-imported into Figma Make through Git.
- **Still to do when wiring:** the Alert banner text must come from `lib/warning/display.ts`, not from a prop written by hand; the huddle box shows "110 words maximum" but enforces nothing yet; Edit and Approve are unwired and must stay closed to guests (D11); "Inter" is named in the font stack but not loaded, so system fonts are used.
- **Measured.** `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 239 passed; `pnpm build` passed. Browser: login (with the limit alert), notice, limitations, learner and educator pages render; sign-in still reaches `/learn`; no horizontal scroll at 375 px; no console errors.

## 2026-11-13 — E4 warning loader, stored snapshots, warning API (Sim)

Commits `232145c` and `0a85743`. REQ-FUNC-125. Sim's decisions from the E4 planning review, plus four points from a reviewer check that were confirmed against the code. No threshold, constant or warning rule changed; rule version stays `uew-1.0`.

**Decisions**
- **Warnings are computed by `pnpm seed`, never during a request.** Seed step 7 builds the inputs at `DEMO_AS_OF`, runs `evaluateUnitWarning`, and stores one snapshot per unit and cue family in `unit_warnings` (8 rows). The API and the educator pages only read those rows. This narrows SDD §9.3, which has the loader compute on read.
- **Missing snapshot means "unavailable".** `GET /api/educator/unit-warnings?unitId=` answers 503 `upstream` with "Early warning data is not available yet." when the rows are missing, incomplete, altered (the stored body no longer matches its hash), or `DEMO_AS_OF` is unset. Nothing is created during the request. The message has no spec text.
- **3 North is a page-loaded card: an intentional exception to the unit guard.** The API stays limited to the educator's own unit. `readSuppressedDemoCard` takes no unit from the caller: the unit is the constant `DEMO_SUPPRESSED_UNIT` ("3 North Telemetry"), it must have `is_demo = true`, and only `{ unitName, note: "Not shown: group too small" }` is returned. E5 renders it.
- **`GET /api/educator/unit-warnings/:id` is deferred to E5, not done.** E5 may use a server page that reads the stored snapshot by id, with the same educator, notice and unit checks. If it does not need the route, the SDD deviation is recorded then.
- **Read functions take the session, not a unit id.** They refuse anything but an educator with the notice accepted and a unit, so calling the loader directly can't skip the checks.

**Definitions (no spec gives these)**
- **Cues:** critical items of `approved` hand-off keys whose scenario is `approved` and has `scenarios.unit_id` equal to the unit. Bed 12 belongs to 4-West, so 3 North has no applicable key and no cues. It does not borrow the Bed 12 key.
- **Counted attempts:** hand-off attempts with `status = 'submitted'`, `scoring_status = 'succeeded'`, `submitted_at <= asOf`, by learner profiles of the unit, on those scenarios. Demo units read only `is_synthetic_seed` attempts (SDD §9.3).
- **`pendingReview`:** `feedback_items.needs_review and reviewed_at is null` (REQ-FUNC-078). B4 must set `needs_review` on descendants that hold on a pending parent.
- **`simulationLastAt`:** latest `submitted_at` among the counted attempts, or null.
- **Training roster:** profiles with role `learner` assigned to the unit, not counting temporary guest profiles. Seeded fixtures count whether or not they have attempts: 17 on 4-West (12 synthetic, 5 judge), 6 on 3 North.
- **`suppression`:** `group_below_minimum` when the roster is under `MIN_GROUP_SIZE`; `no_applicable_key` when the roster is large enough but no key belongs to the unit (never shown as "group too small"); otherwise null. The API's `suppressed` is true for either. Per-cue suppression under 10 active learners stays in `display.ts`.
- **`displayPercent`:** "about N%" for a rounded value, "under 5%" or "over 95%" for the bands, null when no critical cue of the family is displayable.
- **Evidence hash:** SHA-256 of the key-sorted JSON of rule version, family result, unit facts and the constants used. Stored in `summary_json.evidenceHash`. A row counts as unchanged only when its stored body hashes to the new evidence.

**From the reviewer check**
- **No heartbeat clamping.** The stored `last_heartbeat_at` is passed to the rule as is. A heartbeat after `asOf`, or no feed row, counts as a missing feed (level capped at Watch, feed named). The seed writes the heartbeat as `DEMO_AS_OF`. Rebuilding feed health at an earlier instant is not supported with one timestamp column.
- **One transaction for all snapshots.** An advisory lock serializes every computation, first-time creation included. Existing rows are locked `for update` before the inputs are read; a huddle insert waits on that lock through its foreign key. If any row whose evidence would change has a huddle (draft or approved), the seed throws and no snapshot changes, for any family or unit. Seed steps 1-6 commit separately as before (KNOWN_ISSUES S1), so after a refusal the stored snapshots are older than the seed data until Sim resolves the huddles.
- **Inputs are read in one SQL statement per unit,** so every part comes from the same database snapshot.
- **`banner_shown_at` is never written by the seed.** Computing a snapshot is not showing a banner. Whether a family qualifies is the `banner` flag in the snapshot. Reads are read-only, so nothing records a display event in this build and the 7-day banner cooldown (REQ-FUNC-091) has no history to act on in the fixed-date demo. The pure-function tests still cover it.

**Constraint on E6.** The huddle insert must re-read its warning under lock in its own transaction and store the `evidenceHash` it was generated from. E4's lock orders the two transactions; it can't know what a generator read earlier.

**Files.** `lib/warning/load.ts`, `app/api/educator/unit-warnings/route.ts`, `tests/db/warning-load.test.ts`. Outside the ticket's file list: `lib/warning/api.ts` (route options and handler, kept out of `load.ts` so the seed does not load `lib/api.ts`; not in the approved plan), and, approved by Sim, `scripts/seed.ts` and `tests/db/seed.test.ts`.

**Measured (local Postgres, Nov 13).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/db/warning-load.test.ts`: 27 passed, four runs in a row. `pnpm vitest run`: 267 passed (239 before; 27 in the new file, 1 added to the seed test). `pnpm build`: passed, new route `/api/educator/unit-warnings`. `pnpm db:migrate && pnpm seed` twice on the local database: 8 snapshots, 4-West deterioration Alert, fall safety Watch, hand-off and medication None, 3 North all None; all 8 rows carry the first run's transaction id after the second run and after the browser GETs. The three concurrency tests confirm in `pg_locks` that the calls were blocked together before release.

**Browser (local dev server, guest educator).** Before the notice: 403 "Accept the training notice to continue." After it: 200 with the Alert ("about 75%", trend 4 against a baseline mean of 0.875), `no-store`. A 3 North unit id: 403. No unit id, or an extra parameter: 400. No server errors in the dev log.

**Not run.** Nothing on Vercel or a hosted database. The 503 "unavailable" answer was not seen in a browser (tests only). The 3 North card has no page yet (E5), so the check that rendered HTML and page data hold no hidden 3 North details is owed by E5. The end-of-module subagent spec review (`CLAUDE.md` §7) was not run.

## 2026-11-13 — E5 educator dashboard, Alert banner, drill-down (Sim)

Commits `531f4ca` and `d08a845`. REQ-FUNC-084, 085, 086, 090; the pages also carry F087, F088, F089 and F125. Sim's decisions from the E5 planning review on Nov 13. No threshold, constant, warning rule, schema or clinical content changed; rule version stays `uew-1.0`.

**Decisions**
- **File boundary extended** to `lib/warning/load.ts` and `tests/db/warning-load.test.ts` for `readWarningDetail(sql, session, id)`.
- **Temporary deviation from `06a` §7.3: the banner button reads "Review evidence",** not "Review evidence and draft huddle". It links to the drill-down, which shows the recommendation and responsible role and then "Huddle drafting is not available yet." There is no text box, Edit or Approve. E6 restores the spec label once drafting works for the current user's permissions. Guest educators stay read-only unless an explicitly approved sandbox permits drafting (D11).
- **`GET /api/educator/unit-warnings/:id` is deferred, not done** (SDD §5.1 lists it). The drill-down is a server page that calls `readWarningDetail`. Revisit when a client or integration needs the route.
- **Suppression covers the whole detail.** When the unit view is withheld, `evidence` is null: no level, count, percentage or incident figure leaves the reader. A cue under the minimum group carries only the fixed note.
- **Signal B is validated by its stored state.** `fires` or `quiet` needs as many weekly counts as the stored `INCIDENT_BASELINE_WEEKS`, plus mean, SD and threshold. `insufficient_baseline` or `unavailable` must have none of them. Anything else answers unavailable (`incomplete_snapshot`).

**What was built**
- `readWarningDetail`: educator, accepted notice and own unit only. A malformed id, an unknown id and another unit's id all answer the same `not_found`, whatever the configuration. It reads the stored snapshot (hash-checked as in E4), returns the stored constants, the eight baseline counts, mean, SD, threshold, `asOf`, time zone and the row's rule version. It never evaluates and never writes.
- `/educator`: synthetic-data label, fixed-date label, the F090 sentence, up to two Alert banners with the text from `display.ts`, the incident trend, four family cards with level, role and action, and the 3 North card (unit name and "Not shown: group too small" only).
- `/educator/alerts/:id`: both signals with state, time windows, per-cue rounded percentages and index, the baseline figures, assumptions from the stored constants, recommendation, responsible role. Works for all four families of the unit, whatever their level.
- Both pages show "Early warning data is not available yet." when nothing valid is stored.

**Outside the plan, small.** `readUnitWarnings` now also returns the unit's stored time zone, needed for the date label. `components/educator/labels.ts` is new. The two Figma preview components were renamed (`EducatorDashboard.tsx`, `AlertDrilldown.tsx`) and rewritten to take the real view types.

**Draft copy with no spec text (Sim to confirm).** The date label ("Demo date: fixed at Thu, Nov 19, 2026, 6:00 PM PST. This view does not change with today's date."), "No Alert" and its sentence, the card lines ("Practice results: …", "Incident reports this week: …"), the signal state labels, "Weighted miss index (CVI)", the assumptions list, "Not shown: no approved scoring key applies to this unit.", "View details", "Other demo unit", and "Huddle drafting is not available yet." (Sim's wording).

**Observed.** Two critical cues of the deterioration family show "about 75%" and index 1.5 in the drill-down: H4 and H5 (blocked follows H4, CHANGELOG 2026-11-12 A2). Cues are listed as "Critical cue 1…6" because the snapshot holds item ids, not labels.

**Measured (local Postgres, Nov 13).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/db/warning-load.test.ts`: 36 passed (27 before), twice in a row. `pnpm vitest run`: 295 passed, 16 files (267 before; 9 database tests and 19 unit tests added). `pnpm build`: passed; routes now include `/educator/alerts/[id]`.

**Browser (local dev server, guest educator, Nov 13).**
- `/educator`: Alert banner for recognizing deterioration with "about 75%", incident trend 4 against a baseline mean of 0.875 and threshold 2.875; fall safety Watch (3 against 0.375, threshold 2.375); hand-off and medication None; 3 North card; date label; F090 sentence. These match `06a` §7 apart from the logged banner wording and date deviations.
- Drill-down from "Review evidence": 12 active learners, about 75%, index 1.5 against 1.2; this week 4; baseline weeks 1, 0, 1, 2, 1, 1, 0, 1; mean 0.875; SD 0.599; threshold above 2.875; role and action; no text box, button or form on the page.
- A 3 North warning id, a random id and a malformed id each answered 404, and the 404 body held nothing about 3 North. Without a cookie or with a forged cookie both pages answered 307 to `/login`.
- The served page holds "3 North" twice (HTML and page data), each time with the name and the note only.
- No horizontal scroll at 375 px on either page. No server errors in the dev log; the only console errors were the deliberate 404 requests.
- Unavailable state: with the dev server started once with `DEMO_AS_OF=2026-11-18T23:59:00-08:00`, both pages showed "Early warning data is not available yet." and a 3 North id still answered 404. The normal server was restored afterwards.

**Not run.** Nothing on Vercel or a hosted database. A learner-only cookie and an unaccepted notice were not tried on these two pages in a browser (the page guard is unchanged from L1.3, and the reader refuses both in the database tests). The suppressed-own-unit page state is covered by tests only: no guest is assigned to 3 North. The end-of-module subagent spec review (`CLAUDE.md` §7) was not run.

## 2026-11-13 — E5 spec review and three fixes (approved by Sim)

Commit `39e4d7f`. The end-of-module subagent review (`CLAUDE.md` §7) ran against SRS REQ-FUNC-084 to 091 and 125, SDD §5.6 and §9.3, `06a` §7 and the guardrails. It found no data leak, access gap, write or recomputation in the reader or the pages. Each finding was checked against the code before acting. No threshold, constant or rule changed.

- **Fixed: a suppressed own unit dropped three labels (REQ-FUNC-090, 125).** `/educator` showed only "Not shown: group too small" for a suppressed unit. It now also shows "Not for employment, evaluation, or disciplinary use.", the synthetic-data label and the fixed-date label, and still no level, count, percentage, family or link. The seeded demo never reaches this state: no guest is assigned to 3 North.
- **Fixed: a hidden cue carried a pending-review count (REQ-FUNC-087).** A cue under 10 active learners kept `excludedPendingReview` in the view and showed it in the drill-down. The hidden-cue shape is now the item id and the fixed note only. Shown cues keep the count (REQ-FUNC-078). `lib/warning/display.ts` is an E3 file; Sim approved the change.
- **Fixed: "2-minute" removed from the Alert recommendation (REQ-FUNC-086).** The text was "run a 2-minute pre-shift huddle". The duration appears only in `01_Master_Context_Manifest` (history, not a contract); SDD §10 sizes the huddle at 110 words, about 45 seconds. It now reads "Review the evidence, then run a pre-shift huddle on this cue." Also an E3 file, approved by Sim.
- **Logged, not fixed (KNOWN_ISSUES K13).** Percent rounding and the banner's "past 7 days" read the current `PERCENT_ROUNDING` and `ALERT_PAIRING_DAYS` on every read, not values stored with the snapshot. The constants are locked, so nothing differs today.
- **Left as is.** The role reads "Unit nurse educator" where REQ-FUNC-086 says "unit educator". An educator profile with no unit would get an error page, not a notice; no such profile can sign in.

**Measured (local Postgres, Nov 13).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 301 passed, 16 files (295 before; 6 added in `tests/unit/educator-dashboard.test.ts`). `tests/db/warning-load.test.ts`: 36 passed. `pnpm build`: passed. Browser, local dev server: the dashboard still shows the Alert and both labels; the dashboard and drill-down show the new recommendation text and "2-minute" appears nowhere; no console errors.

**Not run.** The suppressed-own-unit page in a browser (render test only). Nothing on Vercel.

## 2026-11-14 — L2.1 deploy: live on Vercel, verified, hosted guest access closed again (Sim)

Commits `5fc58d4` and `1e0fdfa`. REQ-NONFUNC-039 (ticket), extended by Sim to REQ-NONFUNC-040. Sim's decisions from the L2.1 planning review on Nov 13-14. No threshold, constant, warning rule, schema or clinical content changed.

**Two separate results. Keep them apart.**
- **Deployment verified.** The app runs at `https://shiftready-mauve.vercel.app` against a hosted Supabase Postgres, and a guest educator saw the seeded 4-West Alert there.
- **Public-access gate (Sun Nov 15) is still blocked.** Hosted guest creation was opened only for the check and closed again. A visitor now sees "Guest access is not open yet." D2, D3 and D10 must be settled before it is reopened for judges. One temporary successful check does not meet the gate.

**Decisions**
- **File boundary extended** to `lib/db.ts` (`prepare: false`), `.env.example`, `.gitignore` (`.env.hosted*`) and `.github/workflows/keep-alive.yml`.
- **The hosted app uses Supabase's session pooler (port 5432), not the transaction pooler.** This reverses Sim's first choice (transaction pooler, port 6543) after measurement; see the finding below. `prepare: false` stays in `lib/db.ts`; it passed the same checks on the session pooler. `max_pipeline: 0` was ruled out by Sim as a workaround and was not tested.
- **No `ANTHROPIC_API_KEY` on Vercel.** Nothing reads it before B4. `MODEL_KILL_SWITCH=true` is set, the database kill switch is on, both budgets are 0 and `model_prices` is empty. REQ-NONFUNC-039 (hard spending caps on all API accounts) is therefore **not yet exercised**: no Anthropic key exists for this deployment. The cap is set when the key is created (B4, D7-D9).
- **Secrets.** Sim entered every connection string and the new `SESSION_SECRET` (generated for Vercel, not the local one). The hosted connection strings sit in two git-ignored local files, `.env.hosted` (5432) and `.env.hosted.tx` (6543), used as `pnpm tsx --env-file=.env.hosted scripts/<name>.ts`.
- **Incident: the first database password was typed on a command line** and shown in the terminal during setup. Sim reset it before the hosted database was migrated. The old password never worked in a URI (unencoded symbols).

**Finding (measured Nov 14): the transaction pooler is unsafe with `postgres` 4.1.0.** Throwaway read-only scripts (deleted, not committed) ran the same query patterns through both poolers, all with `prepare: false`:

| Pattern | Transaction pooler 6543 (3 runs) | Session pooler 5432 |
|---|---|---|
| 5 or 6 queries at once on 5 connections | pass | pass |
| 20 queries at once on 5 connections | wrong result every run (for example a query for 12 received 18); 2 to 8 of 20 returned | pass |
| 2 queries at once on 1 connection | stalled every run | pass |
| 20 unparameterized queries at once on 5 connections | stalled once, wrong result twice | pass |
| 20 queries at once on 20 connections | pass | pass |
| 20 transactions at once on 5 connections | pass | pass |
| 20 queries one after another | pass | pass |

The failures appear when more queries are in flight than connections, so several go down one connection back to back. The cause inside the pooler or the client was not investigated. On the session pooler the full check also passed: transaction rollback (marker row gone), and `pg_advisory_xact_lock` blocking a second transaction (waiter seen in `pg_locks`, nothing left held).

**Hosting facts (read, not assumed).** Vercel function region `sfo1` (from the `x-vercel-id` header on every dynamic route). Supabase region `us-west-1`, PostgreSQL 17.11, `max_connections` 60, compute Nano, pooler pool size 15, max client connections 200. On the session pooler each open client connection holds one of the 15; `lib/db.ts` opens up to 5 per server instance, so three fully busy instances use all 15. Accepted for the judging load; not load-tested.

**Hosted database.** `pnpm db:migrate`: `Applied: 0001_lean_schema.sql, 0002_guest_access.sql`. `pnpm seed` with `DEMO_AS_OF=2026-11-19T18:00:00-08:00`: 2 units, 26 profiles, 20 chart lines, 11 key items, 12 seeded attempts, 25 + 17 incident reports, 8 snapshots (4-West deterioration Alert, fall safety Watch, others None). Vercel holds the same `DEMO_AS_OF` (C07). Earlier attempts that printed "No pending migrations." had run against the local database because `DATABASE_URL` was not set in that shell; the local database was reseeded with identical values and nothing else changed.

**Closed-state checks on the live URL (before opening).** `/api/health`: 200, `{"status":"ok"}`, `cache-control: no-store`, dynamic route. Both guest buttons: "Guest access is not open yet." (first time seen in a browser). `/educator`, `/learn`, `/educator/alerts/abc` without a cookie: 307 to `/login`. Warning API without a cookie: 401. `/limitations` and the footer render. Hosted `access_limits` read back: kill switch on, budgets 0, guest creation 0 and 0, session hours null; 0 guests.

**Open, verify, close (Nov 14, about 21:08-21:11 Pacific; one sitting).** The close statement was prepared in a second SQL editor tab before access was opened. Column names were read from the hosted `information_schema` first.
- Opened by Sim: `guest_session_hours = 168`, `guest_creates_per_addr_per_hour = 10`, `guest_creates_per_hour = 100` (D1, D5, D6). Kill switch and budgets untouched.
- Guest educator: notice, then `/educator` with the deterioration Alert ("about 75%", 4 against mean 0.875, threshold 2.875), fall safety Watch (3 against 0.375, threshold 2.375), hand-off and medication None, the 3 North card (name and note only), the fixed-date label and the F090 sentence. Drill-down: 12 active learners, two cues at about 75% with index 1.5, baseline weeks 1, 0, 1, 2, 1, 1, 0, 1, mean 0.875, SD 0.599, threshold above 2.875, "Huddle drafting is not available yet.", no form or button. A 3 North warning id, a random id and a malformed id: 404, nothing about 3 North in the body. Warning API without a unit id: 400. No horizontal scroll at 375 px.
- Guest learner: notice, then `/learn`; the educator session kept working beside it.
- Guest rows: each on 4-West, synthetic, expiring exactly 7 days after creation, with a 64-character address hash (first real test of `x-vercel-forwarded-for`; both rows share one hash).
- **Test sessions tied to profile ids by the session, not by creation time.** The cookies are not readable from page script, so the planned cookie decode was not possible. Instead each session's `acceptedAt` from `POST /api/notice/accept` was matched to `profiles.notice_accepted_at`: educator 05:08:59.280Z to `cdee8718-7c65-4298-b898-b5cd16d4d556`, learner 05:09:41.209Z to `ebd4af26-08f0-43f9-bc3d-12116de9d5d1` (UTC, Nov 15). Each matched exactly one guest row of the right role, and the table held exactly these two guests.
- Closed by Sim: `guest_creates_per_hour = 0`, `guest_creates_per_addr_per_hour = 0`, `guest_session_hours = null`. Read back afterwards: those values, kill switch on, budgets 0.
- Revoked by Sim, by id only: the two recorded rows in `guest_profiles` had `expires_at` set to `now()`. There is no dedicated revoke function; this is the Nov 13 local method scoped to recorded ids.
- Verified with the browser still holding both cookies: `/educator`, `/learn`, the drill-down and both notice pages redirect to `/login`; `POST /api/notice/accept` for either role and the warning API answer 401.
- `guests:cleanup` against the hosted database: "Removed 2 expired guest profile(s)." Afterwards: 0 guests, 26 profiles, neither test id in `profiles` or `guest_profiles`, 12 seeded attempts, 8 snapshots, 0 `audit_log` rows.
- A new sign-in after closing: "Guest access is not open yet."

**Keep-alive (REQ-NONFUNC-040).** `.github/workflows/keep-alive.yml` calls `$LIVE_URL/api/health` (repository variable `LIVE_URL`, set to the production origin). Cron `17 9 */2 * *`: cron cannot say "every 48 hours", so gaps are 48 hours, or 24 across a month boundary. It sends nothing after 2026-12-15, has a manual trigger, a 20-second request timeout, 3 tries, and fails unless the answer is 200 with `{"status":"ok"}`. It creates no guest and calls no model. Scheduled runs need the file on the default branch (it is, since `5fc58d4`). Manual run 43680025163 on `1e0fdfa`: success, "Health check passed on attempt 1 (HTTP 200)." A failed run shows in the Actions tab; whether it also emails Sim depends on GitHub notification settings. The health route needed no change.

**Measured (local).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 301 passed, 16 files. `pnpm build`: passed; `/api/health` is dynamic.

**Not run.** A literal incognito window: the checks used the built-in browser pane, which held no cookies for the site before the first sign-in. Vercel's server logs were not read (Sim to check the Logs tab). The workflow's failure path and its after-Dec-15 branch were not triggered. No scheduled run has happened yet. No load test of the 15-connection pool. `max_pipeline: 0` on the transaction pooler. The 503 "not available yet" state and the suppressed-own-unit page on the hosted site.

## 2026-11-14 — A4 normalization: choices the SDD does not settle (Sim)

> **Superseded in part (Nov 15).** The entry dated 2026-11-15 below is current. Three things in this entry no longer hold: (1) typed digits do convert (`3 point 1` → `3.1`); (2) `normalize` is **not** idempotent, by Sim's decision; (3) **the "5,000 generated phrases" check cited here is withdrawn as evidence**: its random generator was faulty and barely varied, so it showed almost nothing. The valid generated-phrase evidence is the Nov 15 run on commit `1f5bc79` and later.

Commit `b4cc7cc`. REQ-FUNC-022, REQ-FUNC-051. `lib/normalize.ts`, `tests/unit/normalize.test.ts`. Contract: SDD §7.1. Sim approved the plan on Nov 14 with four corrections (irregular negatives named; number-phrase boundaries and multi-digit decimals defined and tested; fixtures tested against expected canonical forms; the B3 offset rule recorded). No threshold, constant, schema, prompt or clinical content changed. Nothing calls `normalize` yet.

**What it does, in order.** Unicode NFKC and typographic apostrophes to `'`; negatives expanded; lowercase; punctuation removed except a decimal point; spaces collapsed; number words to digits; listed variants mapped. One pure function with no imports, so the browser can use it later.

**Decisions (no spec text for any of these)**
- **Negatives.** SDD §7.1 names `isn't`, `can't`, `cannot` and the general `n't` rule. Added by name, because the general rule would leave a stump: `won't` → `will not`, `shan't` → `shall not`, `ain't` → `is not`. Also expanded when typed without the apostrophe: `cant`, and `dont`, `doesnt`, `didnt`, `isnt`, `arent`, `wasnt`, `werent`, `hasnt`, `havent`, `hadnt`, `wouldnt`, `couldnt`, `shouldnt`, `mustnt`, `neednt`. `wont` is left alone because it is also a word. Every negative keeps a separate `not` token.
- **Punctuation becomes a space,** not nothing: `84/50` → `84 50`, `72-year-old` → `72 year old`, `18:00` → `18 00`. Apostrophes are deleted (`patient's` → `patients`). A `.` is kept only between two digits; a leading `.5` becomes `0.5`; trailing zeros are left alone.
- **Number phrases.** A cardinal is 0-19, a tens word with an optional 1-9, or 1-9 "hundred" with an optional "and" and 1-99 (0 to 999). Reading is greedy from the left and stops at the first word that cannot extend the number: "ninety eighty eight" → `90 88`, "one twenty two" → `1 22`, "twenty one hundred" → `21 hundred`. A decimal is a cardinal in words, "point", and a run of digit words zero to nine: "three point one five" → `3.15`. "three point fifteen" → `3 point 15`.
- **A hyphen joins a number phrase; any other punctuation ends it.** "three point one, five minutes ago" → `3.1 5 minutes ago`, not `3.15`. This is a narrow reading of the SDD order (punctuation is still removed before numbers are converted, but the position of the removed mark stops a join). Found by a failing test during the work.
- **Changed from the approved plan: typed digits are never joined or rewritten.** The plan said `3 point 1` → `3.1`. With the punctuation rule above, that made a second pass change the result ("three, point one" → `3 point 1` → `3.1`). Only numbers written in words convert, which is what REQ-FUNC-022 names ("spoken forms"). `normalize(normalize(x)) = normalize(x)` now holds on every test case and on 5,000 generated phrases.
- **Variants are exactly the two SDD examples:** `k plus` → `k`, `milliequivalents` → `meq`. `K+` and `K⁺` reach `k` through the punctuation step.
- **Not converted (KNOWN_ISSUES C14):** "oh" for zero, digit-by-digit readings, "thousand", fractions, signs, thousands separators. None occurs in the Bed 12 values.

**Constraint on B1, B3, B5 (KNOWN_ISSUES C13).** Normalized text is for matching only. Its character offsets are not offsets into the submitted text, and it is not display text ("no one" → `no 1`). **B3 must map each match back to the original text and compare positions there, not reuse normalized offsets.** B5 shows quotes from the original text.

**Measured (Nov 14).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/normalize.test.ts`: 148 passed. `pnpm vitest run`: 449 passed, 17 files (301 before). `pnpm build`: passed. Fixtures: every Bed 12 cue phrase and allowed number, and the three seeded hand-off texts with their 30 quotes, equal canonical forms written by hand in the test; each quote is still a substring of its text.

**Not run.** No browser check (nothing calls the function). TS-12's "cue met" is tested against the cue groups in the scenario file, not through a live cue matcher, which does not exist in the lean build. The end-of-module subagent spec review (`CLAUDE.md` §7) was not run.

## 2026-11-14 — A4 follow-up: mixed decimals restored, allowlist documented, spec review (Sim)

> **Superseded in part (Nov 15).** The entry dated 2026-11-15 below is current. Sim did not approve the exception beside "point", and it is removed; idempotence is not kept; the allowlist is 18 words and plain `cant` and `wont` are not expanded. **The generated-phrase tests behind the 224 and 241 test counts in this entry are withdrawn as evidence** (faulty generator, see the Nov 15 entry). The listed cases and the review fixes in this entry still stand.

Commits `5ce9f29` and `075c581`. REQ-FUNC-022, REQ-FUNC-051. Same two files. Sim's instructions after reading the A4 result. **Where this entry and the A4 entry above disagree, this one is current.** No threshold, constant, schema, prompt or clinical content changed.

**Replaces two points of the entry above**
- **Typed digits convert again, as first approved.** `3 point 1`, `three point 1`, `3 point one` → `3.1`; `3 point one five` → `3.15`. The fraction is a run of digit words, or one single typed digit; `3 point 15` stays.
- **`wont` is expanded.** The entry above says it is left alone. See the allowlist below.

**Mixed decimals, punctuation boundaries and idempotence: one exception (Claude's resolution; Sim to confirm).** Sim asked for all three. They contradict each other on one kind of input. For "3, point 1": the boundary gives `3 point 1`; the decimal rule turns `3 point 1` into `3.1`; idempotence says the first result must not change. So one of them has to give way there. Kept: idempotence, typed decimals, and every punctuation boundary except this one. **A mark directly beside the word "point" does not stop a decimal:** "three, point one" → `3.1`. Cost: "hospital day 3. Point 1 on the list" → `hospital day 3.1 on the list` (KNOWN_ISSUES C15). Everywhere else a mark still ends the phrase: "three point one, five minutes ago" → `3.1 5 minutes ago`; "twenty, one" → `20 1`.

**Apostrophe-free allowlist (20 words, whole words only).** `dont`, `doesnt`, `didnt`, `isnt`, `arent`, `wasnt`, `werent`, `hasnt`, `havent`, `hadnt`, `wouldnt`, `couldnt`, `shouldnt`, `mightnt`, `mustnt`, `neednt`, and `cant` → `can not`, `wont` → `will not`, `shant` → `shall not`, `aint` → `is not`. Added in this follow-up: `wont`, `shant`, `aint`, `mightnt`. `cant` and `wont` are also ordinary words; they are expanded in every sense, because in a typed hand-off they are almost always the negatives and a lost `not` is the costlier mistake ("as is his wont" → `as is his will not`, C15). No other word ending in "nt" changes; 32 such words are tested.

**End-of-module subagent spec review (`CLAUDE.md` §7).** Read-only, against SRS F022, F051, F031, SDD §6.3, §7.1, §7.2, `06a` §2.3 and TS-12, Readiness U03 and the guardrails. The reviewer traced the code by hand and ran nothing, so each finding was run through the real function before acting.
- Clean: step order of §7.1; the §6.3 negation, correction and retraction words all survive; every Bed 12 cue phrase and allowed number; no Node API or import; nothing invented and no forbidden claim.
- **Fixed, confirmed by running:** (1) an apostrophe typed as `′`, `‛`, `ʻ` or `ʹ` lost the `not` ("can′t" → `can t`); these are now folded. (2) `10²` became `102`; superscripts, subscripts and one-character fractions now get a space first (`10 2`). (3) `5'10` became `510`; an apostrophe is now deleted only between two letters. (4) A soft hyphen split a word (`p atient`); invisible format characters are removed.
- **Found by the new test, not by the reviewer:** `´` never worked as an apostrophe, because NFKC turns it into a combining accent. Apostrophes are now folded before NFKC.
- **Not a bug:** the reviewer reported `.5.5` → `0.5 5`; the real output is `0.5.5`.
- **Passed on to B1 (KNOWN_ISSUES C13):** a plain substring match would find the quote number `3.1` inside `3.15` or `13.1`. SDD §7.2 step 3 requires the numeric token to match exactly; B1 must compare whole tokens for numbers.
- **Logged, not changed (C14):** a decimal comma (`3,1` → `3 1`), "twelve hundred" → `12 hundred`, `½` → `1 2`, accents are kept (`josé` does not match `jose`). `Object.hasOwn` needs Safari 15.4 or Chrome 93.
- The file header no longer says idempotence holds "for every x"; it says the tests are evidence, not proof.

**Records.** `HANDOFF.md` rewritten for the state after A4. `PROJECT_STATE.md` and `HANDOFF.md` now give the same next ticket, A3, and the same order for the rest of L3, taken from the Deps column: A3, A5, B1, B2, B3, B4, B5.

**Measured (local, on `075c581`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/normalize.test.ts`: 241 passed (148 on `b4cc7cc`, 224 on `5ce9f29`). `pnpm vitest run`: 542 passed, 17 files. `pnpm build`: passed.

**Not run.** No browser check (nothing calls the function). The review was not repeated after its fixes.

## 2026-11-15 — A4: punctuation boundaries without exception, accepted non-idempotence, `cant` and `wont` kept (Sim)

Commits `8219969` and `1f5bc79`. REQ-FUNC-022, REQ-FUNC-051. Same two files. Sim's decisions on Nov 15 after reading the follow-up above. **This entry is current. It replaces three points of the Nov 14 follow-up: the exception beside "point", the claim that idempotence is kept, and the 20-word allowlist with `cant` and `wont`.** No threshold, constant, schema, prompt or clinical content changed.

**Decisions (Sim)**
- **The punctuation exception is not approved and is removed.** Every mark except a hyphen ends a number phrase, with no exception: "3, point 1" → `3 point 1`; "three point. One" → `3 point 1`; "hospital day 3. Point 1 on the list" keeps `3 point 1`. Uninterrupted forms still convert: `3 point 1`, `three point 1`, `3 point one`, `three point one` → `3.1`; `three point one five` → `3.15`. A hyphen still joins (`eighty-four`, `three-point-one`).
- **Limited non-idempotence is accepted.** The removed mark is not in the output, so a second pass can join what the first kept apart: `3 point 1` → `3.1`. This happens only where removed punctuation sat inside what would otherwise be a decimal or a variant.
- **Callers normalize original text once, and never normalize a result** (KNOWN_ISSUES C15). B1 normalizes the submitted hand-off text and the model's quote each once, from their original strings.
- **Plain `cant` and `wont` are kept as typed.** Both are ordinary words. `can't` and `won't` with an apostrophe still expand, in any casing and with any of the apostrophe look-alikes. Expanding the plain forms needs a separately approved rule that reads the context. Consequence: "he wont eat" has no `not` token (C16).

**What Claude added to carry these out**
- **The same boundary rule for the variant.** "K, plus" → `k plus` (it was `k`); a second pass gives `k`. Before, a mark between the two words was ignored, which could drop a real word ("K. Plus he is tired" lost its "plus").
- **`NormalizedText` return type.** `normalize(normalize(x))` is now a type error, checked by `tsc` in the test file. It guards the direct mistake only: the brand is lost through a `string` parameter or variable, a template literal, a string method, or `normalize<string>(x)`. The file header says so.
- **Allowlist is 18 words:** the 16 regular forms plus `shant` and `aint`.

**Second focused subagent review (after `8219969`).** Read-only, by hand, on the five requirements above. Each finding was run through the real function.
- Clean: no path where a mark fails to stop a cardinal, a hundreds phrase, a decimal or the variant; the four mixed forms and the multi-digit form convert; plain `cant` and `wont` are untouched and the apostrophized forms expand; no invisible character left in either file; no caller of `normalize` outside its test.
- **Fixed, confirmed by running:** (1) a misplaced apostrophe left a plain negative that only a second pass expanded: "do'nt" → `dont`, then `do not` (also "is'nt", "can'not", "a'int", "sha'nt"). That was a second-pass change outside the accepted kind. These now expand on the first pass; `ca'nt` and `wo'nt` are named too. (2) Two more apostrophe look-alikes (reversed prime, modifier reversed comma) lost the `not`; now folded.
- **Corrected:** the header claimed a second pass "changes nothing else". It now says the tests find no other case, which is evidence, not proof.
- **Logged (C14):** `⒈5` (a digit-with-full-stop character) becomes `1.5`.
- **Left as is:** the allowlist test checks each of the 18 words and 34 words that must not change, but would not notice a 19th word added to the pattern.

**Two faults in my own earlier work, found this round**
- **The generated-phrase tests of Nov 14 were weaker than reported.** Their random generator lost precision in plain JS numbers and barely varied; with a 16-word vocabulary it produced no differing case at all. It is replaced by a 32-bit generator, and the test now asserts more than 2,000 distinct results. **The generated-phrase results reported on Nov 14 (commits `b4cc7cc`, `5ce9f29`, `075c581`) are withdrawn as evidence and replaced by the runs below.** Both Nov 14 entries and their Evidence Log rows now carry a note saying so. The hand-listed cases from those commits were unaffected.
- **Raw invisible characters were in `lib/normalize.ts`** (commit `075c581`): the editing tool stored `\u` escapes as the characters themselves. They worked but could not be seen. They are now built from named code points; the tests use escapes.

**Measured (local, on `1f5bc79`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/normalize.test.ts`: 275 passed (262 on `8219969`). `pnpm vitest run`: 576 passed, 17 files. `pnpm build`: passed. Tested together: a table of 10 accepted second-pass differences with their first, second and third results; every mark beside "point" in every mix of words and digits; on two sets of 5,000 generated phrases a second pass differs exactly where the first result holds `<integer> point <digit>` or `k plus`, and a third pass never differs.

**Not run.** No browser check (nothing calls the function). The review was not repeated a third time after `1f5bc79`.

**Accepted and closed (Sim, Nov 15).** Sim accepted the result, including the punctuation boundary for `k plus`, and asked for the type checks to be confirmed. Commit `76d8367` adds one test of compile-time cases, checked by `pnpm tsc --noEmit` (exit 0), with no change to `lib/normalize.ts`:
- **Accepted:** a `string` variable, a string literal, a template literal, a string expression.
- **Compatible with `string`:** a `NormalizedText` is assignable to `string`, works as an argument to a `string` parameter, and has every string method.
- **Not forgeable by accident:** a plain `string` is not assignable to `NormalizedText`.
- **Rejected:** a `NormalizedText` variable, a `NormalizedText` object field, and a nested `normalize(normalize(x))`.
- **Gaps, each shown to run a second pass:** `.slice()`, widening to `string`, a template literal around a result, and `normalize<string>(x)`. This is why C15 stays a rule for callers and not only a type.

`pnpm vitest run tests/unit/normalize.test.ts`: 276 passed. `pnpm vitest run`: 577 passed, 17 files. `pnpm build`: passed. **A4 is closed.** C15 (normalize original text once) and C16 (plain `cant`, `wont` carry no `not`) stay open in KNOWN_ISSUES for B1, B3 and B4.

## 2026-11-15 — A3 scenario list and Bed 12 chart view (Sim)

Commits `6512c98` and `200842a`. REQ-FUNC-011 (partly), 012, 014; the pages also carry REQ-FUNC-007, 009, 010 and 013. Sim approved the plan on Nov 15 with three corrections from a reviewer (leak tests with unique markers; the RecentAttempts wording; `HANDOFF.md` in the records and the review before closing). No threshold, constant, schema, prompt or clinical content changed. `content/` was not edited.

**Decisions (Sim)**
- **File boundary extended** beyond `app/(learner)/learn/` and `components/chart/` to `lib/scenarios.ts`, `components/learner/`, `app/globals.css` and two test files.
- **`GET /api/scenarios?type=` (SDD §5.1) is deferred, not built** (KNOWN_ISSUES C17). The pages are server components that call the reader.
- **REQ-FUNC-011 is only partly met.** A learner can open the scenario and read the chart. "Playable from start to finish" needs A5, B4 and B5.
- **`RecentAttempts` is deferred to A5/B5** (C18). Attempts already exist in the database; the later list must show only the signed-in learner's own.
- **`is_abnormal` is not shown, and no line is highlighted.** A highlight before submission would be a hint.
- **Visible numbering is "#1" to "#20"** as text. The CSS counter from the Figma restyle is removed, and the list is a plain list, so there is no second number.
- **The approved UI wording:** "Open chart", "No scenarios are available for your unit yet.", "Read the chart, then give your hand-off.", "Hand-off practice is not available yet.", headings "Learner practice", "Scenarios", "Patient chart", "Hand-off". All in `components/learner/labels.ts` or the two pages.

**What was built**
- `lib/scenarios.ts`: `listScenarios(sql, session)` and `readScenarioChart(sql, session, id)`. A learner session with the notice accepted and a unit is required. Own unit and `approved` only. A malformed id, an unknown id, another unit's scenario, a draft and a retired scenario all answer the same `not_found`. Every query names its columns; nothing reads `scenario_secrets`, the scoring key, `scenario_json`, the FHIR bundle, `chart_json`, attempts or feedback (C19).
- `/learn`: the scenario list. `/learn/scenarios/[id]`: the chart, 404 on `not_found`, and one sentence where A5's hand-off panel will go. No form, text box or button.
- `components/chart/ChartView.tsx`: synthetic banner, "Not clinically reviewed", 20 lines with section, label and value, and the provenance badge `FHIR R4 <ref> | LOINC <code>` (the LOINC part only when a code is stored; no badge when a line has no FHIR source).
- **Changed from the approved plan:** the reader does not read `scenario_json->>'reviewStatus'`. The "Not clinically reviewed" label is always shown, because no reviewer sign-off exists, so the field was not needed and reading no part of `scenario_json` is the smaller surface. The two Figma previews it replaces (`ChartPreview.tsx`, `ScenarioListPreview.tsx`) are deleted; `ResultsPreview.tsx` stays for B5.

**End-of-module subagent spec review (after `6512c98`).** Read-only, by hand. Clean on: access (guard before any read, unit only from the session, no difference between the `not_found` cases, no existence leak to a signed-out visitor), exposure of forbidden tables, numbering, badge format, Next.js 16 page rules, and invented items.
- **Fixed (`200842a`), confirmed in the browser first:** the `/learn` list named the patient without the synthetic-data banner (REQ-FUNC-007). The banner now shows once above the cards.
- **Fixed:** a test fixture claimed only Line #14 has a LOINC code. The importer stores one for seven Observation lines (#10, #12 to #17), as the browser showed. The fixture and a new database test now pin all seven.
- **Strengthened:** markers added for the remaining attempt columns, feedback, feedback items, educator reviews and other profiles' names (32 forbidden markers in all); the no-attempt test now covers the learner's own and another learner's attempt.
- **For Sim, nothing changed (KNOWN_ISSUES Q1 to Q4):** the scenario title names "Low Potassium" before submission; Line #11 wording differs between SRS §6.2 and `06a`; Line #1's badge shows "synthea-bed12"; only blood pressure is a trend.
- **Left as is:** a learner session with no unit gets the framework's error page, not a redirect (no such profile can sign in; same as E5). No test renders the two page files end to end; they are checked as source text and in the browser. Columns that can only hold fixed values or numbers carry no marker.

**Measured (local Postgres, on `200842a`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/db/scenarios.test.ts tests/unit/learner-pages.test.ts`: 64 passed. `pnpm vitest run`: 641 passed, 19 files (577 before). `pnpm build`: passed; new route `/learn/scenarios/[id]`.

**Browser (local dev server, guest learner, Nov 15).** `/learn`: the banner, the Bed 12 card with "Not clinically reviewed", "Open chart". Chart page: banner, review label, lines #1 to #20 in order, 14 provenance badges, Line #14 "K⁺ 3.1 mEq/L, repeat BMP pending" with `FHIR R4 Observation/obs-k-31 | LOINC 2823-3`, "Hand-off practice is not available yet.", no form or button. A random id and two malformed ids: 404. Without a cookie both pages redirect. The served HTML held none of 22 key, cue and scoring field names searched for. No horizontal scroll at 375 px on either page. No server errors; the only console errors were the deliberate 404 requests.

**Not run.** An unapproved scenario id and an educator-only cookie in a browser (database tests only: no unapproved scenario exists locally, and the learner cookie cannot be removed from page script). Nothing on Vercel: nothing is pushed. The review was not repeated after `200842a`.

## 2026-11-15 — Content decisions from the A3 review: neutral title, Line #11, Synthea id, vitals wording (Sim)

Commit `cf75cd4`. Sim's decisions on the four questions the A3 spec review raised (KNOWN_ISSUES Q1 to Q4). This is a **clinical content change**, made on Sim's instruction (`CLAUDE.md` §6: content in `content/` changes only when a ticket or Sim says so). No threshold, constant, warning rule or schema changed. Scenario version stays `1.0`.

**Q1. Neutral title before submission (done).**
- **Decision:** the scenario is "Bed 12: Patient hand-off" on the list and the chart before submission. The chart values stay visible, so the learner identifies the findings from the evidence. The descriptive title "Bed 12: Falling Pressure and Low Potassium" may appear on the results page after submission. It must not be exposed before submission through page metadata, accessibility labels or serialized page data.
- **Changed:** `content/scenarios/bed12.scenario.json`. `scenario.title` is the neutral title, so `scenarios.title` and everything that reads it are neutral. The descriptive title is `secrets.scriptJson.resultsTitle`, stored in `scenario_secrets.script_json`, with the rule beside it.
- **Why the secrets table, not `scenario_json`:** the first attempt put it in `scenario_json`, and an existing A2 test failed ("keeps cue phrases and allowed numbers out of scenario_json"). That test is right: `scenario_json` is display data (SDD §12) and "Low Potassium" is a finding. The test was left as it is and the title moved. `script_json` held `{}` because voice is cut; it now holds these two keys. This deviates from the A2 entry above ("`script_json` is `{}`").
- **Not built:** nothing reads `resultsTitle` yet. B5 may return it only for a submitted attempt owned by the caller (KNOWN_ISSUES C20).
- **Deviation from `06a`:** `06a` §2 uses the descriptive wording as the scenario heading. The spec is read-only; this entry is the correction.
- **Hosted database:** it still holds the old title and was not touched. It must be reseeded with the same `DEMO_AS_OF` before A3 is deployed (C20, C07). The local database was reseeded: 2 units, 26 profiles, 20 chart lines, 11 key items, 12 seeded attempts, the same warning levels.

**Q2. Line #11 (recorded, no change).** "Telemetry / Rhythm / Sinus tachycardia with new PVCs" is the approved demo wording. SRS §6.2 lists Line #11 as "PVC ectopy on telemetry"; `06a` §2.1 has the wording shown. This is a deliberate exception to the spec order (`CLAUDE.md` §2.4 puts the SRS above `06a`). The SRS is read-only for Claude, so this entry is the correction until Sim reconciles SRS §6.2 through the document-change process. A database test now pins the wording.

**Q3. Synthea identifier (approved, not started).** Sim approved replacing the Patient id `synthea-bed12` with a neutral synthetic identifier across the resource, references, seed and tests, and asked for the boundary extensions first. Nothing was edited. They are:
- `content/fhir/bed12.bundle.json`: the Patient `id` and every `Patient/synthea-bed12` reference (46 lines mention it).
- `content/charts/bed12.overlay.json` (`syntheaId`, Line #1 `fhirRef`), `content/scenarios/bed12.scenario.json` (`patientSyntheaId`).
- `tests/unit/chart-import.test.ts` (pins the id), `tests/db/scenarios.test.ts`.
- A reseed of the local and the hosted database.
- **Blocker 1:** `docs/06a_fhir_bundles.json` (119 lines) and SRS §6.3 carry the same id. Both are read-only for Claude, and `chart-import.test.ts` requires the content bundle to equal the `06a` bundle exactly. Either Sim changes those two documents, or the test is changed to allow exactly this one id difference. The second weakens a spec-conformance test and needs Sim's explicit yes.
- **Blocker 2:** the importer upserts patients on `synthea_id`. A new id creates a second patient and leaves the old patient and its 20 chart lines behind. Removing them is a delete on both databases and needs an approved step.
- **Not in scope unless Sim says so:** the column name `patients.synthea_id` and the script name `scripts/synthea-to-chart.ts`, which are SDD names (CHANGELOG 2026-11-12 A1).
- No neutral id has been chosen. A proposal for Sim: `synthetic-bed12`.

**Q4. Vitals wording (recorded, no content change).** The existing readings stay. The chart is described as "Vitals and blood-pressure trend": blood pressure is a four-value trend (Line #10); heart rate, respiratory rate, SpO₂ and temperature are single readings (Lines #12, #13). **REQ-FUNC-012 is partial** pending additional approved trend data. No screen carried the phrase "vitals trends", so no UI text changed; the wording is for records, the deck and the form answers (S1 to S3), which must not say "vitals trends". A test pins that Line #10 is the only trend.

**Tests added.** Title: the database and both readers return the neutral title, with no finding word in it; the descriptive title is only in `scenario_secrets`; no pre-submission source file names `resultsTitle`, `scenario_json`, `script_json` or `scenario_secrets`; page metadata is fixed text; no accessibility attribute carries a title; rendered list and chart hold the neutral title only while the chart values stay visible.

**Measured (local Postgres, on `cf75cd4`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 650 passed, 19 files (641 before). `pnpm build`: passed. Browser, local dev server, guest learner: the list card and the chart heading read "Bed 12: Patient hand-off"; browser tab titles are "Learner — ShiftReady" and "Scenario — ShiftReady"; the served HTML of both pages and the chart page's serialized page data hold no "Falling Pressure", "Low Potassium" or `resultsTitle`; no `aria-label`, `title` or `alt` attribute mentions Bed 12; Line #14 still shows "K⁺ 3.1 mEq/L, repeat BMP pending".

**Not run.** Nothing on Vercel or the hosted database. No subagent review of this change.

## 2026-11-15 — C21: `synthetic-bed12` approved; in-place rename prepared, rename deferred (Sim)

Commit `88e0d13`. Sim's decisions on Nov 15, replacing the open points of Q3 in the entry above. No content, spec, schema or database changed in this commit.

**Decisions (Sim)**
- **`synthetic-bed12` is the replacement identifier.**
- **Boundary:** the content and test files listed above, plus the exact matching identifier references in `docs/06a_fhir_bundles.json` and SRS §6.3. **The exact bundle-equality test stays.**
- **If those two documents cannot be edited, prepare the precise edits and defer the rename until they are applied.**
- **Prefer an in-place update** of the existing patient over deleting and recreating records. Handle fresh and already-seeded databases. Fail clearly if both identifiers exist.
- **No automatic deletion in the seed.**
- `patients.synthea_id` and `scripts/synthea-to-chart.ts` keep their names for this ticket.
- Test locally first. Hosted changes are a separately reviewed execution step.

**The two documents are inaccessible, so the rename is deferred.** `.claude/settings.json` denies Edit on `docs/03_SRS.md` and `docs/06a_fhir_bundles.json`, and `CLAUDE.md` §6 says not to use the shell to get around deny rules. The precise edits are in `patches/c21-synthetic-bed12-docs.patch`: 49 changed lines (3 in SRS §6.3, 46 in the `bed12` bundle), each differing from its original only in the identifier. It was generated without modifying either file, and `git apply --check` accepts it. Sim applies it with `git apply patches/c21-synthetic-bed12-docs.patch`. The other two beds' ids in the same file (`synthea-bed07`, `synthea-bed21`) are not in the patch: Sim's wording was the exact matching references, and those beds are deferred.

**In-place update is possible (inspected on the local database, read-only).** Everything that depends on the patient points at its internal uuid: 20 chart lines and 1 scenario directly; 11 key items and 132 feedback items through the chart lines; 12 attempts through the scenario. The only constraints on `patients` are its primary key, `unique (synthea_id)`, and the two foreign keys to `patients(id)`. The old identifier is stored in exactly four places: `patients.synthea_id`, `patients.fhir_bundle_json` (46 occurrences), `patients.chart_json` (1), and `chart_lines.fhir_resource_ref` of Line #1. No other table holds it.

**`scripts/rename-patient-id.ts` (new; outside the boundary Sim listed, added as the "targeted migration").** A command, not a file in `db/migrations/`, on purpose: `pnpm db:migrate` would run a migration automatically, before the content has the new id, and the next seed would then create a second patient.
- One transaction: locks the rows, updates the four places, measures, and commits or rolls back.
- **Dry run by default**; `--apply` keeps the change. It prints the target's host, port and database, never credentials.
- Only the old id exists: renamed. Only the new id exists: `already_renamed`, no write, unless old references remain, which is an error. Neither exists (a fresh database): `nothing_to_rename`; the seed then creates the new id. **Both exist: error, nothing changed.**
- It also refuses when the old id is part of a longer identifier in the stored data, or when one identifier contains the other.
- It contains no delete. `scripts/seed.ts` is unchanged.

**Not done, by decision or because it is deferred**
- The content files and the two tests still say `synthea-bed12`. They change after the doc patch is applied.
- The local database was not renamed. Only a dry run was made against it: "renamed; 46 in the FHIR bundle, 1 in chart_json, 1 chart line reference; 20 chart lines and 1 scenario left alone; still stored elsewhere: nowhere". Applying it now would put the local database ahead of the content, and the next seed would create a second patient.
- The hosted database was not touched or read.
- **The seed has no guard** against seeding new-id content onto a database that still holds the old id. A test shows this creates a second patient. A guard that refuses (it would not delete) belongs in `scripts/synthea-to-chart.ts`, which is outside the approved boundary; for now the order in KNOWN_ISSUES C21 is the protection. Sim to say whether to add it.

**Measured (local Postgres, on `88e0d13`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/db/rename-patient-id.test.ts`: 21 passed. `pnpm vitest run`: 671 passed, 20 files (650 before). `pnpm build`: passed. The tests run in throwaway schemas and start from whatever identifier the seed produces, so they hold before and after the content changes. They show: a dry run changes nothing; the rename keeps the patient's uuid, all 20 chart line ids, the 11 key-item links, the 132 feedback-item links and the scenario link, writes only the patient row and Line #1, and leaves the old identifier nowhere in the schema; a second run writes nothing; a reseed with the new identifier lands on the same patient and lines.

## 2026-11-15 — C21 applied locally: Bed 12 patient id is `synthetic-bed12` (Sim)

Commit `98b06a0`. Completes the deferred rename of the entry above. This is a content change and a change to two spec files, both on Sim's instruction. No threshold, constant, warning rule or schema changed.

- **Specs (edited by Sim, not by Claude).** Sim ran `git apply patches/c21-synthetic-bed12-docs.patch`. Read back afterwards: 49 lines changed (3 in SRS §6.3, 46 in the `bed12` bundle of `06a_fhir_bundles.json`), each only in the identifier; neither file holds `synthea-bed12` any more. The patch file is removed from the repo.
- **Content.** `content/fhir/bed12.bundle.json` (46 lines), `content/charts/bed12.overlay.json` (`syntheaId`, Line #1 `fhirRef`), `content/scenarios/bed12.scenario.json` (`patientSyntheaId`). **The exact bundle-equality test is unchanged and passes.**
- **Local database, renamed in place.** Dry run, then `--apply`: "renamed; 46 in the FHIR bundle, 1 in chart_json, 1 chart line reference; 20 chart lines and 1 scenario left alone; still stored elsewhere: nowhere". A second run: "NO CHANGE: already_renamed". Then `pnpm seed`: 2 units, 26 profiles, 20 chart lines, 11 key items, 12 seeded attempts, the same warning levels. Read back: one patient, the same internal id as before the rename, `synthea_id = synthetic-bed12`, 20 chart lines, 11 key-item links, 132 feedback-item links, 1 scenario, Line #1 `Patient/synthetic-bed12`, the old identifier stored nowhere. The scenario id in the page address did not change.
- **Nothing was deleted or recreated.** `scripts/seed.ts` and `scripts/synthea-to-chart.ts` are unchanged.
- **Small fix to the script:** when nothing is written it now prints "NO CHANGE: <status>" where it printed "APPLIED: already_renamed".
- **Unchanged by decision:** the column `patients.synthea_id`, the script name `scripts/synthea-to-chart.ts`, and the ids of the two deferred beds in `06a_fhir_bundles.json`. The word "Synthea" still appears in the overlay's `origin` text ("not Synthea output"), which is stored but shown on no screen.

**Open: the hosted database.** It still holds `synthea-bed12` and the old scenario title. It was not touched or read. The reviewed order is in KNOWN_ISSUES C21: dry run, apply, then the reseed, all before A3 is deployed. The seed still has no guard against seeding onto the old id; Sim has not said whether to add one.

**Measured (local Postgres, on `98b06a0`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 673 passed, 20 files (671 before; 2 added). `pnpm build`: passed. Browser, local dev server, guest learner: Line #1's badge reads `FHIR R4 Patient/synthetic-bed12`; neither the list nor the chart page holds "synthea" anywhere in the served HTML; 20 lines, 14 badges, title "Bed 12: Patient hand-off"; the educator dashboard still loads; no server errors.

**Not run.** Nothing on Vercel or the hosted database. No subagent review of this change.

## 2026-11-15 — C21: the seed refuses a database that still holds the legacy patient id (Sim)

Commit `cdda43d`. Sim approved extending the boundary to `scripts/synthea-to-chart.ts` and the relevant tests, and set the rules below. This closes the open point of the entry above ("the seed still has no guard"). No content, spec, schema, threshold or constant changed.

**Rules (Sim)**
- Before any seed write, detect whether the new Bed 12 content would meet the legacy `synthea-bed12` patient, and refuse with a clear instruction to run the rename dry run and the reviewed apply step first.
- If both identifiers exist, refuse and require manual resolution.
- The guard must not rename, delete or merge anything.
- A fresh database and a database holding only `synthetic-bed12` must seed normally.

**What was built**
- `assertNoLegacyPatient(sql, syntheaId)` in `scripts/synthea-to-chart.ts`: one `select` on `patients`. `LEGACY_PATIENT_IDS` in the same file maps `synthetic-bed12` to `synthea-bed12`.
- Legacy id only: it throws `LegacyPatientIdError`: "This database still holds the patient as "synthea-bed12" … Nothing was written. Rename it in place first, then seed again: (1) dry run: `pnpm tsx scripts/rename-patient-id.ts --from synthea-bed12 --to synthetic-bed12` (2) read the report (3) the same command with `--apply`", with the note that a hosted apply is a separately reviewed step.
- Both ids: it throws "Both … exist in this database. Nothing was written. They must be resolved by hand", and offers no command.
- `writeChart` calls it first, which also covers the importer's own command line.

**Boundary extension: the guard import and call in `scripts/seed.ts`.** The seed writes units and profiles (steps 1 and 2) before it reaches the chart (step 3). A guard only inside the importer would therefore fire after writes had begun, which breaks Sim's first rule. So the seed now calls the guard once, after it has read all content and before step 1. That import and that one call are the only changes to `scripts/seed.ts`; it gained no rename and no deletion. **Approved by Sim on Nov 15, after the commit:** the boundary is extended to the guard import and the guard call in `scripts/seed.ts`, placed after content validation and before the first database write. The guard stays read-only, with no automatic rename, deletion or merge. Sim asked for no further code change.

**Measured (local Postgres, on `cdda43d`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/db/seed-legacy-guard.test.ts`: 13 passed. `pnpm vitest run`: 686 passed, 21 files (673 before). `pnpm build`: passed. `pnpm seed` on the local database, which holds only the new id: seeded normally, same counts. The tests, in a throwaway schema:
- A fresh database seeds and gets `synthetic-bed12`; a second seed lands on the same ids.
- With the legacy id in place, the seed and a direct chart write are refused, and a per-table fingerprint of every row and its transaction id is identical before and after, units and profiles included.
- With both ids present, both are refused with the manual-resolution message, and nothing changes.
- A dry run of the rename does not unblock the seed; after the applied rename the seed runs, and the patient id, the 20 chart line ids and the key-item, feedback-item, scenario and attempt links are the same as before.

**Still open.** The hosted database holds `synthea-bed12` and the old title. Its rename and reseed are a separately reviewed step (KNOWN_ISSUES C21). If the hosted seed is run first by mistake, it now stops with the instruction instead of creating a second patient.

**Not run.** Nothing on Vercel or the hosted database. No subagent review of this change.

## 2026-11-16 — A5 typed hand-off attempt: start, submit, lock (Sim)

Commits `e6eb47a` (server), `cf72ff2` (panel), `ab47047` (review fixes). REQ-FUNC-018, 019, 020, 021, 037; REQ-FUNC-023 by inspection; REQ-FUNC-024 not applicable (below). Sim approved the plan on Nov 15 and 16 with a reviewer's corrections. No schema, constant, prompt, threshold or clinical content changed. No model call is made anywhere in A5.

**Decisions (Sim)**
- **Temporary deviation from SDD §5.2.** `POST /api/attempts/:id/submit` stores the transcript, locks the attempt and replies `{ attemptId, status: 'submitted', scoringStatus: 'not_started' }`. It returns no feedback and no coverage, and `scoring_status` stays `not_started`. B4 owns scoring and the full `SubmitRes` (KNOWN_ISSUES C22). The screen says "Submitted. Scoring is not available yet." and nothing suggests scoring is queued.
- **4,000-character limit, an approved demo default** (C24). `HANDOFF_MAX_CHARS` in `lib/handoff-text.ts`, not in `lib/config/constants.ts`, because it is not an SRS constant. Counting, the same in the browser and on the server: a line break is 1 whether it arrives as CR LF, CR or LF; everything else is counted in Unicode code points, so one emoji is 1 and an emoji joined from several code points counts each. Empty, whitespace-only and over-limit text is refused; nothing is trimmed or truncated, and the transcript is stored exactly as typed. A NUL character or half a surrogate pair is also refused (Postgres cannot store them faithfully). The limit is not a token budget.
- **Start reuses the open attempt.** `POST /api/attempts` returns the learner's `in_progress` hand-off attempt on that scenario untouched, and creates a row only when none is open. A submitted attempt is never reopened, so each retry after a submission is a new attempt (REQ-FUNC-037). Check and create run under one advisory lock per learner and scenario. This clarifies SDD §5.2, which does not say what a repeated Start does. It stops duplicate open attempts; it does not limit repeated Start then Submit cycles (C23).
- **Drafts are kept in the browser.** Unsent text is stored in the tab's `sessionStorage`, keyed by profile id, scenario id and attempt id, and is sent to the server only on Submit. It is restored only for the open attempt the server confirms for the signed-in learner, never over text already typed, and nothing is saved before that read finishes. It is cleared after a confirmed submission and when its attempt is found submitted or gone. If storage is unavailable, editing still works and the panel says a reload will lose the text. No deletion time is promised (C25).
- **Uncertain outcome.** A lost reply or a server error after Submit is treated as unknown: the text is kept, read-only, and "Try again" sends the same text to the same attempt, which the server answers with the first submission when it was saved.
- **Confirmed refusal.** On a 409 (already submitted with different text) or a 404 (attempt no longer open) the editor for that attempt is gone for good. The text becomes "unsent text" under a separate key per learner and scenario. It survives a reload, is never put into a submitted attempt's editor, and leaves only by "Copy my text into a new attempt", by a copy into an open attempt's empty box, or by "Discard this text".
- **Eligibility is the same for Start, Submit and the page's open-attempt read:** the caller's own attempt, kind `handoff`, not a seeded attempt, on an approved hand-off scenario of the caller's unit. Seeded attempts, escalation attempts and an open attempt whose `scoring_status` is not `not_started` are refused as not found.
- **The attempt id comes from the URL.** `withApi` applies route parameters over the body, so a body `id` cannot name another attempt.
- **Typed only.** `inputMode` accepts `typed`; `voice` and `mixed` are refused. **REQ-FUNC-024 is not met and not claimed:** it is not applicable to the typed-only build and is deferred with voice (C26). REQ-FUNC-023 holds by inspection: there is no audio code and no audio field is accepted.
- **File boundary extended** to `lib/attempts.ts`, `lib/handoff-text.ts`, the A3 scenario page, `components/learner/labels.ts`, `app/globals.css`, `tests/unit/learner-pages.test.ts`, `tests/db/attempts.test.ts`, and `app/api/attempts/[id]/submit/` (listed under B4; A5 creates it, B4 extends it).

**What was built**
- `lib/attempts.ts`: `startAttempt`, `submitAttempt`, `readOpenAttempt`, and the route options and handlers. `submitAttempt` locks the attempt row, then writes transcript, `status`, `submitted_at` and `stt_source = 'typed'` in one statement that applies only to an `in_progress` row; a repeat with the same text writes nothing; different text is `conflict`. Nothing reads scenario secrets, scoring keys, feedback or `scenario_json` (C19). `scenario_hash`, `key_hash` and `config_hash` stay null: `content_revisions` is not in the lean schema.
- The two route files, one `withApi` line each. Start declares `guestMutation: 'session'`; Submit declares `guestMutation: 'target'` with `attemptOwner`.
- `components/handoff/`: `HandoffPanel.tsx`, `draft.ts` (storage rules), `panel-state.ts` (a pure reducer), `labels.ts`.
- The scenario page passes the panel the open attempt id and the learner's own profile id (the storage key part). **Flag:** that id is new in the page data. It is the caller's own and grants nothing, since the cookie is signed. Sim saw this in the plan.

**Draft copy with no spec text (Sim to confirm).** Everything in `components/handoff/labels.ts` except "Submitted. Scoring is not available yet.", and the three validation sentences in `lib/handoff-text.ts`.

**End-of-module subagent spec review (after `cf72ff2`).** Read-only. Clean on: overwriting a submitted transcript, a second open attempt through Start, the row lock and lock order, access control, the URL id, leaks, the storage purge rules, hydration, and wording. Each finding was checked against the code before acting.
- **Fixed (`ab47047`): unsent text could be replaced.** With unsent text already kept, a second refused submit overwrote it. It is now added below the existing text, in state and in storage.
- **Fixed: a saved submission could be reported as not submitted.** If the scenario was retired, or the learner moved unit, after a submit whose reply was lost, the retry answered "not found" and the screen said the text was not submitted. Re-sending the exact text of an already submitted attempt is now confirmed whatever the scenario's state, because it writes nothing. Different text is still refused, and saving still needs the scenario to be available. **This narrows "scenario-access check before submit" for the confirm-only case; it is Claude's resolution from the review, for Sim to confirm.** The new test was written with the fix and was not run against the old code.
- **Fixed: one request at a time.** Two clicks in the same frame could send two requests before the button re-rendered disabled. Harmless on the server, now prevented.
- **Logged, not changed:** no database constraint enforces one open attempt per learner and scenario; only the advisory lock in `startAttempt` does. A partial unique index is a schema change and needs Sim's approval. After a reload a learner whose attempt was submitted sees only "Start hand-off", with no sign of the earlier submission; that list is `RecentAttempts`, deferred to B5 (C18). The request body is read whole before validation (C23).
- **Test limits the review named, still true:** no test drives the panel component itself. Its rules are tested as a pure reducer and pure storage functions, and the wiring between them is checked as source text and in the browser. This repo has no DOM test setup.

**Measured (local Postgres, on `ab47047`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/attempts.test.ts`: 55 passed. `pnpm vitest run tests/db/attempts.test.ts`: 29 passed. `pnpm vitest run`: 770 passed, 23 files (686 before). `pnpm build`: passed; new routes `/api/attempts` and `/api/attempts/[id]/submit`. The database tests run the real wrapper, options, handlers, `loadSession` and signed cookies against a throwaway schema; the two one-line route files themselves are checked as source and in the browser. They show: 20 concurrent starts give one row; a repeated start leaves the row untouched; 10 concurrent submits with different texts leave one winner and nine conflicts; exactly 4,000 passes and 4,001 fails; no `feedback`, `audit_log`, `model_usage` or `action_reservations` row is written; the early-warning inputs for 4-West are identical before and after.

**Browser (local dev server, guest learner, Nov 16).** Start; typing with the counter (an emoji counted as 1); a reload restored the draft; a submit whose reply was dropped on purpose showed "We could not confirm your submission. Your text is kept. Try again." with the box read-only, and "Try again" confirmed it; a conflict removed the editor and kept the text as unsent text across a reload; "Copy my text into a new attempt" moved it; after a submit the locked text and "Submitted. Scoring is not available yet." showed and storage was empty; a reload showed "Start hand-off"; the empty and 4,001-character messages appeared and sent no request; a double click on Submit sent one request; no horizontal scroll at 375 px; no server errors; the served page held no key, cue, feedback or descriptive-title text.

**Not run.** Storage being unavailable and a second guest in the same tab were not tried in a browser (unit tests only). Nothing on Vercel or the hosted database: hosted guests are closed, and the hosted rename and reseed (C21, C20) are still open. The review was not repeated after its fixes. Local test attempts from the browser check remain in the local database.

## 2026-11-16 — A5: exact-text retry exception approved (Sim)

Commit `18790f3`. Sim approved, on Nov 16, the rule the A5 entry above marked "for Sim to confirm". **That entry's "Claude's resolution … for Sim to confirm" is replaced by this one.** No behavior changed in this commit: the code already did this since `ab47047`; the commit adds the rule as a comment and six tests.

**The exception, as approved**
- An exact-text retry of an attempt that is already submitted, owned by the caller, not seeded and of kind `handoff` returns a minimal confirmation, `{ attemptId, status, scoringStatus }`, even if the scenario was retired or the learner changed units.
- It performs no writes. It returns no chart, transcript, feedback or scoring evidence.
- **It must not start or retry scoring, including when B4 is added** (KNOWN_ISSUES C27). New submissions and every scoring action still need current scenario and unit access.
- Expired or revoked sessions, another learner's attempts and unsupported attempt types stay refused. Different text never overwrites the saved submission; it is refused.

**Consequence for the C22 proposal.** The earlier proposal let a same-text resubmit of an A5-era `not_started` attempt claim scoring. With this decision that claim is allowed only on the normal path, where the scenario and unit checks pass. Through the exception path nothing is scored.

**Tests added (`tests/db/attempts.test.ts`, 35 in the file now).** After the scenario is retired: the reply equals the three fields and does not contain the transcript; the attempt row is identical by row version; no `feedback`, `feedback_items`, `audit_log`, `model_usage`, `action_reservations` or `attempts` row is added. Different text (changed, trailing space, other case, empty) is refused and the row is unchanged. Start and a first submission on a retired scenario are refused. Another learner, no cookie, a stale notice and an expired guest are refused. A seeded attempt and an escalation attempt get no confirmation with their exact text, before or after the scenario is retired. With `scoring_status` set to `failed`, `running` or `succeeded`, the retry reports the stored value and changes nothing.

**Measured (local Postgres, on `18790f3`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/db/attempts.test.ts`: 35 passed. `pnpm vitest run`: 776 passed, 23 files. `pnpm build`: passed.

**A5 and the scoring gate are separate results.** A5 (start, edit, submit, lock) is complete. The Mon Nov 16 risk gate, "typed hand-off scores end to end with a real Claude call", is **missed**: B1 to B4 are not built and no Anthropic key exists. Completing A5 does not meet that gate.

**Not run.** No browser check of this path (a scenario cannot be retired from the app). No subagent review of this commit. Nothing on Vercel. Not pushed.

## 2026-11-16 — B1 two-step quote check (Sim)

Commit `bf5314b`. REQ-FUNC-031, 032; of REQ-FUNC-131 only "one result per input item, and a failed quote is held". `lib/scoring/quotes.ts`, `tests/unit/quotes.test.ts`. Contract: SDD §7.2, `05a` §5.1, TS-05. Sim approved the plan on Nov 16 with a reviewer's corrections. No constant, schema, prompt or clinical content changed; no new dependency. Nothing calls the module until B4, and no model call is made.

**A verified quote proves that the wording occurs in the hand-off. It does not prove the model's verdict is right** (KNOWN_ISSUES C28). B3 and B4 must keep that distinction.

**Decisions (Sim; the specs settle none of these)**
- **Exact step on whole tokens,** not raw characters: `3.1` is not found inside `13.1`, "art" not inside "heart" (C13). Earliest occurrence.
- **Fuzzy windows** start and end on token boundaries; length in characters of normalized text from `ceil(0.8 × L)` to `floor(1.2 × L)`. The two ratios are named constants local to `quotes.ts`, pinned by a test, not in the locked constants file. Similarity is `(longer − distance) / longer`.
- **Numbers.** A quote with any digit-bearing token uses `TAU_FUZZY_NUMERIC`. A window is eligible only if its digit-bearing tokens equal the quote's: same tokens, same order, none extra or missing, compared as text (`3.10` is not `3.1`).
- **Negation consistency (reviewer's correction).** A window is eligible only if its negation markers equal the quote's, same tokens in the same order. It is a short list, not a semantic checker.
- **Best eligible window.** Eligibility is settled per window before selection; the highest-scoring eligible window at or above the threshold wins, ties to the earliest start, then the shorter. An ineligible high scorer does not hide a valid lower one.
- **Result is discriminated on `verified`.** Success: `method`, `similarity`, `match` (`tokenStart` inclusive, `tokenEnd` exclusive, positions in the normalized transcript). Failure: `match: null`, `method: null`, `bestTextSimilarity` (text distance only, over every window) and `reason`. B2 must never read `bestTextSimilarity` as evidence.
- **Failure reasons, in order:** `empty_quote`; `no_window`; `below_threshold` (no window reaches the threshold on text); otherwise, from the highest-scoring window at or above the threshold, `number_mismatch` if its numbers differ, else `negation_mismatch`.
- **Items.** `covered` or `partial` with a failed quote becomes `missed`, `needsReview = true`, `quoteFailed = true`, evidence dropped. A `missed` item is not checked and any evidence it carries is dropped.
- **F131 split.** "Exactly one result per expected key item" is B4 (SDD §7.5). Passing a hold to dependents is B3 (SDD §7.4).
- **Earliest occurrence is B1's selection only.** B3 must handle repeated quotes and the surrounding correction, retraction and negation context before it assigns causal meaning or original-text positions.

**For Sim to confirm: the marker set.** `not`, `no`, `never`, `denies`, `unsure`, `unknown`, `without` are the seven of SDD §6.3. Added by Claude, in no spec: `none`, `neither`, `nor`, `denied`, `deny`, `denying`, `negative`, `unable`, and plain `cant`, `wont` (C16).

**Tried and removed: an edge rule.** A long quote can pass against the window that begins just after a marker ("is stable …" against "is not stable …": 83 of 86), because that window holds no marker. Three versions of a rule for this were written during B1 (a fixed reach beyond the edge; a wider-window test; an anchored-edge test with a reach of twice the allowed distance). Each was unapproved, needed an invented number, and still had a hole or rejected inconsistently: the review found "patient is not the patient stablx and resting" verifying "patient is stable and resting", and a case where the best window was rejected and a shorter one verified in its place. The rule is removed. What ships is the approved check inside the window, with the limit pinned by tests and recorded in C28. The marker is then the token directly before `tokenStart`, where B3 can read it. Whether B1 should do more here is Sim's decision.

**End-of-module subagent spec review (read-only, by hand; each finding run through the real function).**
- Clean: the distance table, window bounds, similarity formula, threshold direction, tie-breaking, the exclusive token end, `verifyItemQuotes`, the constant and import tests.
- **Confirmed by running:** the repeated-word hole in the edge rule (above). Outcome: rule removed, case pinned as a limit.
- **Not as reported:** a quote with a typo in its last word, followed 16 characters later by "no", was said to be rejected. It verified, but through a shorter window, which showed the rule was inconsistent. Same outcome.
- **Corrected:** the file header called the ten added markers "close forms"; it now lists them as additions.
- **Left as is:** the failure reason comes from the single best window at or above the threshold. The normalize-once test counts calls in the source and would not see a call through another name. The timing test checks only the result and a loose bound.
- The review was not repeated after the rule was removed.

**Measured (local, on `bf5314b`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/quotes.test.ts`: 82 passed. `pnpm vitest run`: 858 passed, 24 files (776 before). `pnpm build`: passed, same 14 routes. All 30 seeded quotes verify as exact against their seeded texts. Boundaries: 0.8599 fails, 0.86 passes; with a number 0.88 fails and 0.90 passes. Timing, one run on this machine: 11 fuzzy quotes of about 200 characters against a 4,000-character hand-off, 643 ms (measured before the edge rule was removed; not re-read after).

**Observed.** "BP 84/50 …" against "84 over 50" has the same numbers but 5 characters of distance, so a short quote fails at 0.90 and a long one passes. An invented quote for H4 against the seeded hand-off that omits potassium fails as `below_threshold` (TS-05).

**The Nov 16 scoring gate stays missed.** B2, B3 and B4 are open and no Anthropic key exists. B1 does not change that.

**Not run.** No browser check (nothing calls the module). Nothing on Vercel. Not pushed.

## 2026-11-16 — B1 follow-up: marker set settled, what "verified" means corrected (Sim)

Commit `2bbd483`. REQ-FUNC-031, 032. Same two files. Sim's decisions on Nov 16 after reading the B1 result. **Where this entry and the B1 entry above disagree, this one is current.** No constant, schema, prompt or clinical content changed.

- **Correction to the B1 entry and to C28 as first written.** They said a verified quote "proves that the wording occurs in the hand-off". That holds only for an exact match. **A fuzzy result establishes sufficient textual similarity under the matching rules, not that the quoted wording occurs:** up to 14% of the characters (10% with a number) may differ, and they may be whole words. The file header, C28, `PROJECT_STATE.md` and `HANDOFF.md` now say so.
- **Marker set: 15 words.** The seven of SDD §6.3 plus eight approved by Sim as a documented extension: `none`, `neither`, `nor`, `denied`, `deny`, `denying`, `negative`, `unable`. This closes "for Sim to confirm: the marker set" above.
- **Plain `cant` and `wont` are removed from the set.** Both are ordinary words. A fuzzy quote that reads "will" for "wont" can now verify. Their ambiguity stays with C16 for downstream handling. `can't` and `won't` still carry `not` after normalization and are compared.
- **C28 made explicit.** Agreement of numbers and markers inside the window does not establish agreement with the context. B3 must address the surrounding negation, correction and retraction context before B4 can award credit.
- **Required integration regression case for B3 and B4:** the window-trimming failure demonstrated in B1 ("is stable and he is resting …" verifies against "His pressure is not stable and he is resting …" at 83 of 86, tokens 4 to 19). The exact strings are in C28 and in `tests/unit/quotes.test.ts`. End to end, that item must not earn credit.
- **B1 verification alone must not authorize scoring credit** (Sim, Nov 16, on accepting B1).

**Measured (local, on `2bbd483`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/quotes.test.ts`: 79 passed (82 before: two marker cases and one trimming case for "wont" removed). `pnpm vitest run`: 855 passed, 24 files. `pnpm build`: passed. Timing on this revision: 523 to 853 ms over three runs on this machine for the tested workload (11 fuzzy quotes of about 200 characters against a 4,000-character hand-off). It is a measurement of that workload, not a guaranteed maximum; longer quotes cost more. This replaces the 643 ms figure above, which was taken before the final code.

**Not run.** No subagent review of this change. No browser check. Not pushed. The Nov 16 scoring gate stays missed.

## 2026-11-16 — B2 confidence and review tiers (Sim)

Commit `f2491bc`. REQ-FUNC-033, REQ-FUNC-066. `lib/confidence.ts`, `tests/unit/confidence.test.ts`. Contract: SDD §7.3 and the last paragraph of §7.4, C28. Sim approved the plan on Nov 16 with four clarifications and four corrections. No constant, schema, prompt or clinical content changed; `lib/scoring/quotes.ts` was not edited; no new dependency. Nothing calls the module until B4, and no model call is made.

**C_item is an uncalibrated routing heuristic. A tier from B2 is provisional and awards no credit** (KNOWN_ISSUES C29).

**Sim's clarifications of SDD §7.3 and REQ-FUNC-066 (the specs settle none of these)**
- **"Near the quote"** is inside B1's normalized token range `[tokenStart, tokenEnd)`. A keyword or phrase counts only as a whole-token match fully contained in that range, read from the hand-off tokens, not from the model's quote. Keywords never rescue a failed quote or clear a review requirement. B3 keeps its separate duty for surrounding negation, corrections and retractions.
- **Exact and fuzzy verified quotes are both eligible for `auto_approved`,** as REQ-FUNC-066 says. A context-review hold overrides confidence and forces `priority_review`; an existing hold is preserved. B2's classification is provisional until B3's context checks finish. A missing hold flag is not proof that context passed. **Integration requirement: in B4, incomplete, failed or unavailable context checks must prevent a final `auto_approved`, and B3/B4 must include C28's window-trimming regression.**
- **A failed quote** takes its confidence from the missed-item absence formula, after B1's downgrade. `bestTextSimilarity` is never read. `quoteFailed`, `needsReview` and `priority_review` stay whatever the number. The number is rule-based confidence in the downgraded result, not confidence that the rejected quote was valid, and a failed quote alone does not prove the learner omitted the item.
- **No usable keyword:** coverage 0; similarity 0 on the absence basis and the verified similarity on the quote basis; no division by the keyword count; `needsReview` and `priority_review` forced with the reason `missing_keywords`. This overrides the formula in one case: a covered item with an exact quote and high certainty computes exactly 0.70, which the number alone would place in `standard_sample`.

**Sim's corrections to the plan**
- **No rounding before tier selection.** The first plan rounded to six decimals, which could lift a value just below 0.92 into `auto_approved`. Nothing is rounded and no tolerance is used.
- **Missing-keyword status comes from the computation,** from the prepared keyword list, never from a caller's flag.
- **Inconsistent input is rejected** with `InconsistentScoringInputError`: a covered or partial item without a verified quote and without B1's downgrade; a failed quote without `quoteFailed` and `needsReview`; `missed` with a verified quote; a similarity or confidence that is not finite or outside [0, 1]; a match range that is not finite integers with `0 ≤ tokenStart < tokenEnd ≤ token count`; an unknown certainty or verdict.
- **Claims about exact arithmetic are limited to tested cases** (below).

**What was built**
- `prepareKeywords`: each key keyword normalized once from its original string (C15), duplicates and empty results dropped.
- `computeConfidence({ prepared, keywords, item, certainty })`: takes one result of B1's `verifyItemQuotes` and accepts only the three shapes B1 produces. Quote basis: B1's similarity, and the share of keywords inside the match. Absence basis: similarity 1.0 if no keyword is anywhere in the hand-off, otherwise 0.0, and the share absent.
- `confidenceBand(confidence)`: plain `>=` and `<` against `CONF_AUTO` and `CONF_REVIEW`.
- `assignTier({ result, verdict, existingHold, context })`: `context` is `passed`, `held` or `not_checked` and has no default. Order: any hold (`quote_failed`, `missing_keywords`, `existing_hold`, `context_hold`) or `low_confidence` gives `priority_review`; then `auto_approved` only for `covered`, a verified quote, at or above 0.92 and `context = passed`; otherwise `standard_sample`, with the cap named (`missed_no_quote_cap`, `partial_cap`, `blocked_cap`, `context_not_checked`).

**Readings applied by Claude (Sim saw them in the plan)**
- `partial` capped at `standard_sample` is a ceiling: a partial below 0.70 is `priority_review`.
- Every `priority_review` result has `needsReview = true`, so it matches E4's pending-review definition and REQ-FUNC-078.
- "Held policy answer" in REQ-FUNC-066 is not built: policy Q&A is cut.

**Numbers.** Weights are read from the locked constants as whole thousandths and the proxy as whole tenths (the module refuses to load if one is not), so for a similarity of exactly 0 or 1 the sum is integer arithmetic and one division. Tested: for similarity 0 or 1, 1 to 30 keywords, every count and the three certainties (2,970 cases), the result is on the mathematically exact side of both thresholds, and every exact tie equals the constant. Observed, not guaranteed: a fuzzy 0.96 with all keywords and medium certainty equals 0.92 for 1 to 8 keywords. Beyond these cases ordinary double precision applies; a fuzzy value within about 1e-15 of a threshold is not resolved.

**End-of-module subagent spec review (read-only, by hand; nothing was run by the reviewer).** Clean on: the formula in both branches, constants, division by zero, NaN and range checks, whole-token containment, duplicate keywords, an empty hand-off, verdict and basis rules, reason order, boundaries, caps. Findings, each confirmed by reading the code; the fixes are in `f2491bc` and the reviewer's inputs are now tests. They were not run against the earlier, uncommitted code.
- **Fixed: a hold could be cleared through a copied result.** `assignTier` checked a result's flags against each other, so a copy with `quoteFailed` and `needsReview` set to false, or with `missingKeywords` false and a keyword count of 1, was accepted and tiered `standard_sample` or `auto_approved`. `assignTier` now accepts only the object `computeConfidence` returned; any copy is rejected. The test "a caller cannot switch the flag off" had passed for a narrower reason than its name said.
- **Fixed:** `ConfidenceResult.needsReview` is now true for missing keywords, not only in the tier result.
- **Fixed:** a `missed` item with no quote check and `needsReview = true` (a shape B1 never produces) is rejected. A hand-made keyword list with an empty phrase is rejected.
- **Reworded:** the fuzzy-tie test now says it is an observation for eight cases.
- **Left as is, by design:** the C28 test pins that B2 alone approves the window-trimming case when context is wrongly given as `passed`. It must change when B3 lands.
- The review was not repeated after the fixes.

**Changed from the approved plan.** The plan listed a type test for the missing-keyword flag; it is a runtime rejection instead. `confidenceBand` is a separate exported function so boundaries can be tested on a number without a way to pass hold flags. `ConfidenceResult` also carries `keywordsCounted`, `keywordsTotal` and `certainty`.

**Measured (local, on `f2491bc`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/confidence.test.ts`: 82 passed. `pnpm vitest run`: 937 passed, 25 files (855 before). `pnpm build`: passed, same 14 routes. The four SDD §7.3 example rows give 1.00 (capped), 0.29, 0.94 and 0.73.

**Measured: tiers for the seeded Bed 12 items (nothing tuned).** The 31 seeded items a model could return (the 2 blocked items are B3's), scored through B1 and B2 with the `05a` §2.1 keywords, context given as `passed`. The seed has no certainty, so each was run at all three. These are rule outputs on synthetic seed text, not model results.

| Certainty | `auto_approved` | `standard_sample` | `priority_review` |
|---|---:|---:|---:|
| high | 8 | 23 | 0 |
| medium | 6 | 25 | 0 |
| low | 0 | 25 | 6 |

Observed: H2 (2 of 5 keywords in the quote) and H3 (1 of 3) never reach `auto_approved` at any certainty, because their keyword lists are synonyms; H1 and H8 (all keywords in the quote) do at high and medium. H3, H5 and the partial H4 fall to `priority_review` at low certainty. H2 at low and H5 at medium compute exactly 0.70 and stay `standard_sample`. Whether the keyword lists should change is a content decision for Sim; none was changed.

**The Nov 16 scoring gate stays missed.** B3 and B4 are open and no Anthropic key exists.

**Not run.** No browser check (nothing calls the module). Nothing on Vercel. Not pushed.

## 2026-11-16 — B2 closed: the original result is immutable; retention rule (Sim)

Commit `77f834d`. REQ-FUNC-033, REQ-FUNC-066. Same two files; the change to `lib/confidence.ts` is a comment only. Sim's instructions on Nov 16 after reading the B2 result.

- **Confirmed: the result of `computeConfidence` is immutable at runtime.** It is frozen and every field is a primitive. New regression test, on the original object and not a copy: assigning `quoteFailed`, `needsReview`, `missingKeywords`, `confidence`, `basis` or `keywordsTotal` throws; `Object.defineProperty` and `Object.assign` throw; `Reflect.set` and `Reflect.deleteProperty` return false; afterwards the values are unchanged and the tier is still `priority_review`. Covered for a failed-quote hold and a missing-keyword hold. The tier result and its reasons list are frozen too. (Before this commit only `Object.isFrozen` was asserted.)
- **Retention rule for B3 and B4 (KNOWN_ISSUES C29).** They must keep the original result object. A result that was spread, rebuilt, serialized (JSON, a database row, a queue) or made by another loaded copy of the module cannot be passed back to `assignTier`; it is refused with an error and no tier. Compute and tier within one request, then store the outputs.
- **Keyword lists stay unchanged** (Sim). The measured tier distribution in the entry above stands as an observation.
- **C28 is resolved through B3/B4 integration tests,** not in B2. B2's test showing `auto_approved` when context is incorrectly declared `passed` stays.
- **B2 is closed.**

**Measured (local, on `77f834d`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/confidence.test.ts`: 83 passed. `pnpm vitest run`: 938 passed, 25 files. `pnpm build`: passed.

**Not run.** No subagent review of this change. Not pushed. The Nov 16 scoring gate stays missed.


## 2026-11-16 — B3 causal rules, context holds, acuity inversion (Sim)

Commit `3a5bf16`. REQ-FUNC-028, 029, 030, 131. `lib/scoring/causal.ts`, `tests/unit/causal.test.ts`. Contract: SDD §7.4 and §6.3, `05a` §2 and §4, KNOWN_ISSUES C13, C15, C16, C28, C29. Sim approved the plan on Nov 16 with two rule decisions, three corrections and four final clarifications. No constant, threshold, schema, prompt or clinical content changed; `lib/normalize.ts`, `lib/scoring/quotes.ts` and `lib/confidence.ts` were not edited; no new dependency. Nothing calls the module until B4, and no model call is made.

**C28 is partially mitigated, with known gaps. B3 reads listed words in listed places; it does not read meaning.** A hold sends an item to `priority_review` and keeps it out of credited coverage. It never changes the verdict and never erases evidence.

**Sim's decisions (the specs settle none of these)**
- **Context scope.** Preceding negation markers and later correction words in the same sentence; retraction phrases in the next sentence. Sentences come from the submitted text with its punctuation.
- **Plain `cant` and `wont` (C16)** are hold-only triggers in B3, before the match in the same sentence or inside it, with the reason `ambiguous_negation`. `normalize` and B1 are unchanged. This is mitigation through review; it does not resolve what the words mean.
- **Unresolved context holds credit.** A verified quote whose span cannot be mapped or evaluated keeps `context = 'not_checked'` as the diagnostic and is forced to review (passed to B2 as `existingHold`).
- **A blocked child keeps its own holds** (failed quote, missing keywords, context hold, unresolved context), OR-ed with inherited ones, while it takes the parent's confidence object.
- **Offsets must be shown to be B1's selected occurrence.** UTF-16 indices, start inclusive, end exclusive.
- **Coverage categories are mutually exclusive** and sum to the total; `criticalGaps` is defined explicitly.
- **Parents are completed before children;** the original B2 confidence objects are kept (C29).
- **The acuity rule stays as specified;** nothing in `content/` is tuned.

**What was built** (`resolveHandoffItems({ transcript, keyItems, modelItems })`, pure)
- **Order:** B1 quote check, span mapping, context check, causal rules, B2 confidence and tier with each parent finished first, then acuity inversion and coverage.
- **Span mapping (C13).** A span is accepted only when the text before it normalizes to exactly `tokens[0, tokenStart)`, the span to `tokens[tokenStart, tokenEnd)` and the text after it to `tokens[tokenEnd, …)`, each a substring of the submitted text normalized once (C15). Equality of the span's text alone is never used and no other occurrence is substituted. The tightest span is reported. The search is bounded: a binary search over word starts, then positions next to a non-word character in a small window that is widened when needed. No valid cut gives `mapping_unavailable` (the edge falls inside "cannot", "can't", "isnt", `10²`); cuts that do not form one run give `mapping_ambiguous`.
- **Sentence boundaries.** After a run of `.`, `!` or `?` (and closing quotes or brackets) when whitespace or the end follows; after every line break. A decimal point is not a boundary. Two or more dots are a pause, not an end. Abbreviations are not recognized. Text without full stops is one sentence. A quote spanning sentences uses the first sentence before it and the last after it.
- **Context reasons.** `preceding_negation` (B1's 15 markers); `ambiguous_negation`; `later_correction` (exactly `actually`, `sorry`, `i mean`); `next_sentence_retraction` and `later_retraction` (exactly `wrong patient`, `wrong chart`, `scratch that`, `disregard`, `that was wrong`); `repeated_quote_conflict` (for an exact match every other occurrence is mapped and checked on its own; the reported span stays B1's); `too_many_repeats`; `mapping_unavailable`, `mapping_ambiguous`, `context_error`.
- **Causal rules.** A parent that is `missed` or blocked makes each child `blocked_by_unrecognized_cue`, evidence dropped, tiered on the parent's original confidence object. A parent with `needsReview` passes a hold to every descendant. `analysisOmitted` is set on a `missed` `analyze_cues` child of a `covered` or `partial` parent.
- **Acuity inversion.** Some `routine` item's span starts before some `urgent` item's span in the submitted text; `intro` never takes part.
- **Coverage.** `underReview` if the item needs review, else `blocked`, else `covered`, `partial` or `missed`. `criticalGaps`: critical, `missed`, not under review.

**Expected false holds (recorded at Sim's request).** An honest item that shares a sentence with an earlier "no" or "not" ("He has no chest pain and his potassium is 3.1"); everything after a marker in a hand-off typed without full stops; "actually" as filler; "as is his wont". Each goes to review and keeps its verdict.

**Known gaps, each pinned by a test.** Abbreviations end a sentence, so a marker before "Dr." is missed. "!", "?" or a line break in the middle of a sentence ends the scope. A fuzzy match exposes only B1's window, so a negated near-copy elsewhere is not seen. Negation outside the 15-word list and a correction word inside the quote are not seen. Details in KNOWN_ISSUES C30.

**Choices by Claude, for Sim to confirm (C30).** A retraction phrase later in the same sentence also holds (a hand-off without full stops has no next sentence). Two or more dots are not a sentence end. A child of a blocked parent is blocked. `analysisOmitted` is also set when the child's quote failed or the parent is held. Acuity inversion uses only covered or partial items with a mapped span and context `passed`. Under review takes precedence over blocked in coverage. Four work bounds decide when a search gives up and holds: `CUT_WINDOW_CHUNKS` 3, `MAX_WIDENINGS` 4, `MAX_CUT_CANDIDATES` 400, `MAX_OTHER_OCCURRENCES` 8; they are local to `causal.ts`, pinned by a test, and are not credit thresholds.

**Recorded conflict, nothing tuned: the acuity rule against SBAR order.** `05a` §2 makes the Background items H3, H8, H9 `routine` and the Assessment items `urgent`. A hand-off in strict S-B-A-R order therefore says a routine item before an urgent one and is flagged (pinned test). The three seeded hand-offs are not flagged, because they put Background late. Whether the classes or the rule should change is a content decision for Sim.

**Found by my own probe after the first passing run.** With a fixed window, a number phrase longer than the window ("one hundred and twenty three point one five") was `mapping_unavailable`, and a long run of punctuation gave a span that was proven but not the tightest. The window now widens; both cases are tests. A generated test (600 texts, more than 8,000 mapped token ranges) checks the three-part proof and tightness of every mapped span and finds no `ambiguous` result.

**End-of-module subagent spec review (read-only, by hand; nothing was run by the reviewer).**
- Clean: parents before children in any key order, hold inheritance at any depth, a blocked child's own holds, no copy of a confidence object, structure checks, the coverage sum, `criticalGaps`, both C28 cases, the repeated-quote loop. No input was found where a span maps to a position other than B1's.
- **Fixed, with a test:** "He is not... stable …" passed, because the ellipsis ended the sentence. Two or more dots are now a pause.
- **Kept and pinned as a gap:** a line break in the middle of a sentence (line breaks as boundaries were in the approved plan; hand-offs typed as S/B/A/R lines depend on them), and "!" or "?" in the middle of a sentence.
- Already fixed before the report arrived: the non-tight span after a punctuation run.
- **Test names corrected** where they claimed more than they checked. Added: `analysisOmitted` on a failed-quote miss. The source test now refuses any decimal literal in the module.
- **Not tested:** `mapping_ambiguous` and `context_error`; no input reaches them, and they are guards.
- The review was not repeated after the fixes.

**Measured (local, on `3a5bf16`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/causal.test.ts`: 107 passed. `pnpm vitest run`: 1,045 passed, 26 files (938 before). `pnpm build`: passed, same 14 routes. Timing, three runs on this machine, for a 4,000-character hand-off built from repeated seeded text with 11 items, four quotes of about 200 characters, two of them fuzzy, and every exact quote occurring several times: B1 alone 149 to 163 ms; B1, B3 and B2 together 251 to 283 ms. A measurement of that workload, not a guaranteed maximum.

**Measured: the three seeded hand-offs through B1, B3 and B2 (certainty high, nothing tuned).** Every seeded quote maps to its own text; no context hold; no inversion. `h4_missed`: 8 covered, 1 missed, 2 blocked, 1 critical gap; tiers 2 `auto_approved`, 9 `standard_sample`. `h4_partial`: 10 covered, 1 partial; 2 and 9. `h4_covered`: 11 covered; 4 and 7. Rule outputs on synthetic seed text, not model results.

**The Nov 16 scoring gate stays missed.** B4 is open and no Anthropic key exists.

**Not run.** No browser check (nothing calls the module). Nothing on Vercel. Not pushed.

## 2026-11-16 — B3: Sim's second review; `analysisOmitted` narrowed; work bounds documented (Sim)

Commit `bf8d7b9`. REQ-FUNC-029, REQ-FUNC-131. Same two files. Sim's decisions on Nov 16 after reading the B3 result. **Where this entry and the B3 entry above disagree, this one is current.** No constant, threshold, schema, prompt or clinical content changed; B1, B2 and `normalize` were not edited.

**Decisions already approved before this review (for the record).** The same-sentence scope and the next-sentence retraction rule; plain `cant` and `wont` as hold-only triggers; a hold never changes a verdict or erases evidence; unresolved mapping or context forces review while `not_checked` stays the diagnostic; a blocked child keeps its own holds; offsets shown to be B1's selected occurrence, UTF-16, end exclusive; exclusive coverage categories and the explicit `criticalGaps`; parents completed before children on the original B2 objects; line breaks as sentence boundaries (in the approved plan); the acuity rule as specified.

**Approved in this review**
- A retraction phrase later in the same sentence also holds.
- Two or more dots do not end a sentence: a conservative demo rule. **It adds holds** when a real sentence end is typed as dots ("No chest pain... Potassium is 3.1" is held; with a full stop it passes). Test added.
- Descendants of a blocked parent are blocked (covered by the agreed descendant rule).
- Acuity inversion uses covered or partial items with a mapped span and context `passed`, within the documented rule. **The SBAR conflict stays recorded** (C30).
- Under review takes precedence over blocked in coverage (already explicitly agreed).

**Revised: `analysisOmitted` marks a confirmed omission only.** Unverified or unresolved evidence does not establish an omission. The flag is now set only when the `analyze_cues` child was called `missed` by the model itself, is not under review, and its parent is `covered` or `partial` and not under review. It is no longer set when the child is `missed` because its quote failed, when the child is held for another reason (for example the model says `missed` while the item's keywords are present), or when the parent is held. The review reasons (`ownHolds`, `inheritedHold`, `tierReasons`) are kept in each case. Tests cover the three unresolved cases, the confirmed case beside each, and that no item is ever both `analysisOmitted` and under review.

**Not yet approved: the four work bounds.** Sim asked what each limits and what happens when it is reached. None is a credit threshold: reaching one never accepts a mapping and never passes a context check.

| Constant | Value and unit | Purpose | Rationale | When it is reached |
|---|---|---|---|---|
| `CUT_WINDOW_CHUNKS` | 3 words on each side | First search window around the estimated position of a cut | A cut lies in the gap between two words; a few words suffice for ordinary text | Nothing by itself: an empty window is widened, and a window whose run of cuts touches its edge is extended |
| `MAX_WIDENINGS` | 4 widenings of 3 words (15 words from the estimate) | How far an empty window grows | A whole number in words is at most five words; only a long spoken fraction goes further | `mapping_unavailable`: context `not_checked`, review forced |
| `MAX_CUT_CANDIDATES` | 400 positions tried for one cut | Cap on the work for one cut (each position costs two normalizations) | A gap is a handful of positions; hundreds mean a pathological punctuation run | `mapping_unavailable`: context `not_checked`, review forced |
| `MAX_OTHER_OCCURRENCES` | 8 other occurrences of an exact quote | Cap on the separate context checks for a repeated quote | A quote said more than nine times is short and generic; a person should read it | `too_many_repeats`: context `held`, review forced |

**Boundary tests (measured).** 14 spoken fraction digits map and 15 are `mapping_unavailable`. 198 punctuation marks between two words (400 positions) map to the tightest span and 199 are `mapping_unavailable`. 8 other occurrences are each checked (one held occurrence among them holds the item) and 9 give `too_many_repeats`. Through the whole pipeline every exhausted item ends `priority_review` at each certainty, with no offsets, the verdict and evidence kept, not counted as covered and not used for acuity inversion.

**Unchanged.** C28 stays partially mitigated; the gaps in C30 stand (abbreviations; "!", "?" or a line break mid-sentence; a repeated fuzzy quote; negation outside the 15 words). `mapping_ambiguous` and `context_error` are still guards no test reaches.

**Measured (local, on `bf8d7b9`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/causal.test.ts`: 118 passed (107 before). `pnpm vitest run`: 1,056 passed, 26 files. `pnpm build`: passed. Timing on this revision, one run: 265 ms for B1, B3 and B2 on the 4,000-character workload.

**Not run.** No subagent review of this change. No browser check. Not pushed. The Nov 16 scoring gate stays missed.

## 2026-11-16 — B3 closed: work bounds approved; omission wording; no offsets on any exhaustion (Sim)

Commit `bc3bad0`. REQ-FUNC-029, REQ-FUNC-131. Same two files. Sim's decisions on Nov 16 after reading the second review. **Where this entry and the two B3 entries above disagree, this one is current.**

- **The four work bounds are approved as documented demo work limits:** `CUT_WINDOW_CHUNKS` = 3, `MAX_WIDENINGS` = 4, `MAX_CUT_CANDIDATES` = 400, `MAX_OTHER_OCCURRENCES` = 8. **They are engineering defaults, not specification requirements and not validated linguistic limits.** The exhaustion behavior is to be preserved: force review, return no offsets, keep verdict and evidence, leave the item out of credited coverage and acuity inversion.
- **Correction to my report of the second review.** I wrote that every exhausted item ends with no offsets. That was true for the two mapping bounds only: an item held with `too_many_repeats` still reported the offsets of B1's selected occurrence. It was already held, uncredited and outside acuity inversion. The code now reports no offsets there too, and the boundary test asserts it, so the behavior matches the rule Sim approved.
- **Wording.** `analysisOmitted` is no longer called a "confirmed omission". It marks a model-reported omission without a review hold: the model itself said `missed`, and neither the item nor its parent is under review. It remains the model's judgment, not a verified fact. The logic is unchanged from `bf8d7b9`.
- **B3 and its follow-up are closed.** C28 stays partially mitigated with the gaps in C30; the acuity rule against SBAR order stays a recorded content question; nothing in `content/` was tuned.

**Measured (local, on `bc3bad0`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/causal.test.ts`: 118 passed. `pnpm vitest run`: 1,056 passed, 26 files. `pnpm build`: passed, same 14 routes.

**Not run.** No subagent review of the changes after `3a5bf16`. No browser check (nothing calls the module). Not pushed. The Nov 16 scoring gate stays missed.

## 2026-11-17 — B4 Part A: score route, prompt v2, storage, one retry, audit rows; fake providers only (Sim)

Commits `4ab6ea5` (migration), `a8a4bd4` (audit), `555eee7` (scoring core), `d7ef8da` (routes), `0a020d9` (panel), `01d3ef0` (`.env.example`), `3c0f465` (review fixes). REQ-FUNC-025, 026, 027, 129, 131 (output check), REQ-NONFUNC-005. Contract: the approved plan of Nov 17 (`/Users/simranpalsingh/.claude/plans/hidden-dazzling-lobster.md`), Part A only. **No paid call, no key, no push, no hosted change.** Part B (paid calibration) is not authorized.

**What was built**
- `db/migrations/0003_scoring_runs.sql`: `attempts.scoring_run_id`, `scoring_claimed_at`; `feedback.scoring_run_id` (unique), `scoring_json`; `feedback_items.evidence_char_end` (checked against the start), `hold_json`. Refuses, changing nothing, if any attempt has two feedback rows. **Found:** `unique (attempt_id)` already existed since 0001 (`one_feedback_per_attempt`), so 0003 keeps the guard and its `create unique index if not exists` is a no-op on a normal database. Applied to the **local** database only (12 seeded feedback rows, one per attempt, checked read-only first).
- `lib/audit.ts`: `ProviderError.final` (audited, then the action stops: one marker, no further attempt, reservation kept) and `logPreflight` (one estimate row, own `request_id`, reserves nothing). Nothing else changed; existing `runModelAction` tests unchanged and passing.
- `lib/scoring.ts`: `authorizeScoring` (one check for submit, rescore, reclaim and stored-result reads), claim with a new run id, both kill switches before any provider request, bounds from the environment, frozen run input (key snapshot, prompt text, hashes), `countTokens` preflight, `runModelAction` with at most two generation calls, B3 once per response with the object kept by attempt number (C29), store in one transaction guarded by the run id, restoration, superseded-run replies, `POST /api/attempts/:id/rescore`.
- `prompts/handoff-score.v2.md`: task, verdict meanings, exact quotes, one result per key item id, tag contents are data. No clinical content.
- `lib/attempts.ts`: submit hands a saved attempt to scoring; the C27 branch returns exactly three fields and never claims.
- `components/handoff/`: counts after submit (never pass/fail), every notice chosen by code, `retryRoute` from the stored `scoringStatus`.

**SDK bindings (`@anthropic-ai/sdk` 1.7.0, confirmed by the type checker).** `messages.create` and `messages.countTokens` both accept `output_config: { effort: 'medium', format: zodOutputFormat(HandoffScore) }`; no question for Sim was needed. The SDK reference recommends a server-side refusal `fallbacks` parameter for Sonnet 5.5; **not used**, per Sim's decision (no refusal fallback).

**Boundary crossings (Sim to confirm; each a consequence of an approved item, each in a commit message)**
- `lib/ai/anthropic.ts` (new): an existing L1.2 guard (`tests/unit/routes-guard.test.ts`) allows the SDK to be imported only under `lib/ai/`. The client constructor and `zodOutputFormat` live there; `lib/scoring.ts` imports them. The guard was not weakened. The file is added to the pipeline pins.
- `tests/unit/routes-guard.test.ts`: route files may also export a numeric `maxDuration` (the plan approved `maxDuration` in the route file); every handler still goes through `withApi`.
- `tests/db/guest-access.test.ts`: the pinned migration list includes 0003.
- `tests/db/attempts.test.ts`: four A5 tests pinned the temporary three-field reply (C22). With the kill switch on in that schema the reply now carries `scoringNotice: 'paused'`, and a same-text repeat claims and restores scoring, so two row comparisons drop only `xmin`. The transcript and `submitted_at` are still asserted unchanged.
- `tests/unit/attempts.test.ts`: the confirmation-reply source check follows the new code, and the panel may contain the word `coverage` (counts arrive only after submission).

**Choices by Claude within the plan (Sim to confirm)**
- Key item order for the run: SBAR section (S, B, A, R, READBACK), then chart line number, then id. The model receives id, label, SBAR section, NCJMM step, parent id and the chart line; keywords, criticality and urgency stay with code.
- The margin is held in parts per million and the planned input is exact integer arithmetic (`SCORING_INPUT_MARGIN` accepts 0 to 1 with at most six decimals).
- A failed `countTokens` request writes no audit row (no tokens counted); it restores the state with `unavailable`.
- Real mode without `ANTHROPIC_API_KEY`, more than one approved key, or an unreadable prompt file reply `unavailable` and restore.
- Fake labels: `request_config.fake` on every audit row; `output_json.fake` on the preflight row; on a generation row the label is `output_json.output.fake` (the `{ attempt, ok, output }` shape of `runModelAction` is unchanged), so a failed fake generation row carries it in `request_config` only. `feedback.run_metadata.fake` and `scoring_json.fake` are set; the reply carries `fake: true`.
- The fake `ok` provider marks a key item `covered` with the first sentence of the hand-off containing one of its keywords, copied exactly; otherwise `missed`. Its counts are not model results and not evidence.
- The timeout has no environment variable (no name was given); it is the constant `SCORING_PROVIDER_TIMEOUT_MS`.
- Panel wording is draft. "Submitted. Scoring is not available yet." is kept as the `unavailable` notice. Labels avoid the words pass and fail (an A5 test bans them).

**Demo defaults (provisional, as approved):** provider timeout 30 s, route `maxDuration` 90 s, lease 120 s. Not measured on Vercel.

**End-of-module subagent spec review (read-only; it ran the two test files, 73 of 73, and traced each finding).** Clean: the order (both kill switches before the client and the token count; no reservation before the preflight row), every post-claim write guarded by the run id, restoration targets, the C27 branch, C29 storage (B3's own object, confidence exact, tier as returned), server-only `scoring_json` and `hold_json`, banned settings, the fake-provider refusals, the `final` stop, the margin arithmetic, the 0003 guard, the claim under concurrency, the panel's retry route.
- **Fixed (`3c0f465`), with tests:** an unexpected error after the claim (for example in the database kill-switch read or the key load) reached the route as a 500 and left the attempt `running` until the lease expired; it now restores the starting state when no provider request was sent, otherwise marks the run `failed`. A database error at reservation, or at the first attempt marker, sent nothing but ended `failed`; it now restores (`unavailable`). When marking a run `failed` hit a database error, the reply reported this run's own outcome; it now re-reads the current state first. In the panel a 404 or 409 on a retry (for example C27: the scenario was retired after the submission) showed "We could not reach the server"; it now says the hand-off "cannot be scored from here any more. It is still saved." and stops offering the retry.
- **Tests added for gaps the review named:** `authorizeScoring` itself refuses a stale notice, an expired guest, an educator, a missing or other unit and another learner (the wrapper refuses these first, so they were not reached before); reclaim and stored-result reads refuse another learner, a seeded and an escalation attempt; before submission a rescore is a conflict with no counts; the paused-rescore test feeds its real replies into `retryRoute`.
- **Recorded, not changed (for Sim):**
  - (1) The token-count preflight and its audit row come before the 60-per-hour limit and the budget, which are checked inside `reserve_model_action`. That is the approved order. So a rate-limited or out-of-budget learner still causes one `countTokens` request and one audit row per retry, with no limit on retries (related to C23). The alternative is a read-only check of rate and budget before the preflight, which would duplicate the reservation logic. Sim's decision.
  - (2) The prompt is read with `new URL('../prompts/handoff-score.v2.md', import.meta.url)`. This worked under the dev server. It has not been tried under `next start` or Vercel file tracing. If the file is missing, every run restores with `unavailable` and logs "prompt file unreadable". Check before any hosted use.
  - (3) `zodOutputFormat` may drop schema limits that the API does not support (`uuid`, a 200-character comment maximum, at most three CEX comments). A valid output that breaks one of them then fails validation and costs a paid retry. Check in Part B.
  - (4) After C27 a reply can show `running`, and "Check again" then repeats indefinitely, because the exception never claims. The three-field reply cannot be told apart from a normal `running`.
- **Pipeline version bumped to `b4.2`** with the pins, because `lib/scoring.ts` changed after the fake results stored locally as `b4.1`.

**Measured (local Postgres 17, on `3c0f465`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/score-route.test.ts`: 43 passed. `pnpm vitest run tests/db/scoring.test.ts`: 35 passed (2 migration, 3 audit, 30 scoring; the two files together 78 of 78 on two consecutive runs; the scoring block was also run three times on `d7ef8da`, all passing). `pnpm vitest run`: 1,137 passed, 28 files (1,056 before). `pnpm build`: passed, with `/api/attempts/[id]/rescore` added. The planned checks that now pass: a paused submission (either switch) makes zero token-count and zero generation calls and writes no reservation or audit row; `RunSupersededError` makes no second generation call (one marker, one audit row); a preflight audit failure leaves no reservation or usage row; a generation audit failure keeps the reservation unsettled; the C28 regression holds on stored rows (both strings: `priority_review`, `needs_review`, verdict and evidence kept, `hold_json` lists `context_hold` and `preceding_negation`); stored confidence equals B3's double exactly; snapshot markers never appear in a reply.

**Browser (local dev server, fake provider through the process environment, Nov 17; on `01d3ef0`, before the review fixes, which were not re-checked in a browser).** `.env.local` was not read or changed; the check variables were passed to the dev process. Local database before: kill switch on, budgets 0, no price row; opened for the check (kill switch off, a price row, $1 budget), then restored and read back: kill switch on, budgets 0, no price row. Seen in the panel as a guest learner: counts with "Fake scoring (local test, no model call)", 5 + 0 + 5 + 0 + 1 = 11; paused submit saved the text, restored `not_started`, wrote no audit row, and "Try scoring again" sent a same-text submit; a simulated live run gave "Scoring… Check again in a moment."; after the lease was aged "Check again" reclaimed and scored; with the kill switch on, a reclaimed stale run became `failed` + paused, then after unpausing "Try scoring again" went to `/rescore` and returned counts; a `fail`-mode server showed "Your hand-off is saved, but it could not be scored this time." and its retry went to `/rescore`. No horizontal scroll at 375 px; no server errors. The `running` states were produced by setting the row in the local database, not by a real concurrent request.

**Not run.** No paid call; Part B is not authorized. Nothing on Vercel or the hosted database (0003 not applied there). The SDK path itself (`createSdkClient`, real `countTokens`, real responses) is exercised only through mocks. Lease and `maxDuration` behavior on Vercel not seen. Local test attempts from the browser check remain in the local database. **The Nov 16 scoring gate stays missed;** Part A does not meet it.

## 2026-11-17 — B4 Part A: five boundary crossings approved; C27 loop and prompt loading before Part B (Sim)

**Approved by Sim on Nov 17: the five boundary crossings of the B4 Part A entry above.** "Sim to confirm" there is replaced by this entry. Each is outside the plan's file list and is a consequence of an approved item:

| Path | Commit | Reason |
|---|---|---|
| `lib/ai/anthropic.ts` (new) | `555eee7` | The L1.2 guard in `tests/unit/routes-guard.test.ts` allows the Anthropic SDK to be imported only under `lib/ai/`. The SDK client (retries off, provider timeout) and `zodOutputFormat` live here; `lib/scoring.ts` imports them. The guard is unchanged. |
| `tests/unit/routes-guard.test.ts` | `d7ef8da` | The route-export rule allowed only `export const <METHOD> = withApi(`. The plan approved `maxDuration` in the route file, so one more export is allowed: a numeric `export const maxDuration = <n>;`. Every handler still goes through `withApi`; the SDK-import and audit-writer checks are unchanged. |
| `tests/db/guest-access.test.ts` | `4ab6ea5` | The test pins the exact list of applied migrations; it now includes `0003_scoring_runs.sql`. |
| `tests/db/attempts.test.ts` | `d7ef8da` | Four A5 tests pinned the temporary three-field submit reply (C22). With the kill switch on in that schema, a normal-path reply now carries `scoringNotice: 'paused'`, and a same-text repeat claims and restores scoring, so two row comparisons ignore `xmin` only. The transcript, `submitted_at` and every other column are still asserted unchanged. **The C27 write-free confirmation tests are not changed**: after the scenario is retired the reply equals the three fields, the row is identical by row version, and no row is added to any table. |
| `tests/unit/attempts.test.ts` | `d7ef8da`, `0a020d9` | The confirmation-reply source check follows the B4 code (`SubmitConfirmRes`, `if (r.exception) return confirm;`). The panel source may contain the word `coverage`, because the counts arrive in the reply after submission. **Kept:** the panel source still may not name `scenario_secrets`, `scoring_key`, `resultsTitle` or `cueMatcher`, and the library still reads no key, secret, feedback table or `scenario_json`. |

**Sim's conditions:**
- Keep the SDK import guard, the pre-submission data-exposure checks and C27's write-free confirmation tests intact. They are intact (above).
- Before paid calibration, resolve the C27 "Check again" loop and test the panel after the fix. Smoke-test prompt loading under local `next start` with scoring disabled and no provider call.
- **B4 stays open** pending separate approval of Part B.

**The C27 "Check again" loop is resolved in the panel (`739ec12`, `a487afe`). No server contract changed.**
- **Why in the panel.** A C27 `running` reply is exactly the three fields of a normal `running` reply, and Sim asked that C27 stay as it is. Two server-side fixes were considered and not taken, because each would change an approved rule. Routing "Check again" through `/rescore` reverses the fourth review's choice of a same-text submit for "Check again": `/rescore` claims from `failed` and starts a new run (a paid call once Part B is live), while a same-text submit only reports `failed`. *(Corrected Nov 18: this line first said `/rescore` would claim a fresh lease. It would not: like a same-text submit, it answers `running` while the lease is fresh and reclaims only a stale one.)* A marker in the C27 reply changes the approved exception.
- **The rule.** `RUNNING_GIVE_UP_MS` = 210,000 ms in `components/handoff/panel-state.ts`. It equals `SCORING_LEASE_MS` (120 s) plus `SCORING_MAX_DURATION_S` (90 s); a unit test pins the sum to `lib/scoring.ts`. It is measured from the first time this panel saw `running`. By then a normal run has finished, or its lease has expired and the same-text submit reclaims and returns the outcome itself. A `running` reply after that point means the run cannot be restarted from this page. The panel then removes "Check again" and its status line (a live region) reads "Your hand-off is saved. This page has stopped checking for a score." (Sim's wording, Nov 18; it replaced a two-line draft). "Start a new attempt" stays. A reply before the bound keeps the check. The reducer stays pure: the panel passes the reply time.
- **C27 `not_started`.** On the normal path a `not_started` reply always carries a notice (`paused`, `rate_limited` or `unavailable`). Without one it is the C27 confirmation, or the confirmation after scoring refused. Either way the same text cannot start scoring, so the panel shows "Submitted. Scoring is not available yet." and offers no retry. C27 `failed` was already handled in `3c0f465`: `/rescore` returns 404, which the panel treats as a refusal.
- **Limit.** In the C27 `running` case the learner still sees "Check again" for up to 210 s. If another tab reclaimed the attempt in that window, this panel may close its check while that other run continues. The text is saved either way, and a reload shows the current state once B5 exists.
- **Browser check (local dev server, kill switch on, no provider path; Nov 18 05:26 to 05:35 UTC).** The `running` states were set in the local database. C27 was produced by moving the test guest to 3 North.
  - `running` was first seen at 05:26:13. A check at 05:26:25 returned the C27 three fields `{ attemptId, status, scoringStatus: 'running' }` and "Check again" stayed. A check at 05:30:06 closed the check with the message above.
  - **Found by this check:** the status line still read "Scoring… Check again in a moment." with no button under it. Fixed in `a487afe` and re-checked: `running` first seen at 05:31:21, closed at 05:35:07 with the status line "Your hand-off is saved.".
  - C27 `not_started`: one same-text submit, then "Submitted. Scoring is not available yet." and no retry button.
  - **Intact, as Sim required:** the SDK-import guard, the pre-submission exposure checks, and the C27 write-free confirmation tests in `tests/db/attempts.test.ts`. None of these files was changed after `d7ef8da` and `0a020d9`.

**Prompt loading under `next start`: smoke test passed (Nov 18, local).**
- **Setup.** `pnpm build`, then `next start -p 3001`. The process environment held the bounds, `MODEL_KILL_SWITCH=false`, a dummy `ANTHROPIC_API_KEY`, and `ANTHROPIC_BASE_URL=http://127.0.0.1:9`. The installed SDK honors that variable; this was checked first, offline. The local database had budgets 0 and no price row, so no reservation was possible. The database kill switch was off only for this check, because both kill switches come before the prompt load.
- **Result.** One submit as a guest learner. The server log shows `[scoring] token count failed; nothing reserved` with `APIConnectionError` caused by Node's `fetch` refusing port 9 ("bad port"). The token count runs after `loadPromptText()`, so the prompt file loaded from the production build. "prompt file unreadable" did not appear.
- **No provider was contacted:** the request never left the machine. Afterwards the attempt was `not_started` with no audit, feedback or `model_usage` row, and the panel showed "Submitted. Scoring is not available yet." The kill switch was turned back on and read back: kill switch on, budgets 0, no price row.
- **Not covered:** Vercel's file tracing. The smoke test proves loading under a local production build only.

**Measured (local, on `a487afe`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/score-route.test.ts`: 49 passed. `pnpm vitest run`: 1,143 passed, 28 files. `pnpm build`: passed. **B4 stays open** pending Part B.

**Part A follow-up closed (Sim, Nov 18).**
- **Accepted by Sim:** the local `next start` smoke test and the 210-second limit on "Check again".
- **Timeout wording (Sim).** "Your hand-off is saved. This page has stopped checking for a score." It is now the single status line of a closed `running` view. The separate error line was dropped, because both lines would have opened with "Your hand-off is saved." The test pins the exact text.
- **Correction.** The fresh-lease explanation above is corrected in place, with the same correction in the `retryRoute` comment in `components/handoff/panel-state.ts`. The closing message of Nov 17 said the same wrong thing ("would claim fresh leases").
- **Not re-checked in a browser:** this wording change. The rendering path, the status line of a closed `running` view, was checked in the browser at 05:35:07 UTC with the earlier text.
- **Carried into the hosted-access checklist** (`PROJECT_STATE.md`, Sim-only checklist):
  - (a) apply migration 0003 to the hosted database **before** any push that deploys the B4 routes;
  - (b) decide the token count before quota: the token-count preflight and its audit row come before the 60-per-hour limit and the budget, so retries by a learner who is rate-limited or out of budget still make unmetered `countTokens` requests.
- **B4 stays open** pending Sim's separate approval of paid calibration (Part B).

## 2026-11-18 — B4 pipeline b4.3: display comments shortened in code; one-attempt calibration setting (Sim)

Commit `6e5beaf`. REQ-FUNC-025, 026, 027 (retry), 129; SDD §7.5. Plan: `/Users/simranpalsingh/.claude/plans/jazzy-tickling-petal.md`, Step 1 only, approved by Sim on Nov 18 after two rounds with a separate reviewer. **No paid call, no key, no push, no hosted change. B4 stays open; paid access is closed.**

**Review of Part A first (read in full, nothing changed).** `lib/scoring.ts`, `lib/ai/anthropic.ts`, the prompt, both routes, migration 0003, the panel state and the diffs to `lib/audit.ts` and `lib/attempts.ts` match the approved plan. Two things led to this change; one is recorded as a limit.

**A deliberate change to which provider responses are accepted.**
- **Why.** The SDK's structured-output helper removes string-length and array-size limits from the schema it sends and checks them only afterwards. So a response with one 201-character comment, or a fourth mini-CEX entry, failed validation, cost a paid retry and could end `failed`. **How often real responses exceed the limits is not known**; no real call has been made.
- **What.** `handleResponse` now checks in two steps. First a lenient schema, equal to `HandoffScore` without the 200-unit and three-entry limits: every item and every mini-CEX entry, including a fourth or later one, must still be valid, or the response fails and is retried as before. Then code cuts each over-length comment to at most 200 UTF-16 units, never inside a surrogate pair, and keeps the first three mini-CEX entries. **Then the original `HandoffScore` is the final check**; only that object reaches B3 and storage. The schema sent to the API is unchanged.
- **Recorded.** `feedback.scoring_json.shortenedComments` (field, key item id or index, original length) and `droppedCexEntries` (count), kept apart. The audit row holds the provider's JSON as returned, unshortened. Before, it held the validated object, which had unknown keys removed; it now keeps them.
- **Never changed by this:** verdict, evidence, certainty, key item ids.

**New environment variable (approved by Sim): `SCORING_CALIBRATION_ATTEMPTS`.** Local calibration only. Unset: two generation calls at most (one retry), as before. `1`: one call and no retry, so the first paid probe can be stopped before a second call. Any other value, including an empty one: bounds are unset and scoring replies `unavailable`. Set to anything in production or any Vercel environment: refused, at route load and on each request, with no provider call; the submission is still saved and the client sees only the generic error. It is part of `configHash`. In `.env.example` it is a commented-out line, because an empty value is not the same as unset. With it in `.env.local`, `pnpm build` fails by design: remove it before building.

**Reservation amounts (read from the code, pinned by tests).** `reserve_model_action` reserves `attempts × (maxInputTokens × input price + maxOutputTokens × output price)`, from the bounds. The input margin does not enter it; it only decides whether the counted input fits. At 30,000 / 16,000 tokens and $2 / $10 per million: $0.22 for one attempt, $0.44 for two.

**Subagent review of the diff (read-only; it ran both test files and a scratch script).** No defect and no gap. Three weak tests, all tightened before the commit: the refused-setting test now asserts the saved submission, no `running` state and no configuration text in the reply; `assertScoringConfig` is tested with the setting; type failures of `sbarOrderComment` and of a mini-CEX comment, and lone surrogates at the cut, are tested. Noted, not changed: text that the provider sent already malformed (a lone low surrogate) is not repaired.

**Measured (local, on `6e5beaf`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run tests/unit/score-route.test.ts`: 62 passed (49 before). `pnpm vitest run`: 1,160 passed, 28 files (1,143 before). `pnpm build`: passed.

**Known limit, recorded, not changed.** The hand-off is placed inside `<transcript>` unescaped, so a learner can type a closing tag. The quote check and holds still apply. Part B is to include a text with a typed `</transcript>`.

**Corrections to earlier records.** "Check in Part B" for the stripped limits (B4 Part A entry, recorded item 3) is replaced by this entry. A Vercel log without "prompt file unreadable" proves nothing while bounds are unset or a kill switch is on, because the run returns before the prompt is read: **prompt loading on Vercel stays open** until the deployed artifact is shown to hold the file or a read on Vercel loads it.

**Not run.** Any paid call. Part B (one $0.22 probe first) needs Sim's separate approval.

## 2026-11-18 — B4 Part B, probe only: first successful live score (Sim)

**Nov 16 gate missed; first successful live score on Nov 18, 2026.** One paid probe, authorized by Sim for exactly this: pipeline `b4.3` (`6e5beaf`), local dev server, local database, seeded transcript 1 (`h4_missed`, 584 characters), `SCORING_CALIBRATION_ATTEMPTS=1`. **B4 stays open and unticked.** Further calibration and any push need Sim's separate approval. Nothing hosted was touched.

**Setup (local database `shiftready_test` on `localhost`, host checked before any write).** Price row `claude-sonnet-5-5` at 2,000,000 / 10,000,000 micro-USD per million tokens. Kill switch off. Both budgets set to the amount already used (41,334 micro-USD, five settled fake-provider rows) plus 220,000, so the database admitted one reservation and would have refused a second. This replaced the plan's flat $5 for the probe, with Sim's agreement. The key and the environment values were set by Sim in `.env.local`; Claude did not read the file.

**Result (measured; all values from the stored rows and the browser).**
- Attempt `50b461c7-5127-4ab4-a29c-84a89e3916a2`: `submitted`, scoring `succeeded`. Feedback `122db552-d2b6-4999-b9e0-e3258bbf767c` with 11 stored item rows.
- Provider requests: one token count and one generation call (one attempt reserved, one started). No retry.
- Learner-visible counts: 8 covered, 0 partly covered, 1 missed, 2 not counted (they depend on the missed potassium cue), 0 held for educator review, 11 key items, 1 critical item missed. No acuity-inversion flag. No fake label.
- Time: **9.46 s end to end**, from the submit request to the learner's reply (browser resource timing); 8.61 s for the generation call and 0.27 s for the token count (`audit_log.latency_ms`). **This is one observation, not a limit and not a typical value.** It is under the 20 s of REQ-NONFUNC-005 for this one run; a run with a retry was not observed.
- Tokens: token count 3,533; planned input 3,887 (count plus 10%); billed input 3,533; billed output 1,367.
- Money: 220,000 micro-USD ($0.22) reserved, settled at 20,736 micro-USD ($0.020736). Nothing outstanding.
- **`sbarOrderComment` came back at 201 characters and was stored at 200**; `scoring_json.shortenedComments` records it, and the audit row keeps the original 201-character text. Zero mini-CEX entries were dropped (three returned). Under `b4.2` this response would have failed validation.
- All eight covered items carry a quote found in the hand-off, with offsets. The potassium item is `missed`; the transcript does not mention potassium.

**Stop rules, none triggered:** outcome `succeeded`; end-to-end time under 20 s; no provider timeout; billed input not above planned input.

**Open follow-up for B5.** One blocked item ("States what to follow up and reassess…", model verdict `partial`) is stored with `hold_json.context = 'passed'` and with `context_not_checked` among its `tierReasons`. The two disagree. The item is `blocked_by_unrecognized_cue`, is not under review and awards no credit, so no count is affected. Not investigated. B5 must not show hold reasons for such an item until this is understood.

**Shutdown, verified by reading back after the probe.** Database kill switch on; daily and total budget 0; the price row remains (it cannot be used with the switch on and budgets at 0); dev server stopped. Sim sets `MODEL_KILL_SWITCH=true` and removes `SCORING_CALIBRATION_ATTEMPTS` from `.env.local`.

**Not covered by this probe.** The retry path with a real provider; the other six planned texts (seeded transcripts 2 and 3, the 4,000-character case, both C28 texts, the injected-instruction text); the exact-text repeat; anything on Vercel. One run says nothing about how often comments exceed 200 characters.

## 2026-11-18 — B5 results page, local build; B4 and B5 both stay unticked (Sim)

Commit `9d311f9`. REQ-FUNC-034, 035, 036, 067; shows REQ-FUNC-028 and 029. Plan: `/Users/simranpalsingh/.claude/plans/quirky-beaming-russell.md`, approved by Sim on Nov 18 after a reviewer check that changed three points. **No model call, no paid access, no push, no hosted change. No pinned pipeline file changed** (`lib/scoring.ts`, `lib/scoring/`, `lib/confidence.ts`, `lib/ai/`, `prompts/`); the pipeline stays `b4.3`. B5 was built after the Nov 17 feature freeze, on Sim's go-ahead.

**The blocked item with `context: passed` and `context_not_checked` (the open follow-up of the probe entry): traced, no defect, no count affected.**
- `hold_json.context` is the item's **own** context check. For "States what to follow up and reassess…" the model said `partial` with a quote; B1 verified the quote and B3 found no negation or correction around it, so `passed`.
- Its parent, "Reports potassium 3.1 and the pending repeat BMP", is `missed`. Code therefore set the item to `blocked_by_unrecognized_cue`, dropped its quote and offsets, and gave it the parent's confidence (`lib/scoring/causal.ts:762`, `:783-785`).
- Every blocked item is tiered with a fixed `context: 'not_checked'` (`causal.ts:770`), whatever its own check found. `assignTier` adds `blocked_cap` and `context_not_checked` only when the confidence is 0.92 or more (`lib/confidence.ts:343-350`). So that tier reason describes the tier call for a blocked item, not the item's own check; below 0.92 the same item would carry neither reason.
- **Rule for display:** nothing a learner sees is taken from `tierReasons`, `context`, tier, confidence or the model's own verdict. B5 does not read `hold_json` at all.

**What was built**
- `lib/results.ts` (boundary crossing, approved): `readResults`, the pure `buildResultsView`, `verifiedQuote`, `listOwnAttempts`. Access: the caller's own non-seed hand-off attempt, submitted and `succeeded` with a stored feedback row, on an approved hand-off scenario of the caller's unit, with the current notice accepted. Anything else is `not_found`. Read-only.
- `/learn/attempts/[id]/results` (server page) and `components/results/`: counts, at most two cards, the item list with missed critical items first, at most three hand-off comments, the chart, the locked hand-off. `ResultsBoard` is the only client component.
- Crossings, approved: one "See item feedback" link in `components/handoff/HandoffPanel.tsx`; `RecentAttempts` on `/learn` (C18) through `components/learner/RecentAttempts.tsx`; styles in `app/globals.css`.
- Not built: `GET /api/attempts/:id/results` (SDD §5.1; the page is a server component, as with C09 and C17); educator access to results (B6).

**Sim's decisions (Nov 18)**
- **Headline:** "8 of 11 key items covered | 1 critical item missed". The SRS example says "Critical Analysis Gap"; the stored number counts missed critical items.
- **Held items are a count only** (the narrower reading of REQ-FUNC-067 against SDD §5.3): "Under educator review" with the number. No label, reason, comment, quote, chart link, card or id of a held item reaches the page data. The item query excludes `needs_review` rows in SQL. With one or more held, the page adds: "N items are under educator review and are not shown. Educator review is not part of this build yet, so they stay held."
- **Quotes are the learner's verified words only.** "You said" shows `transcript.slice(start, end)` from the stored offsets, and only when B1's `checkQuote` verifies the stored evidence against exactly that slice, the match covers the whole slice, and neither offset cuts a word. Otherwise the quote is omitted and the stored verdict and comment are shown unchanged. The model's quote is never displayed.
- **Blocked items** show no model comment and no quote, and this sentence: "This item depends on "<label of the missed cue>", which your hand-off missed. No result is given for it: it adds no credit and is not counted as a separate gap."

**Choices by Claude within the plan (Sim to confirm)**
- Card order: every missed critical item, then a non-critical "Cue Recognized, Analysis Omitted (NCJMM Step 2)" item, then the acuity note; the first two are shown. A missed critical item that is also an omission stays "Critical item missed" and carries the omission line.
- Order inside one verdict: SBAR section, chart line, label.
- A blocked item under a blocked parent names the missed cue at the top of the chain. If that cue is not shown (held), no label is named.
- `sbarOrderComment` is not shown (it is in server-only `scoring_json`).
- `RecentAttempts` uses the neutral scenario title and shows a link only for an attempt that is `succeeded` with a stored result.
- Wording without spec text is draft (`components/results/labels.ts`).

**Subagent review of the uncommitted work (read-only; it ran the two new test files, 43 of 43, and read the rest).** No path found by which held-item data reaches the client; no access gap; no unescaped model text; no pinned file changed.
- **Fixed before the commit, with tests:** a blocked item under a blocked parent said the blocked parent was "missed" (now the missed cue at the top is named); offsets that cut a word could still pass the fuzzy check (now refused); a missed critical item that was also an omission lost the "Critical item missed" title.
- **Tests tightened:** attempt-state refusals now insert a feedback row and include a readable control, so the state check itself is what refuses; added refusals for an escalation attempt and a non-hand-off scenario; the seeded-attempt refusal pins the same unit, scenario and state; tie-break order and mixed cards are tested.
- **Recorded, not changed:** labels and `critical` are read from the current `scoring_key_items`, not the run's frozen key snapshot, so a later key edit would change how an old result reads (KNOWN_ISSUES C32). Highlighting has no automated test; it was checked in the browser.
- The review was not repeated after the fixes.

**Measured (local, on the tree committed as `9d311f9`).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 1,207 passed, 30 files (1,160 and 28 before; 29 unit and 18 database tests added). `pnpm build`: passed, with `/learn/attempts/[id]/results`.

**What each check used**
- **Local live result (the Nov 18 probe, attempt `50b461c7…`, opened at its exact URL with the original guest session; kill switch on and budgets $0, read back before and after):** headline "8 of 11 key items covered | 1 critical item missed"; counts 8 / 0 / 1 / 2 / 0; one card ("Critical item missed", 2 dependents); 11 items with the missed critical item first; the blocked sentence on both dependent items, naming the potassium cue; eight "You said" quotes, each from the stored offsets; three hand-off comments; selecting an item or the card highlights line #14 and its three items, selecting line #10 or #2 highlights their items, selecting again clears; `/learn` lists the attempt with its link; no horizontal scroll at 375 px; no server errors. Refused in the browser: a random id, a malformed id, a not-scored attempt and another guest's fake-provider result (404), and no cookie (redirect). The first pass ran before the review fixes; the counts, quotes, blocked sentences and highlighting were re-checked after them.
- **Fixture rows only (the B4 submit path with a scripted client in a throwaway schema; not model results):** the held item (the first C28 text) as a count with nothing else returned, including marker checks on its comment, `hold_json`, `scoring_json` and keywords; quote omission for missing, out-of-range, mismatched, partial-slice and word-cutting offsets; a fuzzy quote; the analysis-omitted card and badge; the acuity card; the two-card and three-comment limits; every access refusal; no write on read.
- **Not run:** anything hosted. The "See item feedback" link in the panel (it needs a fresh scoring run in the page) and the fake-scoring label on the results page were not seen in a browser.

**What still depends on B4's remaining runs.** No live model has produced a held item, an analysis omission, a partly covered item or an acuity flag, so their display is verified on fixture rows only; the injected-instruction text, a live retry and the exact-text repeat are not run. Completing those runs would still leave unobserved any outcome the model does not produce in them. On the hosted site no attempt can reach `succeeded` while scoring is closed, so no judge can open a results page there; REQ-FUNC-011 stays partial.

**Status.** B4 and B5 are both unticked. Hand-off scoring and the results page are **Partial**: one local live result (Nov 18, 2026) and test rows.


## 2026-11-18 — S1 feature status and S4 video script: wording approved; S1 done, S4 open (Sim)

Commit `2d08378` (two files: `submission/feature-status.md`, `submission/video-script.md`). REQ-NONFUNC-022, 027, 041. **No code, no model call, no paid access, no push, no hosted change.** Plan: `/Users/simranpalsingh/.claude/plans/gentle-honking-music.md`, approved by Sim on Nov 18 after a reviewer check whose four points all held.

**Sim's decisions (Nov 18)**
- The wording of both files is approved as committed at `2d08378`.
- **S1 is complete.** **S4 stays unticked** until the captioned recording is complete and its runtime is confirmed under three minutes; the script itself is approved.
- B4 and B5 stay unticked. Hand-off scoring and the results page stay **Partial**.
- Local footage; Sim is the only narrator; Sim does the spoken read-through and the recording.

**What the Partial wording separates.** Measured on one local live result (Nov 18); verified on fixture rows only; not checked (two browser items, the live runs not made, hosted scoring and results). The educator dashboard's Nov 14 hosted check is kept apart from "hosted scoring and results".

**Corrected in review, before the commit.** The first draft said the four seeded reports were all delayed escalation; they are 3 delayed-escalation and 1 missed-lab-follow-up (entry of 2026-11-12, E1). "Below the design targets" was replaced by each 10-seed mean beside its own target: sensitivity 33% against at least 80% (missed), positive predictive value 25% against at least 60% (missed), 0.07 false Alerts per 26 control unit-weeks against at most 1 (met).

**Measured (local).** Banned-wording search on both files: no hits. Narration: 330 words, counted by script. `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 1,207 passed, 30 files. `pnpm build`: passed.

**Rehearsal (local dev server; kill switch on and both budgets $0, read back before and after each run; audit rows unchanged at 14).**
- Learner path, original guest pane: `/learn` lists the attempt; the results page shows 8 / 0 / 1 / 2 / 0 and the dependency sentence on both items. "Chart line #14" on the missed item highlights line #14 and its three items and scrolls to the line (about 1.5 to 1.7 s); "3 key items" on the line clears, and again highlights and scrolls back (about 1.4 s). **The item list and the chart are one column, so an item and its line are never on screen together.**
- Educator path, a separate browser, approved by Sim: the Alert banner, "Incident reports this week: 4 (baseline weekly mean 0.875, threshold 2.875)", and the drill-down (351 ms on the first load). The browser already held a valid educator guest session: guest profiles were 10 before and 10 after, and no notice step appeared. **The pages do not name potassium (the cues read "Critical cue 5" and "Critical cue 6", K12) and do not show the 3 and 1 split; the video's caption carries both.**
- Estimated speech, computed and not spoken: about 2:12 at 150 words per minute, about 2:32 at 130, in a 2:55 script.

**Not done.** The recording, the spoken read-through and the runtime check. The claims check on the deck and form answers (S2, S3 not written). Anything hosted.

## 2026-11-18 — Judge access, local part: D2, D3, D10 decided; C23 attempt limit and body cap; notice `typed-2` (Sim)

Commits `78b01c9` (attempt limit), `5c4e041` (body cap), `c755f10` (notice) and `d5bcbc7` (three added tests and the test scheduling). REQ-NONFUNC-026, REQ-FUNC-008; follow-ups of L1.2 (C23, C02). Plan: `/Users/simranpalsingh/.claude/plans/gentle-honking-music.md`, approved by Sim on Nov 18 after one round of changes. **Local only: no push, no deploy, no hosted change, no model call. Hosted guest access stays closed. No pinned pipeline file changed; the pipeline stays `b4.3`.**

**Sim's decisions (Nov 18)**
- **D2.** Guest data becomes eligible for cleanup at the 168-hour session expiry. Seven days is the access lifetime, not a deletion date.
- **D3.** Cleanup is the existing one: when a new guest session is created (`create_guest` calls `cleanup_expired_guests(50)`) and the manual `pnpm guests:cleanup`. Reusing a session does not trigger it. No cron; a quiet site has no guaranteed deletion date. Run the manual cleanup at the end of judging.
- **D10.** Notice version `typed-2`, ten lines, wording approved including Sim's line 10. **D4 stays open**; the notice discloses the retained records and does not settle them.
- **C23.** Five new hand-off attempts per **guest** per rolling hour, counted per profile across all scenarios, as a named constant beside the start logic (`MAX_NEW_HANDOFF_ATTEMPTS_PER_HOUR` in `lib/attempts.ts`), plus a request-body byte cap. A demo operating limit, not a spec constant.

**The notice, as shown to a guest (`lib/auth.ts`)**
1. ShiftReady is a training prototype. It is not a clinical tool, and its content has not been clinically reviewed.
2. Every patient, chart and incident report here is synthetic.
3. Do not enter real patient information, real names, or details from a real workplace.
4. A hand-off you submit is stored in this prototype's database. It is sent to Anthropic's Claude only when AI scoring is enabled. AI scoring is currently paused on the public demo site.
5. Text you have typed but not submitted is kept in this browser tab and can return if the tab is restored.
6. This build does not collect or record audio.
7. You are using a temporary guest profile. To limit repeated sign-ups, a keyed hash of your network address may be stored with it.
8. Your guest session expires after seven days. After that, your guest profile, the stored address hash, your attempts, their feedback and your rate-limit records become eligible for deletion.
9. Deletion is not immediate. Cleanup runs when a new guest session is created or when an operator runs it, and a guest profile that shared records refer to can be skipped.
10. Usage and audit records of AI scoring are retained after guest cleanup and stay linked to your profile ID. Audit records can contain excerpts from your submitted hand-off.

"Seven days" and "currently paused" are fixed text: if the session length or hosted scoring changes, the text changes and the version is bumped again. **Every profile must accept `typed-2`**, including the local guest whose pane holds the Nov 18 result; Sim accepts it there before recording.

**What was built**
- **Attempt limit.** `startAttempt` takes a per-learner advisory lock, then the existing per-learner-and-scenario lock; returns an open attempt first, unchanged; and only when a new row is needed, for a guest, counts that profile's non-seed hand-off attempts of the last hour. At five the result is `rate_limited`: HTTP 429 with the `05b` §3 text. Submit is not limited, so a started attempt can always be finished. No schema change.
- **Body cap.** `withApi` reads the request stream itself and stops past `MAX_BODY_BYTES` (65,536). A larger `Content-Length` is refused before reading; otherwise the bytes received decide. Over the cap is 400 `validation`, before authentication. It accommodates the compact JSON encoding of a maximum-length hand-off; valid JSON padded with whitespace past the cap is refused on purpose.
- **Still unlimited (C23, remaining):** requests that create nothing. Rescore is a model action under the 60-per-hour limit.

**Measured (local).** `pnpm tsc --noEmit`: exit 0. `pnpm vitest run`: 1,229 passed, 30 files (1,207 before). `pnpm build`: passed.
- A guest's sixth new attempt is refused while attempt five is open on another scenario; attempt five then submits. Reuse at the limit returns the open attempt.
- Two starts on two scenarios wait on the one per-learner lock (counted in `pg_locks`), then exactly one creates a row. **With the per-learner lock removed this test fails** (checked once, then restored). The two tests that only fire parallel requests passed without the lock, so they do not prove it.
- A non-guest is not limited; attempts older than an hour, seeded attempts, escalation attempts and another profile's attempts are not counted.
- Exactly 65,536 bytes is accepted and 65,537 refused, with, without and with an understated `Content-Length`; the session loader and the handler are not called; an endless body is cut off.
- A profile on `typed-1` gets 403 with the notice message on start and submit and is refused the page read, then reaches and submits the same attempt after accepting `typed-2`.

**Browser check (local dev server, a separate browser, kill switch on and budgets $0 read back before and after; audit rows 14 before and after).** The ten-line notice rendered and was accepted. The first submit reused an older open attempt; five new attempts followed, each ending "Your hand-off is saved. Scoring is paused for this demo. Try again later."; the next Start showed "You've reached the practice limit for this hour. Try again later." (server 429) and left the last hand-off on screen. No console or server errors. **That check is a returning guest re-accepting the notice:** the learner in that browser was an existing guest session from Nov 13, reused by the app. The original results pane was not used.

**First sign-in, checked afterwards in an isolated browser context** (the same dev server opened as `http://app.localhost:3000`, which shares no cookies with `localhost`; kill switch on, budgets $0 and audit rows 14 read back). "Continue as Guest — Learner" created a new guest (guest profiles 11 to 12), showed the ten-line notice, and after "I understand, continue" opened `/learn` with no submitted hand-offs; the profile reads `typed-2`. No console errors. A first try on `http://127.0.0.1:3000` created one more guest and showed the notice, but the accept button did nothing there: the Next.js dev server blocks its scripts for that host (`allowedDevOrigins`), a development-server effect and not an app defect. That guest (no notice accepted) is left to expire. **Not checked in a browser:** a first sign-in on a production build or on the hosted site.

**Subagent review (read-only).** No defect in the three changes; lock order consistent, no other code path inserts a hand-off attempt, every notice gate uses the current version, migration 0003 leaves nothing behind after cleanup. Three untested cases were added afterwards (a multi-byte character split across chunks, a `Content-Length` that is not a plain number, a request with no body). Two notes on the notice, **not changed** (the wording is Sim's approved text): line 8 does not mention that a guest educator's review rows are also deleted, and no guest can create such rows in this build; off Vercel the stored address hash is the hash of a constant, which "may be stored" covers. The review was not repeated after the added tests.

**Mistake recorded.** The first commit of the attempt limit was made while the full run had one failing test, because the command chained the commit after a filter instead of the test's exit status. It was amended before anything else was built on it (`78b01c9` is the amended commit); later commits were gated on the exit status.

**Known issue (C33), resolved locally by the test scheduling below.** The failing test was the 70-way race in `tests/db/guest-access.test.ts`, on "Insufficient database connection capacity" (it needs 72 free of the local server's 100, and test files run in parallel). The new attempt tests made the overlap more likely. Measured: all of the first 5 full runs failed; 1 of 4 after the attempt-test pool was lowered from 10 to 6; 3 of 37 after a 1 s idle timeout was added. The tree before C23 failed 0 of 12. Two fixes were tried and the failure remained, so work on it stopped (`CLAUDE.md` §7) and the root fix went to Sim.

**Test scheduling (boundary extended to `vitest.config.ts` by Sim, Nov 18).** Two Vitest projects: `unit` (as before) and `db` with `fileParallelism: false`, so database test files run one file at a time. Measured with a 0.1 s sampler on the local server:
- Old scheduling, one full run: 11 test schemas alive at once, 38 connections, and the run failed. New scheduling: at most 2 schemas at once, and `tests/db/scoring.test.ts` alone reaches 2, so files no longer overlap.
- Unit files are not serialized: the `unit` project ran its 926 tests in 2.85 s, against 2.86 s for the same files under the old config.
- Concurrency inside a test is kept: the 70-way race reached 79 open connections, and the per-learner lock test still sees two requests waiting.
- **15 consecutive full runs, by Vitest's exit status: 15 passed, 0 failed; 1,229 tests each; 7.4 to 7.9 s per run** (about 3 s before). `pnpm vitest run tests/db` and single-file runs work as before. CI was not run with this config.

**Not done.** Push, deploy and the Vercel check; hosted rename (C21) and reseed (C20); reopening hosted guests; S5. Each needs Sim's separate approval.

## 2026-11-18 — C21 applied to the hosted database: Bed 12 patient id is `synthetic-bed12` (Sim)

Records only; no code changed. KNOWN_ISSUES C21, step toward C02 (REQ-NONFUNC-026, REQ-FUNC-008). Each step was approved separately by Sim on Nov 18: first the dry run and a read-back of the hosted settings, then the apply. **Nothing else was changed on the hosted database: no reseed (C20), no change to `access_limits`, no guest or session touched. Not pushed.**

**Target (read, not assumed).** `aws-1-us-west-1.pooler.supabase.com:5432/postgres` (session pooler, C10), Supabase project ref `ojrblswdyizaucdnikln`, **confirmed by Sim against the dashboard**. PostgreSQL 17.11, `max_connections` 60; `schema_migrations`: `0001` and `0002` applied 2026-11-15 04:35 UTC, `0003` applied 2026-11-18 21:09 UTC. All read-backs ran inside a `read only` transaction from a scratch script (not committed) with `--env-file=.env.hosted`; the file itself was not read.

**Before (hosted, about 22:36 UTC).** One patient, `synthea-bed12`, internal id `7f34fad2-c6fc-4f3a-bb04-1386acb8150f`; the old id 46 times in the bundle, once in `chart_json`, in one chart-line reference; `synthetic-bed12` nowhere. 20 chart lines, 1 scenario, title "Bed 12: Falling Pressure and Low Potassium". 28 profiles, 13 attempts, 2 units, 0 `audit_log` rows.

**Dry run.** `pnpm tsx --env-file=.env.hosted scripts/rename-patient-id.ts --from synthea-bed12 --to synthetic-bed12`, exit 0: `DRY RUN (rolled back)`, replaced 46 + 1 + 1, left alone 20 chart lines and 1 scenario, old id elsewhere "nowhere". A second read-back was identical to the first (patient and scenario row versions, md5 of the bundle and of `chart_json`, a fingerprint over the 20 chart lines with their row versions), so the dry run saved nothing.

**Apply (about 22:38 UTC).** The same command with `--apply`, exit 0: `APPLIED: renamed`, replaced 46 in the FHIR bundle, 1 in `chart_json`, 1 chart line reference; internal id unchanged. A further run without `--apply`: `NO CHANGE: already_renamed`.

**Read-back after the apply.**
- One patient, `synthetic-bed12`, the same internal id. New id: 46 in the bundle, 1 in `chart_json`, 1 chart-line reference (`Patient/synthetic-bed12`). Old id: 0, 0, 0, and the script's whole-schema search says "nowhere".
- 20 chart lines, all on that patient; exactly 1 chart line was written by the apply transaction. 1 scenario, on that patient, row version unchanged.
- Unchanged against the observed baseline: 28 profiles, 13 attempts, 2 units, 2 guest profiles, 0 `audit_log` rows, the three migrations, and the whole `access_limits` row including `updated_at`.

**Hosted `access_limits`, read back for the first time by Claude; left as found.** Kill switch on; daily and total budget 0; `guest_creates_per_hour` 0; `guest_creates_per_addr_per_hour` 0; `guest_session_hours` null; `model_prices` empty. Vercel's `MODEL_KILL_SWITCH` variable was not read.

**Observations (not explained; nothing changed).**
- `access_limits.updated_at` is 2026-11-17 02:15:08 UTC (Nov 16, 6:15 PM Pacific). The records hold no hosted settings change after the Nov 14 close. **The reason for this update is unconfirmed.**
- Two unexpired guest profiles exist, expiring 2026-11-24 02:14:10 and 02:14:34 UTC, which is 168 hours after about 02:14 UTC on Nov 17. With the 26 seeded profiles they make 28; there are 13 attempts against 12 seeded. **Whether these are the learner and educator sessions in Sim's Chrome is unconfirmed.** By Sim's instruction they are left to expire naturally.

**Still open.** The hosted database holds the descriptive scenario title until the reseed (C20; same `DEMO_AS_OF`, C07). Reseeding, reopening guest creation and any push are separate decisions for Sim.

## 2026-11-18 — C20 applied to the hosted database: reseed, neutral scenario title (Sim)

Records only; no code changed. KNOWN_ISSUES C20, C21 step (3), C07; step toward C02 (REQ-NONFUNC-026, REQ-FUNC-008). Sim approved planning and read-only checks first, then **Sim ran the hosted seed** after the plan came back. Claude ran only read-only transactions against the hosted database. **No change to `access_limits`, no guest or session touched, hosted guests still closed. Not pushed.**

**Planning checks (read-only).**
- `DEMO_AS_OF`: all 8 hosted snapshots had `as_of` 2026-11-20T02:00:00Z, the same instant as `2026-11-19T18:00:00-08:00`; `.env.hosted` supplies that value. **Vercel's production variable was not read by Claude** (the browser pane was not signed in to Vercel; no CLI). The only record of it is C07 (Nov 14).
- Target of `.env.hosted`: `aws-1-us-west-1.pooler.supabase.com:5432/postgres`, project ref `ojrblswdyizaucdnikln` (session pooler, C10). `content/`, `scripts/` and `lib/` are identical between the deployed commit `6616bb3` and the local tree.
- Commit boundaries of `scripts/seed.ts`, read from the code: units (2 statements), profiles (1 statement), chart (1 transaction), scenario with secrets, key and items (1 transaction), incidents (1 transaction per unit), seeded attempts (1 transaction), snapshots (1 transaction, identical rows left alone).
- Expected change, from a comparison of seed-owned data between hosted and the local database (content hashes, session time zone UTC): only `scenarios.title` and `scenario_secrets.script_json`. Everything else already matched.

**Seed (run by Sim).** `DEMO_AS_OF=2026-11-19T18:00:00-08:00 pnpm tsx --env-file=.env.hosted scripts/seed.ts`. Output: units 2, profiles 26, chart lines 20, key items 11, seeded attempts 12; 4-West 25 and 3 North 17 synthetic incident reports; 4-West deterioration `alert`, fall safety `watch`, hand-off and medication `none`; 3 North all `none`.

**Read-back after the seed (same target and ref).**
- `scenarios.title` is "Bed 12: Patient hand-off"; `script_json` now has `resultsTitle`. Scenario id, type, version 1.0, status and `scenario_json` unchanged. Every seed-owned comparison now equals the local database.
- Chart line 1 reads `Patient/synthetic-bed12`. Patient `7f34fad2-c6fc-4f3a-bb04-1386acb8150f`, `synthetic-bed12`, content unchanged (row rewritten). The 20 chart-line ids, 11 key-item ids and 8 snapshot ids are unchanged by fingerprint.
- 4-West deterioration snapshot at 2026-11-20T02:00:00Z: `alert`, same id (`cd8aa9cf-78b4-4588-b1eb-cd39c46fb54d`) and same content hash as before the seed. `readUnitWarnings` (the app's read function), called from a scratch script inside a read-only transaction with an in-memory educator object for 4-West: status ok, one deterioration Alert banner, "about 75%", 4 against baseline mean 0.875; fall safety Watch (3 against 0.375); hand-off and medication None.
- Unchanged against the observed baseline: 28 profiles, 2 guest profiles, 13 attempts (12 seeded, 1 not), 42 incident reports, 8 snapshots, 0 `audit_log`, 0 `model_usage`, no price row. The non-seed attempt `b102e42b-027a-4963-b73a-a740e5321292` (in progress, no transcript) and both guest rows with their profile rows keep their row versions and expiries; both guests are still on notice `typed-1`. `access_limits` keeps its row version: kill switch on, both budgets 0, guest creation 0 and 0, session hours null, `updated_at` 2026-11-17 02:15:08 UTC.

**Not verified.** No deployed page was opened after the reseed: that needs a new guest (creation is closed) or accepting `typed-2` in an existing session, which Sim ruled out; it belongs to the reopening step. Vercel's `DEMO_AS_OF` and `MODEL_KILL_SWITCH` were not read. The seed's own start and end times were not recorded.

**Still open.** Reopening guest creation (168 hours, 10 per address per hour, 100 overall; kill switch on, budgets $0), S5, and any push: each Sim's separate decision.

## 2026-11-18 — C02: hosted guest creation reopened for judges; live check with two fresh guests (Sim)

Records only; no code changed. KNOWN_ISSUES C02 (REQ-NONFUNC-026, REQ-FUNC-008). Sim approved the plan and asked Claude to run it (Nov 18). **Hosted scoring stays closed: kill switch on, both budgets 0, no price row. Not pushed.**

**The one write (about 22:51 UTC).** Target `aws-1-us-west-1.pooler.supabase.com:5432/postgres`, project ref `ojrblswdyizaucdnikln`, checked by the script before it connected. One `update access_limits` in one transaction, guarded so it matches only the closed row (kill switch on, budgets 0, creation 0 and 0, hours null): `guest_session_hours = 168`, `guest_creates_per_addr_per_hour = 10`, `guest_creates_per_hour = 100`, `updated_at = now()`. One row updated. Read-back: only that row changed (`updated_at` 2026-11-18 22:51:02 UTC); kill switch, budgets, counts, guests, the open attempt, seed-owned data and all ids unchanged.

**Live check on `https://shiftready-mauve.vercel.app` (deployment of `6616bb3`), in the app's browser pane, which held no session for the site (`/learn` redirected to `/login`). Sim's Chrome sessions were not used.**
- Guest learner: "Continue as Guest — Learner" showed the ten-line `typed-2` notice; after "I understand, continue", `/learn` listed "Bed 12: Patient hand-off". The chart page shows that title, the badge `FHIR R4 Patient/synthetic-bed12`, line #14 `FHIR R4 Observation/obs-k-31 | LOINC 2823-3`; the served document holds no "Falling Pressure", "Low Potassium" or "synthea". Start, 142 characters of synthetic test text, Submit: "Your hand-off is saved. Scoring is paused for this demo. Try again later." with the text locked. No console errors.
- Guest educator: notice, then `/educator` with "Demo date: fixed at Thu, Nov 19, 2026, 6:00 PM PST", the 4-West deterioration Alert ("about 75%", "Incident reports this week: 4 (baseline weekly mean 0.875, threshold 2.875)"), fall safety Watch (3 against 0.375, threshold 2.375), hand-off and medication None, and the 3 North card "Not shown: group too small". No console errors. **This shows Vercel's `DEMO_AS_OF` matches the stored snapshots** (a mismatch would answer "not available yet"); the variable itself was still not read.

**Read-back after the check.** 30 profiles, 4 guest profiles, 14 attempts (12 seeded, 2 not), 0 `audit_log`, 0 `model_usage`, no price row; `access_limits` unchanged since the write. New test guests, both `typed-2`, expiring 2026-11-25 22:51 UTC: learner `66848cf7-ff53-4350-b638-4dc94546d44e`, educator `7f5aa00d-70a3-4c23-910f-d706f0d81f58`. New attempt `94c5f7be-fe4d-470e-bff7-d525be9736ce`: submitted, scoring `not_started`, no feedback. The two older guests (still `typed-1`) and the open attempt `b102e42b-…` keep their row versions.

**Not done / not verified.** A literal incognito or private window (S5 still owes that). The drill-down page, the results page (no hosted result can exist), the 429 attempt limit and the sign-in limits on hosted. Vercel's `MODEL_KILL_SWITCH`. Vercel runtime logs after the check. The two test guests and the test attempt are left to expire; `pnpm guests:cleanup` at the end of judging (D3).

## 2026-11-18 — Push `6616bb3..b76c25b`; deployment mapping not confirmed; S5 pre-check without incognito (Sim)

Records only; no code changed. Ticket S5; KNOWN_ISSUES C02. Sim approved the push, then the mapping check and S5 (Nov 18). **No hosted database write by Claude in this step. Guest creation stays at 168 hours, 10 and 100; kill switch on, budgets 0. Sim's Chrome sessions were not used.**

**Push.** `git push origin main`: `6616bb3..b76c25b`, six records commits (`ee8285f`, `fd56669`, `0d61d13`, `85a5fb2`, `03e92c1`, `b76c25b`), four files (`HANDOFF.md`, `PROJECT_STATE.md`, `docs/CHANGELOG.md`, `docs/KNOWN_ISSUES.md`). `git ls-remote`: remote `main` = `b76c25b`; local level with `origin/main`. The app code is that of `6616bb3`.

**Deployment mapping: NOT confirmed.** What was seen: GitHub commit status for `b76c25b` from Vercel, `success`, "Deployment has completed" (22:57:33 UTC), pointing at Vercel deployment `5ReYX6fs2HA2Tt6t7gbbSSdKfwgo`; `/api/health` on the production domain 200. What was not seen: the Vercel page that shows which deployment the domain `shiftready-mauve.vercel.app` serves. The app's browser pane is not signed in to Vercel, the repository has no GitHub deployment records, and the site's responses carry no commit or deployment id. **Outstanding for Sim:** open that deployment in Vercel and confirm Production (Current) with the domain.

**S5: literal incognito was not available to Claude, so that check is OUTSTANDING.** The app's browser pane is not an incognito window and still held the two test guests created at the reopening check, so no fresh sign-in was possible there. What was checked instead, after the redeploy, in those existing test sessions (not fresh, not incognito):
- Educator: `/educator` shows "Demo date: fixed at Thu, Nov 19, 2026, 6:00 PM PST" and the 4-West deterioration Alert ("about 75%", 4 against baseline 0.875, threshold 2.875). **"Review evidence" opens the drill-down** `/educator/alerts/cd8aa9cf-78b4-4588-b1eb-cd39c46fb54d`: Signal A above threshold (critical cues 5 and 6 at about 75% of 12 active learners, index 1.5 against 1.2), Signal B above threshold (4 this week; baseline weeks 1, 0, 1, 2, 1, 1, 0, 1; mean 0.875; SD 0.599; threshold above 2.875), rule `uew-1.0`, "Huddle drafting is not available yet." No console errors.
- Learner: the chart page shows "Bed 12: Patient hand-off" and the badge `FHIR R4 Patient/synthetic-bed12`; `/learn` lists the earlier test submission under "Your submitted hand-offs" ("Bed 12: Patient hand-off 2026-11-18 22:51 UTC", "No item feedback yet"). After leaving and returning, the scenario page offers "Start hand-off" again and no longer shows the saved message.
- The fresh-guest items of S5 (the `typed-2` notice on first sign-in, one saved submission with the scoring-paused message) were seen once, before the redeploy, in the reopening check (entry above), in the same pane when it held no session.

**Read-back (read-only) after the checks.** Identical to the state after the reopening check: 30 profiles, 4 guest profiles, 14 attempts, 0 `audit_log`, 0 `model_usage`, no price row; `access_limits` unchanged. No new guest and no new attempt.

**Outstanding for S5 (Sim, in a literal incognito or private window):** both guest buttons from a fresh window; the `typed-2` notice; neutral title and chart badge; one saved submission with "Scoring is paused for this demo"; educator demo date, Alert and "Review evidence"; then the portal submission and its saved confirmation. S5 stays unticked.

## 2026-11-18 — Production mapping confirmed; S5 judge flow run in Chrome Incognito (Sim)

Records only; no code changed. Ticket S5; KNOWN_ISSUES C02. **Supersedes "NOT confirmed" and "OUTSTANDING" in the entry above for the mapping and the incognito re-test.** Sim asked for both and enabled the Claude extension in Incognito (Nov 18). No hosted database write by Claude except the rows the judge flow itself creates. Guest limits unchanged (168, 10, 100); kill switch on, budgets 0.

**Production mapping: confirmed.** Vercel deployment page `5ReYX6fs2HA2Tt6t7gbbSSdKfwgo`, read in Sim's signed-in Chrome (a new tab, closed afterwards): Status Ready, Latest; Environment Production, Current; Domains `shiftready-mauve.vercel.app` (plus the `git-main` and deployment addresses); Source `main` at `b76c25b`.

**How Incognito was established.** Claude's Chrome tools cannot open or close windows. The first tab they opened was in the regular profile (it landed on the notice pages of Sim's two existing sessions; nothing was clicked). After Sim opened an Incognito window and connected the extension there, the tools' tab had no ShiftReady session: `/learn` and `/educator` both redirected to `/login`. Claude did not see the window itself; that it is Incognito rests on Sim's statement and on the absent sessions.

**Learner (Incognito, about 23:07 UTC).** "Continue as Guest — Learner" created a guest and showed the `typed-2` notice (ten lines, with "currently paused" and "seven days"); after "I understand, continue", `/learn` listed "Bed 12: Patient hand-off". Chart page: that title, badge `FHIR R4 Patient/synthetic-bed12`, no "Falling Pressure", "Low Potassium" or "synthea" in the served document. Start, 138 characters of synthetic test text, Submit: "Your hand-off is saved. Scoring is paused for this demo. Try again later.", the text under "Your submitted hand-off (locked)" and no text box. No console errors.

**Educator (about 23:13 UTC): the same Incognito session as the learner run, not a separate window.** Sim reopened Incognito twice, but each time the tools' tab still held the 23:07 learner session (`/learn` opened and listed the 23:08 submission), so the Incognito session had not ended; why was not established. Sim approved running the educator half there. No educator session existed in it (`/educator` redirected to `/login`). "Continue as Guest — Educator" created a guest and showed the `typed-2` notice; after acceptance `/educator` showed "Demo date: fixed at Thu, Nov 19, 2026, 6:00 PM PST", the 4-West deterioration Alert ("about 75%", "Incident reports this week: 4 (baseline weekly mean 0.875, threshold 2.875)"), fall safety Watch and the 3 North card "Not shown: group too small". **"Review evidence" opened the drill-down** `/educator/alerts/cd8aa9cf-78b4-4588-b1eb-cd39c46fb54d`: "Recognizing deterioration: Alert", Signal A and Signal B above threshold, baseline weeks 1, 0, 1, 2, 1, 1, 0, 1, threshold above 2.875, rule `uew-1.0`, "Huddle drafting is not available yet." No console errors.

**Read-back (read-only) after both runs.** 32 profiles, 6 guest profiles, 15 attempts (12 seeded, 3 not), 0 `audit_log`, 0 `model_usage`, no price row; `access_limits` unchanged since the reopening; seed-owned data and all ids unchanged. New: guest learner `5bb2c59c-b292-44eb-8b96-3db57ddce577` and guest educator `90fa7dd1-def0-45b9-8731-cc552a19ab3f`, both `typed-2`, expiring 2026-11-25; attempt `d6dd925d-2e2c-4067-b8aa-cf193541c18a`, submitted, scoring `not_started`. Sim's two regular-profile guests are still on `typed-1` with unchanged row versions.

**Still open for S5.** The portal submission and its saved confirmation (Sim). A separate Incognito window for the educator was not achieved. Four test guests and two test attempts from Claude's checks are left to expire; `pnpm guests:cleanup` at the end of judging.

## 2026-11-18 — S3 form answers and S2 deck: drafts, review copy; both unticked (Sim)

Commits `cc709fe`, `8d15bc8`, `51559d8`. Tickets S3 and S2; REQ-NONFUNC-022, 027, 041, 042. **No app code changed, no model call, no hosted change, no push.** Sim approved the plan, then two rounds of wording edits that came from a separate reviewer; each reviewer point was checked against the code, the records or the source before it was applied. Sim's approval covers local preparation only.

**Files (all in `submission/`).** `form-answers.md` (S3), `deck-content.md` (text for the 16 template slides), `build-deck.py` (fills a copy of the template from that text; needs `python-pptx`, which is not a project dependency and was run from a scratch environment), `ShiftReady-deck.pptx`, `ShiftReady-deck-review.pdf`. The Hack2skill template itself is not in the repository and was not modified.

**The template is 16 fixed prompts, not the 10-slide outline of `docs/06b` §2.** Slides: title, team members, team capability (1,000 characters), diagram, users and outcome, success measures, evidence, data sources, risks and safeguards, hardware, guest access (slide 11), path to pilot, IP, conflict of interest, one additional slide, closing. The additional slide carries the feature status and the back-test table. Its "Additional Slide" label sat near the bottom of the template slide and was moved to the heading position.

**Sim's decisions (Nov 18)**
- Role "computer science student" (replaces "software engineering student" in `feature-status.md`); affiliation "Independent"; solo team. The nursing student is not confirmed and is not named.
- AI assistance is disclosed: "I built and tested ShiftReady with AI coding assistance and deployed the guest demo."
- **Synthetic wording narrowed everywhere:** "The patient charts, seeded learner records and incident reports are synthetic." Real visitors create guest profiles and submit text, so "all learners" and "everything shown" were too broad. Applied to `feature-status.md` and to the video opener, which now ends "The patient and unit data shown here are synthetic."
- Slide 7 carries one outside figure only (below). Slide 12 carries no pricing or turnover-cost figure.
- No provider-retention claim while that review is open.

**Changes to wording approved earlier (`2d08378`).**
- `feature-status.md`: guest access open on the hosted site since Nov 18 and checked through both buttons; the hosted hand-off saved and locked with "Scoring is paused for this demo"; the dashboard seen hosted on Nov 14 and Nov 18; public scoring paused; the huddle row holds Sim's sentence verbatim; 1,229 tests; the role and the synthetic sentence above. Scoring and results stay **Partial**.
- `video-script.md`: the opener's last sentence. Narration is now 334 words (330 before), counted by script. **The opener is now the densest segment: 42 words in 15 s, about 168 words per minute.** Computed speech: about 2:14 at 150 words per minute, about 2:34 at 130. Sim's read-through decides whether it needs a trim.

**Character counts (measured by script on the paste-ready text, spaces and line breaks included; all three texts are plain ASCII).** Project summary 1,990 of 2,000 (1,998 if a line break counts as two). "Built during the challenge" 1,475 of 1,500 (1,483). Team capability 779 of 1,000 (781). The portal's own field labels and limits were not seen; the limits are those of ticket S3 and the template.

**Outside figure, checked at the source (Nov 18, by a page fetch, not by reading the PDF).** Kavanagh and Sharpnack, OJIN 26(1), 2021, Manuscript 2, doi:10.3912/OJIN.Vol26No01Man02: 2020 year-to-date data, n = 1,222, 9% in the acceptable range, in a table titled "Site-Specific PBDS Assessment Data". **The other four figures of `docs/02a` §1.2 were not verified and are not used.**

**Checked against the code or records before wording was changed.** `/login`, `/notice`, `/limitations` and the health route are public, so the access claim reads "protected pages and APIs". The 3 North card is visible and shows "Not shown: group too small", so slide 11 says its results are suppressed. Guest sign-in has no name or email field, and the hand-off is free text. Dependency licenses as the installed packages declare them (`pnpm licenses list --prod`): Next.js, React and zod MIT; `postgres` The Unlicense; `@anthropic-ai/sdk` Apache-2.0.

**Export and checks (local).** PowerPoint exported the PDF through AppleScript; no LibreOffice is installed. **A first re-export silently reused a copy PowerPoint still had open and produced a stale PDF;** exports now go through a uniquely named temporary copy. Measured on `51559d8`: 16 PDF pages and 16 slides; 662,182 bytes (0.63 MB against the 5 MB limit); every page viewed as an image, no overlap and no text off the page; smallest type 7 pt (slide 4 legend), 7.5 pt in the diagram boxes, 8 pt in the slide 13 table, 9 pt or more elsewhere; page 11 holds a link to `https://shiftready-mauve.vercel.app`, and that address answered 200 at `/login`. Banned-wording search on the submission files: no hits. The huddle sentence is verbatim in the form answers, the deck text and the feature status. `pnpm tsc --noEmit` exit 0; `pnpm build` passed; `pnpm vitest run` 1,229 passed, 30 files, at the start of the session (no code changed after it).

**Deviation, small.** Sim's edit said "before a hospital pilot"; slide 12 reads "before any pilot on a hospital unit", because `docs/02a` §0.2 lists "hospital pilot" among the phrases not to write about this project.

**Not done / not verified.** The slide 11 link was not clicked in a PDF viewer. The portal fields and the challenge window were not seen; "built during the challenge" gives dates (first commit Nov 9, 2026) and makes no claim about the window. Six `[CONFIRM]` items remain in the review copy: country, age declaration, conflict of interest, each sentence of the IP declaration, no reused earlier code (`docs/02b` §4.3), provider retention terms. **The PDF is a review copy, not the final file. S2 and S3 stay unticked** until Sim resolves those items and the final PDF is rebuilt and re-checked.

## 2026-11-18 — Back-test diagnostic; slide 6 explanation; optional success-measure answer (Sim)

**No rule, constant, generator or metric changed.** The 10-seed headline stays: sensitivity 33% (missed), PPV 25% (missed), 0.07 false Alerts per 26 control unit-weeks (met).

**Diagnostic (`1d78122`).** `pnpm tsx scripts/backtest/diagnose.ts` reads the same rule, generator, weekly replay and seeds as `pnpm backtest --multi` and writes `submission/backtest/DIAGNOSTIC.md`. It stops if its counts do not add up to the back-test scores. Synthetic back-test result, pooled over seeds 2026 and 1 to 9: 100 affected units, 33 with a first Alert before the event week, 67 missed. In 56 of the 67, at most one of the two signals fired before the event (28 practice misses only, 20 neither, 8 incidents only); in 11 both fired in different weeks. Of 96 false Alert episodes, 53 were first Alerts for the correct problem in the event week (18) or later (35), 35 were repeats, 5 were on control units and 3 were another family or before onset. Flagged for the correct family by the event week: 51 of 100.

**Wording (Sim approved the text Nov 18).** Slide 6 gains two lines under the table, in `deck-content.md` and `build-deck.py`. `form-answers.md` gains section 2.3, an optional success-measure answer (652 characters), for use only if the portal has that field. The Project summary is unchanged at 1,990 characters.

**Not done / not verified.** The PPTX and the review PDF were not rebuilt, so they still show the old slide 6, and the fit of the two new lines on the slide is unchecked. Rule changes explored on scratch copies (a daily recheck after a Watch, one open Alert per problem) are not in the repository and are left until after Nov 20.

## 2026-11-18 — S2 review copy rebuilt with the new slide 6; S2 stays unticked (Sim)

`submission/ShiftReady-deck.pptx` and `ShiftReady-deck-review.pdf` rebuilt from `build-deck.py` at `2f035a7` (template from Sim's Downloads, `python-pptx` 1.0.2, PDF exported by PowerPoint from a uniquely named copy). **Still a review copy, not the final file:** the `[CONFIRM]` items are unchanged.

**Measured.** PDF 16 pages, 662,917 bytes. Page text compared with the earlier review PDF: only pages 3 and 7 (1,229 to 1,231 tests) and page 6 (the two diagnostic lines) differ. Page 6 viewed as an image: the two lines and the four "Next measures" bullets fit above the footer, no overlap. Page 11 still links to `https://shiftready-mauve.vercel.app`. `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,231 passed, 31 files.

**Not done.** Pages other than 6 were not viewed again as images (their text is unchanged or changed by one number of the same length). The slide 11 link was not clicked in a PDF viewer. No push.

## 2026-11-18 — S2 and S3: Sim's confirmations applied; final-candidate PDF built; both unticked (Sim)

**Sim's answers (Nov 18, in the session).** Country "United States"; age 24; conflict of interest "None" as drafted; no code reused from an earlier project (both `docs/02b` §4.3 items); the IP declaration confirmed with one sentence replaced. "All patient, learner and incident content in the prototype is synthetic or written for the prototype." became the approved synthetic sentence: "The patient charts, seeded learner records and incident reports are synthetic."

**Changed.** `submission/deck-content.md`, `build-deck.py` and `form-answers.md` carry the answers; no `[CONFIRM]` marker is left in the deck. `ShiftReady-deck.pptx` rebuilt; `ShiftReady-deck.pdf` is the final candidate; `ShiftReady-deck-review.pdf` removed so the marked copy cannot be uploaded by mistake.

**Measured.** PDF 16 pages, 661,177 bytes (limit 5 MB). Page text compared with the previous build: only pages 2, 8, 13 and 14 differ, each as intended. Pages 2, 13 and 14 viewed as images: no overlap, nothing off the page. No "CONFIRM" or "Draft" text on any page. Page 11 links to `https://shiftready-mauve.vercel.app`. `pnpm tsc --noEmit` exit 0, `pnpm vitest run` 1,231 passed (31 files) and `pnpm build` passed, on the same code.

**Still open (Sim).** Provider retention terms: not answered; slide 8 keeps "open until verified" and makes no claim, now without the marker. Whether Sim's name may appear only on slides 2 and 13. The country and age wording against the portal's own fields; the portal's field list, limits and challenge window; clicking the slide 11 link in a PDF viewer. S2 and S3 are ticked only after Sim approves the final PDF and the form text. No push.

## 2026-11-18 — S2 ticked: Sim approved the final deck PDF (Sim)

Sim approved `submission/ShiftReady-deck.pdf` (`3d4475f`; 16 pages, 661,177 bytes; slide 11 has the guest instructions). S2 is ticked with an Evidence Log row. S3, S4 and S5 stay unticked. Not pushed.

## 2026-11-18 — Push `b76c25b..124f8a8`; deployment not checked; handoff (Sim)

On Sim's approval, `git push origin main` moved `origin/main` from `b76c25b` to `124f8a8` (15 commits: records, submission files, the back-test diagnostic script and its two tests). No app code changed since `6616bb3`. **Not checked:** which commit production serves after the push, and the guest flow on it. `HANDOFF.md` rewritten for the S3, S4 and S5 steps.

## 2026-11-18 — S3 ticked: form answers fitted to the portal's own fields; Sim approved (Sim)

Commits `6949167`, `882d316`, and the records commit after them. Ticket S3; REQ-NONFUNC-022, 027. **No app code changed, no model call, no hosted change, no push.**

**The portal form, read on Nov 18 at about 5:09 PM Pacific.** Sim asked for the form to be read in the browser. The app's browser pane was not signed in to `hack2skill.com`, so on Sim's instruction it was read through Claude in Chrome, in a new tab that was closed afterwards. Only page text and field attributes were read; nothing was typed into the form and nothing was submitted. The "Project Submission" form has ten required fields: Challenges (one choice); Solution summary (counter 0/2000); Solution stage (one choice); What has been built during the challenge? (0/1500); Technology type (checkboxes); Prototype / Deployment Link (0/1024); deck upload (PDF up to 5 MB); conflict of interest (five specific conflicts and a "None" box); software or hardware (one choice); demo video link (0/1024, viewable by anyone with the link, under 3 minutes). `submission/form-answers.md` section 0 lists each label, its options and the answer.

**Not on the form:** title, one-line description, success measures, country, age, role, affiliation. The open questions about country and age wording are closed; those texts stay in the file but are not needed for the portal.

**Window and deadline.** The form shows 15/10/2026 02:30 AM to 20/11/2026 10:29 AM under an "IST" label. Its countdown read 01d 17h 19m at 5:09 PM Pacific on Nov 18, which ends at about 10:28 AM Pacific on Nov 20, so the times are in the browser's local zone and the recorded deadline (Fri Nov 20, 10:29 AM Pacific) holds.

**Measured.** Summary 1,990 of 2,000 (1,998 if a line break counts as two); built 1,475 of 1,500 (1,483); link 35 of 1,024; all blocks plain ASCII. Banned-wording search on `form-answers.md`: no hits. `pnpm vitest run` 1,231 passed, 31 files; `pnpm tsc --noEmit` exit 0; `pnpm build` passed.

**Sim's approval (Nov 18).** Three points were put to Sim: the form's five specific conflicts, the Oct 15 start of the window against "in October and early November 2026" for the concept and specifications, and the bare site address as the prototype link. Sim approved the answers as drafted and S3 was ticked. Also fixed: the Deck row in the form answers still said "Not made yet".

**Not done / not verified.** How the portal counts a line break (the text boxes carry no `maxlength`). Sim ticks the conflict box in person at submission. The video link waits on the S4 recording. Production was not checked after the push of `124f8a8`. Provider retention terms, Sim's name on slides 2 and 13 only, and the slide 11 link click are still open.

## 2026-11-18 — Push `124f8a8..a3dbee5`; production mapping confirmed on `a3dbee5`; S5 pre-check without a fresh session (Sim)

Records only; no code changed. Ticket S5. Sim approved the push, then asked to skip S4 for now and do the rest (Nov 18). **No hosted database write, no new guest, no new attempt, no model call. Nothing was typed into the portal form.**

**Push (about 01:12 UTC Nov 19).** `git push origin main`: `124f8a8..a3dbee5`, four commits (`9b18f5b`, `6949167`, `882d316`, `a3dbee5`), records and `submission/form-answers.md` only. Local level with `origin/main` after a fetch. The app code is that of `6616bb3`.

**Production mapping: confirmed.** GitHub commit status for `a3dbee5` from Vercel: `success`, "Deployment has completed" (01:13:02 UTC). Vercel deployment page `7Q7h9wta3SVNYedhYQhJZdiuzVEX`, read in Sim's signed-in Chrome (a new tab, closed afterwards): Status Ready, Latest; Environment Production, Current; Domains `shiftready-mauve.vercel.app` (plus the `git-main` and deployment addresses); Source `main` at `a3dbee5`.

**Checked on the live site after the deploy (about 01:13 to 01:16 UTC).**
- With no session (`curl`, no cookies): `/api/health` 200; `/login` 200 with both "Continue as Guest" buttons and none of "Falling Pressure", "Low Potassium", "synthea"; `/learn` and `/educator` answer 307 to `/login`.
- In the app's browser pane, in the two test sessions from the reopening check (not fresh, not incognito): `/educator` shows the fixed demo date, the 4-West deterioration Alert ("about 75%", 4 against baseline 0.875, threshold 2.875), fall safety Watch (3 against 0.375, threshold 2.375). The drill-down `/educator/alerts/cd8aa9cf-78b4-4588-b1eb-cd39c46fb54d` shows Signal A above threshold (cues 5 and 6, about 75% of 12, index 1.5 against 1.2), Signal B above threshold (4; baseline weeks 1, 0, 1, 2, 1, 1, 0, 1; mean 0.875; SD 0.599; threshold above 2.875), rule `uew-1.0`. `/learn` lists "Bed 12: Patient hand-off" and the 22:51 UTC test submission. The chart page has that title, the badge `FHIR R4 Patient/synthetic-bed12`, "Start hand-off", and none of the three old strings. No console errors.

**Not done / not verified.** A fresh guest sign-in on `a3dbee5` (the notice, a new saved submission): last passed in Incognito on `b76c25b`, which has the same app code. Claude's tools cannot open an Incognito window. The hosted database was not read. **The portal submission cannot be made yet: the demo video link is a required field and S4 is not recorded.** S4 and S5 stay unticked.

## 2026-11-18 — S5 judge flow with fresh guests on `a3dbee5` (Sim)

Records only; no code changed. Ticket S5. **Supersedes "A fresh guest sign-in on `a3dbee5`" under "Not done" in the entry above.** Sim said the Chrome extension has Incognito access and asked for the check (Nov 18). No hosted database write by Claude except the rows the flow itself creates. Nothing was typed into the portal form.

**Session.** One tab opened by Claude's Chrome tools, closed afterwards. Before any click, `/learn` and `/educator` both redirected to `/login`, so the tab held no ShiftReady session. Claude did not see the window: that it is Incognito rests on Sim's statement and on the absent sessions. Learner and educator ran in the same tab, one after the other.

**Learner (about 01:17 UTC Nov 19).** "Continue as Guest — Learner" opened `/notice?as=learner` with the ten-line notice ("currently paused", "seven days"); after "I understand, continue", `/learn` listed "Bed 12: Patient hand-off". Chart page: that title, badge `FHIR R4 Patient/synthetic-bed12`, none of "Falling Pressure", "Low Potassium", "synthea" in the served document. Start hand-off, 145 characters of synthetic test text, Submit: "Your hand-off is saved. Scoring is paused for this demo. Try again later.", the text under "Your submitted hand-off (locked)", no text box.

**Educator (about 01:18 UTC).** `/educator` redirected to `/login` (no educator session). "Continue as Guest — Educator" opened the ten-line notice; after acceptance `/educator` showed "Demo date: fixed at Thu, Nov 19, 2026, 6:00 PM PST", the 4-West deterioration Alert ("about 75%", 4 against baseline 0.875, threshold 2.875), fall safety (3 against 0.375, threshold 2.375) and "Not shown: group too small". The "Review evidence" link points at `/educator/alerts/cd8aa9cf-78b4-4588-b1eb-cd39c46fb54d`; that page, opened by its address, shows "Recognizing deterioration: Alert", baseline weeks 1, 0, 1, 2, 1, 1, 0, 1, threshold above 2.875, rule `uew-1.0`, "Huddle drafting is not available yet."

**Console.** Five errors, all from a browser extension (`Grammarly.js`, style links); none from the site.

**Not done / not verified.** The hosted database was not read, so the new guest ids and the new attempt id are not recorded: one guest learner, one guest educator and one submitted attempt were added, left to expire; `pnpm guests:cleanup` at the end of judging. The "Review evidence" link was read and its address opened, not clicked. Portal not submitted: the video link is required. S4 and S5 stay unticked.

## 2026-11-18 — Hosted scoring: Sim decided to enable it for judging; notice `typed-3` built locally (Sim)

Ticket B4 (REQ-FUNC-025 to 027, REQ-NONFUNC-026), KNOWN_ISSUES C02; notice per REQ-FUNC-008. **Local only: no push, no hosted database write, no model call.** Sim said judges will use the live prototype and decided to turn hosted scoring on (Nov 18), against Claude's recommendation to keep it off this close to the deadline.

**Sim's decisions (Nov 18).** Daily budget $2 (2,000,000 micro-USD) and total budget $5 (5,000,000). Sim first proposed $0.50 a day; it was raised after reading `reserve_model_action`: each score reserves its worst case for both attempts before it runs (about $0.44 if Vercel uses the local token limits; the local one-attempt probe reserved $0.22 and settled at $0.0207), so $0.50 would admit about four scores a day and one at a time. Sim states that the Vercel environment is set and that the Anthropic account limits are in place; Claude did not read either.

**Price row to write.** `claude-sonnet-5-5` at 2,000,000 / 10,000,000 micro-USD per million tokens, the row the local probe used. Checked against Anthropic's model table as cached on Nov 3, 2026 ($2 / $10 per million tokens); not a live fetch of the pricing page.

**Changed (`lib/auth.ts`, `tests/unit/auth.test.ts`, `tests/db/attempts.test.ts`).** `NOTICE_VERSION` `typed-2` to `typed-3`, so every profile accepts again. Line 4 was "It is sent to Anthropic's Claude only when AI scoring is enabled. AI scoring is currently paused on the public demo site." and is now: "A hand-off you submit is stored in this prototype's database and is sent to Anthropic's Claude for AI scoring. If scoring is unavailable, your hand-off is still saved." Wording drafted by Claude and shown to Sim before the go-ahead. The other nine lines are unchanged.

**Measured.** `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,231 passed, 31 files; `pnpm build` passed.

**Not done / not verified.** Nothing is deployed, so production still shows `typed-2` with scoring closed (database kill switch on, budgets 0, no price row). Hosted scoring has never run. Vercel's variables were not read by Claude. The token-count preflight still runs before the rate limit and the budget (Sim has not said whether that is accepted). **The deck, both form texts, `feature-status.md` and the video script still say public scoring is paused; they are correct until scoring is enabled and must be reworded, rebuilt, recounted and re-approved after a hosted probe passes.** Order agreed: push and deploy the notice; one database write; one paid hosted probe as a fresh guest; then the submission texts. If the probe fails, the kill switch goes back on and the current submission package stays valid, except that the notice would then need its paused wording back.

## 2026-11-18 — Notice `typed-3` deployed; hosted scoring opened in the database; no hosted score yet (Sim)

Ticket B4, KNOWN_ISSUES C02. Sim approved the push ("Push it") and asked Claude to run the database write ("You run it"), Nov 18. **No model call yet: the hosted probe is not authorized.**

**Push and deploy (about 01:39 UTC Nov 19).** `git push origin main`: `a3dbee5..4fe59b9`. GitHub commit status from Vercel for `4fe59b9`: `success`, "Deployment has completed" (01:40:09 UTC), deployment `7rd5UqqZn6qEazyr9QHmak6KUWTX`. On `shiftready-mauve.vercel.app` the earlier Incognito learner session was sent to `/notice?as=learner`, which showed the new line 4; the notice was read, not accepted. The Vercel deployment page was not read (that window is not signed in to Vercel).

**The one write (01:41:46 UTC).** Target `aws-1-us-west-1.pooler.supabase.com:5432/postgres`, project ref `ojrblswdyizaucdnikln`, checked by the script before it connected; the script ran with `--env-file=.env.hosted` and Claude did not read that file. A dry run (rolled back) came first. One transaction: `update access_limits set kill_switch = false, daily_budget_microusd = 2000000, total_budget_microusd = 5000000, updated_at = now()`, guarded so it matches only the row with the switch on, budgets 0 and guest values 100, 10 and 168 (one row updated); `insert into model_prices` `claude-sonnet-5-5`, 2,000,000 / 10,000,000, after checking the table was empty. Read-back: exactly that; guest values unchanged; 34 profiles, 8 guest profiles, 16 attempts, 0 `audit_log`, 0 `model_usage`, the same counts as before the write. (The counts confirm the two guests and one attempt from the 01:17 UTC judge flow.)

**State now.** The database admits scoring. Whether a hosted score works depends on Vercel's variables (`ANTHROPIC_API_KEY`, `SCORING_MODEL`, the three bounds, `MODEL_KILL_SWITCH`), which Sim set and Claude has not read. **Any visitor can trigger a paid call from now on, and hosted scoring is unproven until a probe runs.** The deck, form texts, feature status and video script still say public scoring is paused: **they are now out of date** and need rewording, a rebuild, a recount and Sim's re-approval once a probe passes.

**To close again.** `update access_limits set kill_switch = true` (and budgets to 0); the price row can stay. The notice would then need its paused wording back.

## 2026-11-18 — First hosted scoring probe: refused as paused before any provider request; no model call (Sim)

Ticket B4. Sim authorized one paid hosted probe ("Run the probe", Nov 18). **No model call was made and nothing was spent.**

**Probe (about 01:43 UTC Nov 19, production on `4fe59b9`).** In the Incognito learner session from the 01:17 judge flow: the `typed-3` notice was accepted, a new attempt started on Bed 12, and a 789-character synthetic hand-off written from the synthetic chart was submitted. The page answered within 18 s: "Your hand-off is saved. Scoring is paused for this demo. Try again later.", with "Try scoring again" and the text locked.

**Read-back (read-only transaction on the hosted database).** `access_limits`: kill switch off, daily 2,000,000, total 5,000,000. `model_usage`: 0 rows. `audit_log`: 0 rows, so not even the token-count preflight ran. Attempt `0ff32755-6168-4c4f-b7b0-9d7e0ca12081`: `submitted`, scoring `not_started`.

**Cause (by elimination, not read directly).** `lib/scoring.ts` returns `paused` before any provider request only when `MODEL_KILL_SWITCH === 'true'` in the server environment or the database switch is on. The database switch is off. A budget or price refusal would come after the preflight and leave an audit row; there is none. So the running deployment has `MODEL_KILL_SWITCH=true`. Claude cannot read Vercel's variables; Sim has to check the Production value and redeploy after changing it.

**State.** The database still admits scoring; the environment switch is what keeps it closed, so no visitor can trigger a paid call. The live notice (`typed-3`) says hand-offs are sent to Claude for scoring, which is not happening yet. The submission texts still say public scoring is paused, which is currently true in effect.

## 2026-11-18 — First successful hosted score (one probe); hosted scoring is open (Sim)

Ticket B4 (REQ-FUNC-025 to 027, REQ-NONFUNC-005), B5. Sim reported `MODEL_KILL_SWITCH` changed on Vercel and asked for a redeploy ("Done, redeploy"); the paid probe was the one Sim had authorized. **One hosted result, one observation. B4 and B5 stay unticked.**

**Redeploy.** `git push origin main`: `4fe59b9..317673d` (two records commits). Vercel status for `317673d`: `success`, "Deployment has completed" (01:46:28 UTC Nov 19).

**Probe (01:47:16 UTC, production on `317673d`).** Guest learner created in the 01:17 judge flow, in Sim's Chrome through Claude's tools; `typed-3` accepted; new attempt on Bed 12; the same 789-character synthetic hand-off as the refused probe (written by Claude from the synthetic chart; not a seeded transcript). The scenario page answered within 20 s with "Your hand-off is saved." and the counts.

**Result (measured; from the page and the stored rows).**
- Attempt `97c0b959-1a24-4979-960c-6e5e837802e9`: `submitted`, scoring `succeeded`. Feedback `ff26757c-3692-42ca-8f57-32e64fc4c479`, 11 item rows.
- Learner-visible counts: 6 covered, 3 partly covered, 0 missed, 0 not counted, 2 held for educator review, 11 key items, 0 critical items missed. The order-of-urgency flag is shown ("A routine item came before an urgent one in your hand-off.").
- Results page `/learn/attempts/97c0b959-…/results` opens on hosted: the same counts, "You said" quotes, model comments labeled as model text and not clinically reviewed, chart line references, and the note that the 2 held items are not shown. No console errors from the site. Its heading is the scenario's `resultsTitle`, shown only after submission by design.
- Provider requests: one token count and one generation call (two attempts reserved, one started). No retry.
- Tokens: count 3,632; billed input 3,632; billed output 1,423. Prompt `handoff-score.v2`, model `claude-sonnet-5-5`.
- Time: generation 9,748 ms and token count 228 ms (`audit_log.latency_ms`); about 10.1 s from `submitted_at` to settlement. **One observation, not a limit and not a typical value.**
- Money: 440,000 micro-USD ($0.44) reserved, settled at 21,494 micro-USD ($0.021494). Nothing outstanding. `model_usage` 1 row, `audit_log` 2 rows.

**This confirms on hosted, once:** the Vercel variables are usable (key, model, bounds, switch off), the prompt file loads on Vercel, and migration 0003 storage works.

**State.** Hosted scoring is open to every guest: database switch off, daily $2, total $5, 60 actions per hour per guest and the C23 attempt limit. The attempt from the refused probe (`0ff32755-…`) stays `not_started`.

**Not done / not verified.** The retry path with a real provider; the other Part B texts and the exact-text repeat; a score by a second concurrent guest; whether the 2 held items are correct holds. The token count still runs before the rate limit and the budget. **The deck, both form texts, `feature-status.md` and the video script still say public scoring is paused and that the one live result is local: they are now wrong and must be reworded, rebuilt, recounted and re-approved before submission.** Test guests and attempts from Claude's checks are left to expire; `pnpm guests:cleanup` at the end of judging.

## 2026-11-18 — Submission texts reworded for open hosted scoring; deck rebuilt; S2 unticked until Sim re-approves the PDF (Sim)

Tickets S1, S2, S3, S4; REQ-NONFUNC-022, 027, 041, 042. **No app code changed, no model call, no hosted change, no push.** Sim approved the drafted wording ("Approve, apply", Nov 18). Scoring and results stay **Partial** everywhere.

**Form answers (`form-answers.md`), counted by script, plain ASCII.** Summary 1,987 of 2,000 (1,995 if a line break counts as two): the live-site sentence now ends "saves and locks a typed hand-off, and a Claude model scores it within a small daily budget."; the Partial sentence reads "with two measured live results (one local, one on the live site: 6 of 11 key items covered, 2 held) and the rest verified on test rows." Built 1,491 of 1,500 (1,499): "Two live scoring results exist, from November 18 (two observations: one local, one on the public site). Guest scoring is on with a daily budget." The built answer has 9 characters of room, 1 if a line break counts as two.

**Deck (`deck-content.md` and `build-deck.py`, same wording in both).** Slide 4 scoring box: "On for guests, within a daily budget" (shortened from the approved "On for guests on the public site, within a small daily budget" to fit the box). Slide 6 reply-time row: "9.46 s local; about 10 s on the live site (stored timestamps); no run with a retry was observed", label "One local and one hosted observation". Slide 7: a second bullet, "One hosted observation of live scoring (Nov 18, live site): 6 of 11 key items covered, 3 partly covered, 0 missed, 0 not counted, 2 held; 0 critical items missed." Slide 8: "A hand-off submitted on the public site is stored and sent to Anthropic's Claude API for scoring. Do not enter real patient information." Slide 11: the learner row says the hand-off is saved, locked and scored, and what the page says when the daily budget is used up; the note reads "Public AI scoring is on, within a small daily budget…". Slide 15: "Partial means: two live results (one local and one hosted observation), the rest verified on test rows; the live retry was not run." The retention line on slide 8 is unchanged ("open until verified").

**Feature status and video script.** `feature-status.md`: the typed hand-off row, a hosted block in section 2.1, section 2.2's closing sentence (held items, partly covered items and the order-of-urgency flag have now been seen once from a live run), section 2.3 and two number-label rows. `video-script.md`: only the 2:33 segment, now "two live results, one local and one on the live site, the rest on test rows" (36 words; narration 333). The script still shows the stored local result.

**Rebuild and checks.** `python build-deck.py` with `python-pptx` 1.0.2 in a new scratch environment, template from Sim's Downloads; PowerPoint exported a uniquely named copy. PDF 16 pages, 661,866 bytes (limit 5 MB). Page text compared with the approved PDF (`3d4475f`): only pages 4, 6, 7, 8, 11 and 15 differ. All six viewed as images: nothing overlaps or leaves the page. No "CONFIRM" or "Draft"; "paused" occurs once, in the quoted budget message on slide 11; page 11 links to `https://shiftready-mauve.vercel.app`. Banned-wording `grep` on `submission/`: no hits.

**S2 is unticked.** It was ticked on Sim's approval of the earlier PDF; the rebuilt PDF has not been approved. S3 stays ticked: Sim approved the new form wording and the counts were re-measured.

**Not done / not verified.** The other ten pages were not viewed again as images (their text is unchanged). The slide 11 link was not clicked in a PDF viewer. Provider retention terms are still open, now with visitor text really going to the provider. S4 is not recorded.

## 2026-11-18 — S2 ticked again: Sim approved the rebuilt deck PDF (Sim)

Sim approved `submission/ShiftReady-deck.pdf` as rebuilt after hosted scoring was opened (16 pages, 661,866 bytes; slide 11 has the guest instructions). S2 is ticked again with an Evidence Log row. S4 and S5 stay unticked. Not pushed.

## 2026-11-18 — Push `317673d..c5778eb`; deployment complete; handoff (Sim)

On Sim's approval, `git push origin main` moved `origin/main` from `317673d` to `c5778eb` (three commits: the first-hosted-score records, the reworded submission files with the rebuilt deck, the S2 re-tick). No app code changed since `4fe59b9`. Vercel status for `c5778eb`: `success`, "Deployment has completed" (01:54:45 UTC Nov 19). With no session: `/api/health` 200, `/login` shows the guest buttons, `/learn` answers 307 to `/login`. **Not checked:** the Vercel deployment page, and a score on this deployment (the code and environment are those of the deployment that scored). `HANDOFF.md` rewritten for S4 and S5.

**Answered for Sim, from the code (no change made).** An educator cannot see a learner's hand-off: the only educator pages are the dashboard and the Alert evidence page, both group-level and read from seeded snapshots; a guest's hand-off does not feed them. The educator review queue (B6) and the huddle (E6) are not built; held items stay held.

## 2026-11-18 — B6 educator review queue built locally; not pushed (Sim)

Sim approved building B6 locally after the feature freeze, with five files beyond the ticket boundary (`app/api/educator/reviews/route.ts`, `lib/reviews.ts`, `components/educator/ReviewQueue.tsx`, the dashboard link, tests). Commit `eafef58`. One more file was needed and is reported here: `lib/reviews-shared.ts` (types and constants with no server import), because the client component cannot import `lib/reviews.ts` (it loads the database client).

**Decisions built in (Sim's instructions of Nov 18).**
- **Seeded synthetic items only.** The queue and the write path accept only items of `is_synthetic_seed` attempts whose learner is on the educator's unit. A guest learner's hand-off is never read. "Educators cannot see a learner's hand-off" stays true and notice `typed-3` is unchanged.
- **Isolation per educator (D11, C04).** A decision is one `educator_reviews` row owned by the educator. An educator reads only their own rows. No shared column is written: `feedback_items` (verdict, `reviewed_at`, `needs_review`), `feedback`, `attempts` and `unit_warnings` are not touched.
- **Retry and double-click.** The educator's latest row for an item is the current decision. The same decision again (same verdict, same note) returns that row and inserts nothing; requests are serialized per educator and item with an advisory lock. A different decision adds a row and earlier rows stay.
- **Note.** Required for an override, optional for a confirm, at most 1,000 characters. An override must differ from the original verdict and cannot be `blocked_by_unrecognized_cue` (code alone sets blocked status).
- **Refusals.** A guest's item, another unit's item and an unknown id all answer 404 "Not found." with no row and no evidence in the reply.
- **No effect.** A review releases no held item, changes no results page and feeds no warning. Seeded attempts have no learner results page at all (`lib/results.ts` reads `is_synthetic_seed = false`).

**Cleanup, checked first.** `cleanup_expired_guests` (migration 0002) already deletes `educator_reviews` by `educator_id` and by the guest's own items; its test passed again and a B6 test covers a guest educator's review of a seeded item. No migration 0004. A reseed also deletes every review of a seeded item (seed step 6).

**Measured on `eafef58` (local).** `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,252 passed in 33 files (1,231 before; 13 database and 8 unit tests added); `pnpm build` passed. Browser on the local dev server as a guest educator: redirects without a session and before the notice; 132 items; Confirm clicked twice stored one row; an override without a note was refused in the page; an override with a note, double-clicked, sent two requests and stored one row; both original verdicts unchanged.

**Not done or not verified.** B6 is not ticked (Sim's manual check). Not pushed; the hosted site and database are unchanged. All 132 seeded items are `standard_sample`, so priority-first order is shown by tests with changed tiers, not in the demo data. Page text has no spec wording and is draft copy. The deck, form answers, feature status and video script still list the queue as Planned, which is true of the hosted site. No `audit_log` row is written for a review (that table records model calls). A first browser attempt at the override did not save (the click was sent while the button was off-screen); the repeat after scrolling saved. Two local test review rows are left in place. Subagent spec review not run.

**E6 (huddle): not started.** The specs require approved policy text (F094, F096, F099, F128) and the lean schema has no policy tables, so a spec-faithful generator would refuse every time. It waits on Sim's decision.

## 2026-11-18 — Submission texts reworded for the review queue; deck rebuilt; S2 and S3 unticked until Sim approves (Sim)

On Sim's instruction the submission texts now describe B6. **They are true of the live site only after B6 is deployed; nothing is pushed.**

- `feature-status.md`: "Educator review queue" is **Partial** (was "Educator review queue for held items", Planned). Basis: confirm or override on seeded synthetic items, saved per educator, no effect on results or warnings; database tests and a local browser check; not yet seen hosted; a learner's held items are not in the queue and stay held; all seeded items are in one tier. Test count 1,252.
- `form-answers.md` section 2.2: "Built and running:" is now "Built:"; 1,252 tests; "Guest scoring has a daily budget. The educator review queue covers seeded synthetic items only."; "Planned: voice call, policy Q&A and more patients." 1,485 of 1,500 (1,493 if a line break counts as two; was 1,491 and 1,499). The summary (2.1) is unchanged: it does not mention the queue.
- `deck-content.md` and `build-deck.py`: slide 3 and slide 7 test count; slide 9 human-oversight limit ("The review queue covers seeded synthetic items only; a learner's held items stay held. No clinical review yet"); slide 11 educator row (the dashboard is read-only; "Review queue" confirms or overrides a seeded synthetic item); slide 15 (queue moved to Partial, with what Partial means for it).
- `video-script.md`: unchanged. It does not mention the queue and shows no review footage.

**Rebuild and checks.** `python build-deck.py` with `python-pptx` 1.0.2 from an earlier scratch environment, template from Sim's Downloads; PowerPoint exported a uniquely named copy (the first export timed out and was repeated). PDF 16 pages, 662,308 bytes. Compared with the PDF at `c5778eb`: only pages 3, 7, 9, 11 and 15 differ; all five viewed as images, nothing overlaps or leaves the page; smallest type 7 pt. No banned wording in `submission/`.

**Open.** S2 and S3 are unticked until Sim approves the five pages and section 2.2. The results page still says "Educator review is not part of this build yet" for held items (`components/results/labels.ts`); that is app text and was not changed. The slide 11 link was not clicked in a PDF viewer.

## 2026-11-18 — S2 and S3 ticked again: Sim approved the review-queue wording and the rebuilt deck (Sim)

Sim approved the reworded texts and the five changed deck pages (3, 7, 9, 11, 15) of `submission/ShiftReady-deck.pdf` (662,308 bytes) as committed at `a3010fd`. S2 and S3 are ticked. **B6 is still not pushed:** the approved texts are true of the live site only after it is deployed and checked there. The results-page sentence about educator review was not changed.


## 2026-11-18 — Four pieces ported from the Nov 13 frontend preview copy; local only (Sim)

Sim asked for a comparison of the zipped copy `ShiftReady copy-frontend-preview-20261113-221828` with the current frontend, then chose four pieces to port. No ticket; UI only; after the Nov 17 feature freeze, on Sim's instruction. The copy is the repo at `a1adb90` (Nov 13) plus a restyle; it has none of A3, A5, B5 or B6.

**Taken.**
- `app/icon.svg`: the copy's cross, in the current accent colour.
- `app/not-found.tsx` and `app/error.tsx`: the repo had neither. The 404 page has one "Back to sign-in" link; the copy's link to the educator dashboard and its educator wording were dropped, because learners see this page too. The error page shows no error detail and keeps "This does not mean there are no warnings."
- `components/educator/IncidentChart.tsx` with `tests/unit/incident-chart.test.ts` (4 tests): the stored weekly incident counts as bars, with a table of dates and counts. No bars and no table when the feed is missing or the baseline is incomplete.
- `components/educator/AlertDrilldown.tsx`: the chart is placed in the Signal B card above the existing figures. Nothing else on the drill-down changed; all text from `lib/warning/display.ts` is as before.
- `app/(auth)/login/page.tsx`: two columns (intro and the guest card), one column under 800 px. The "SR" badge is gone. The heading of the card is now an `h2`; the page `h1` is the intro headline.
- `app/globals.css`: styles appended for the above, written with the current colour tokens.

**Changed on the way in.** The chart's two headline numbers (this week, historical average) were left out, because the list under the chart shows both. Baseline bars are grey and the current week is the accent colour, not amber, so the bar does not read as a warning level. Chart text is 12 px or larger (the copy used 10 and 11 px). "Hand-off" is spelled with a hyphen to match the app.

**Not taken.** The sidebar and top bar (`AppChrome.tsx`), the palette and type override, the drill-down redesign other than the chart, the dashboard heading changes, and the `next.config.ts` edit. Also not taken, for cause: the copy's `/learn` placeholder shows the title "Bed 12: Falling Pressure and Low Potassium" (KNOWN_ISSUES Q1, C20); the copy's `lib/warning/load.ts` reads scoring-key labels into the educator drill-down, which any guest can open (K12 stays open and needs Sim's decision on that exposure); the copy replaced the recommendation and banner sentences from `lib/warning/display.ts` with new wording and edited two test expectations to match.

**Checks.** `pnpm tsc --noEmit` exit 0. `pnpm vitest run --project unit`: 940 passed, 23 files (936 before). `pnpm build` passed, with `/icon.svg` and `/_not-found` in the route list. Browser, local dev server: `/login` at desktop width and at 375 px; an unknown address shows the 404 page with HTTP 404. The drill-down was viewed as a static render of the component with the fixture data of `tests/unit/educator-dashboard.test.ts`.

**Not verified.** The drill-down in the running app with seeded data (no guest educator session was opened). The error page (no failure was forced). The database tests were not run; no file they cover changed.

**Open.** Not pushed. The intro headline was "Better hand-offs. More confident care.", the copy's wording, which reads as an outcome claim; on Sim's decision (Nov 18) it is now "Hand-off practice. Unit early warning.", which names the two parts of the prototype and claims no result. The submission texts and deck say 1,252 tests; the full count would now be 1,256 if the database tests still pass (not run here). Deck or video footage of the sign-in page or the drill-down shows the earlier look.

## 2026-11-18 — Logo on the sign-in page and a side navigation on the learner and educator pages; local only (Sim)

Sim asked for the cross logo on the sign-in page next to the "ShiftReady" label, and for a sidebar on the other pages. No ticket; UI only; after the feature freeze, on Sim's instruction. Built new on the current colour tokens; the copy's `AppChrome.tsx` was not taken.

**Built.**
- `components/shared/Logo.tsx`: the cross of `app/icon.svg` as a decorative mark. On `/login` it sits next to the "ShiftReady" label above the headline.
- `components/shared/AppSidebar.tsx` and `AppFrame.tsx`, used by the new `app/(learner)/layout.tsx` and `app/(educator)/layout.tsx`: logo and name, the workspace name, the links, "Synthetic data. Training prototype." and "Back to sign-in". Under 1000 px wide it becomes a bar across the top. A "Skip to content" link comes first.
- `tests/unit/app-sidebar.test.ts` (4 tests).
- `IncidentChart.tsx`: the last bar's label is "Now" (was "Current", which overflowed its column at 1024 px).

**Decisions.**
- **Links are fixed per route group, not read from the session.** The copy's sidebar showed the educator and learner links to everyone. Here the learner layout lists "Learner practice" and "Limits and assumptions"; the educator layout lists "Educator dashboard", "Review queue" and "Limits and assumptions". The sidebar and layouts read no session, cookie or database; every page still calls `requirePageSession` itself. A test checks both points.
- **No sidebar on `/login`, `/notice`, `/limitations`, the 404 page or the error page.** They are outside the two route groups and are shown to visitors with either role or none. Opening "Limits and assumptions" from the sidebar therefore leaves the sidebar; the page's own links lead back.
- **No top bar and no palette change.** The existing "Back to sign-in" and "Limits and assumptions" links at the foot of each page are unchanged.

**Checks.** `pnpm tsc --noEmit` exit 0. `pnpm vitest run --project unit`: 944 passed, 24 files (940 before). `pnpm build` passed. Browser, local dev server at 1024 px, with the guest sessions already in the browser pane: `/login` with the logo; `/educator`, `/educator/review`, the drill-down, `/learn` and the Bed 12 chart page each with the sidebar and the right link marked; the drill-down shows nine bars from the seeded snapshot (this closes "drill-down in the running app" from the entry above); no console errors. The narrow layout was viewed as a static render at 500 px.

**Not verified.** The narrow layout in the running app. The hand-off panel and the results page with the sidebar (only the top of the chart page was viewed). The error page. The database tests were not run; no file they cover changed.

**Open.** Not pushed. The sidebar changes every learner and educator screen, so the deck screenshots and the S4 video must be made after this, or this must stay off the live site until they are. The test count in the submission texts (1,252) would now be 1,260 if the database tests still pass.

## 2026-11-18 — Hand-off card padding fixed; hand-off and results pages checked with the sidebar (Sim)

Sim reported text touching the card border on the hand-off part. The "Hand-off" card on the scenario page (`app/(learner)/learn/scenarios/[id]/page.tsx`) had no padding, since A5 (`cf72ff2`); it was not caused by the sidebar. It now carries `detail-section`, the same padding as the other cards (24 px, 16 px on a phone). One class name changed; no text or behaviour changed.

**Checks.** `pnpm tsc --noEmit` exit 0; `pnpm vitest run --project unit` 944 passed; `pnpm build` passed. Browser, local dev server at 553 px with the existing guest sessions: the hand-off card measures 24 px padding; the results page and the scenario page show the navigation as a top bar and do not scroll sideways. A script looked on `/learn`, the scenario page, the results page, `/educator`, `/educator/review`, the drill-down, `/limitations` and `/login` for any bordered box whose text starts at its border, and found none.

**Not verified.** The hand-off editor after "Start hand-off" (not clicked, so no attempt was created); it sits inside the same padded card. Database tests not run.

## 2026-11-18 — Layout pieces from the redesigned-flows zip, and a filter on the review queue; local only (Sim)

Sim sent a second zip, `ShiftReady-redesigned-flows.zip` (the repo at `f326b39` plus the first copy's restyle and new layout work), chose five layout pieces from it, and asked for a way to filter the review queue by result. No ticket; UI only; after the feature freeze, on Sim's instruction. Each piece was rebuilt on the current tokens and the current sidebar; no file was copied from the zip.

**Taken.**
- **Chart and hand-off side by side** (`app/(learner)/learn/scenarios/[id]/page.tsx`): at 1200 px and wider the hand-off card sits beside the chart and stays in view while the chart scrolls. Narrower, the order is as before and a "Go to hand-off" link appears above the chart. The chart comes first in the page order in both. No chart line is marked or highlighted.
- **Review queue header** (`components/educator/ReviewQueue.tsx`): the reviewed count as a number and a progress bar beside the intro; the "You have reviewed N of M items." line is kept. Items are in two columns where there is room.
- **Practice guide** (`app/(learner)/learn/page.tsx`): three steps beside the scenario list. The third step reads "When a result is ready, open it from your submitted hand-offs on this page." (the zip said "When scoring is available").
- **Results count tiles**: the number is above its label and larger. Colours and counts unchanged; still counts, never a single score.
- **Scenario card**: an icon strip, and "Open chart" is the filled button.

**New: filter by original result.** Buttons above the queue: All, Missed, Partly covered, Covered, Not counted, each with its count; a result with no items is disabled. One is active at a time. "Showing N of M items." is announced. A filtered-out item is hidden, not removed, so a decision saved on it is still shown when it returns. The filter is in the browser only: it reads the items the page already holds, sends nothing, and changes no stored row. The reviewed count is always for the whole queue.

**Not taken from the zip.** Its sidebar and top bar (both roles' links for everyone), its palette (Alert and Missed in amber), and its drill-down redesign with new wording (two existing tests fail against it unless their expectations are edited). Correction to the entry two above: the review queue already shows key item labels to guest educators, so cue names on the drill-down would not be a new exposure; K12 stays open as Sim's decision, and it needs a change in `lib/warning/load.ts`.

**Checks.** `pnpm tsc --noEmit` exit 0. `pnpm vitest run --project unit`: 947 passed, 24 files (944 before; 3 new filter tests in `review-queue.test.ts`). `pnpm build` passed. Browser, local dev server at 1360 px with the existing guest sessions: the hand-off card is sticky at 16 px from the top with the chart scrolled; the practice guide, scenario card and results tiles render; the review queue shows 2 / 132 and the five filter buttons (132, 9, 1, 104, 18); choosing Missed leaves 9 of 132 items visible, all "Missed", under "Standard sample (9)"; no console errors. The zip itself was viewed by overlaying its files on `f326b39` in the working tree and was then discarded; `main` was confirmed clean afterwards.

**Not verified.** These screens narrower than 1200 px in the running app. The hand-off editor in the side column ("Start hand-off" not clicked). Saving a decision while a filter is on. Database tests not run.

**Open.** Not pushed. The chart page, learner page, results tiles and review queue now differ from the deck screenshots and the planned video. Test count in the submission texts (1,252) would now be 1,263 if the database tests still pass.

## 2026-11-18 — Side-by-side layout now follows the page area's width, not the window's (Sim)

Sim saw the hand-off under the chart, not beside it. The app's preview pane was 610 px wide, and the side-by-side rule needed a 1200 px window. The rule (chart and hand-off, and the practice guide) is now a container query on the page area: side by side when the area right of the sidebar is at least 56rem (896 px) wide, whatever the window is. The sticky hand-off card is still off when the window is under 700 px tall. `app/globals.css` only.

**Measured in the running app** (window width, page area, result): 1360, 1120, side by side; 1150, 910, side by side; 1100, 860, stacked; 950 (top-bar navigation), 950, side by side; 610, 610, stacked with the "Go to hand-off" link. No sideways scroll at any of the five. So a window between 1000 and about 1136 px stacks, because the sidebar takes 240 px there.

**Checks.** `pnpm tsc --noEmit` exit 0; `pnpm vitest run --project unit` 947 passed; `pnpm build` passed. Not pushed.

## 2026-11-18 — E6 educator huddle built locally: generate, edit, confirm, approve, revise; not pushed, no real model call (Sim)

Ticket E6 (REQ-FUNC-093 to 099, 128, 132), on the plan Sim approved on Nov 18 (revision 2, after two review rounds). Commits `5d1d588`..`4cd56a3`, local only. **E6 is not ticked:** no real Claude call has been made, and the editor's clicks were not exercised in a browser. Submission texts are unchanged and still say the huddle is Planned, which is true of the hosted site.

**Sim's decisions.**
- **Policy text comes from files.** The six mock policy version records of `06a` §5 are copied verbatim into `content/policies/`. No policy tables.
- **Explicit cue-to-policy mapping** (`content/policies/cue-policy-map.json`), reviewed by Sim cue beside excerpt. Approved: H2 and H7 to POL-COM-003 v3.1 §3; H4 to POL-LAB-009 v1.4 §3 and POL-COM-003 v3.1 §2; H10 to POL-COM-003 v3.1 §4. Struck: H2, H6 and H10 to POL-ESC-007 v2.1 §2 (thresholds and a time limit). H5 stays unmapped. Source of each claim: the chart supplies patient facts (potassium 3.1, the pending repeat BMP); an excerpt supports only what it states.
- **Guests (D11):** a guest educator's huddle is private to that guest. Wording "Approve private huddle" and "Approved · private to you."; "Approve & publish to unit" is for a non-guest educator.
- **Question shape:** a stem, four distinct non-empty options and one integer answer index (the SDD does not define it).
- **Bounds, provisional and local:** 6,000 input tokens on the complete request, 1,500 output tokens, one attempt, `claude-sonnet-5-5`.
- **Migration 0004**, local only.

**How it works.**
- **Filter before any provider request:** unit, `status: approved`, effective date on or before the warning's date, not superseded, and a reviewed link for a fired cue. Only the linked sections are sent. No supported fired cue: `refused: no_approved_policy`, with no token count and no call.
- **Claim, not a held lock.** A committed row marks the run; it carries `created_by` and `audience` from its first moment. Simultaneous requests under a fresh lease make one generation call. A claim older than 120 s may be taken over; the claim id stops the abandoned run from writing, **but its provider call may already have been made and billed.**
- **Order:** authorize, current Alert, existing huddle, policy filter, both kill switches, claim, token-count preflight (audited), reserve and one call through `runModelAction`, output checks, store under the warning's lock with the `evidenceHash` (C08).
- **Output checks in code:** non-empty script of at most 110 words; at least one citation; every citation is an excerpt that was sent; the script names each cited policy's title, version and effective date; two questions in order with valid options.
- **Stored with the draft:** each excerpt's text, section, version and SHA-256. Every view renders citations from that record.
- **Edit and approve** are owner-only and conditional on the revision the educator saw. Approval rechecks ownership, unit, revision, the warning's evidence hash and level, every cited excerpt against the files, and the content rules, then stores `content_hash` and the educator's confirmation against it.
- **Policy change:** a huddle whose excerpt is no longer what the files give shows "Policy updated: needs re-review" and is withheld from `/learn`. "Revise huddle" (owner only, no model call) returns it to draft with the current excerpts and clears the approval and confirmation. With no eligible excerpt left it cannot be approved.
- **Reads enforce the audience** on the evidence page, the dashboard and `/learn`. A learner's page data has no draft, cue label, excerpt record or answer index.

**What approval verifies, and what it does not.** A matching excerpt proves the citation exists and is approved for that cue. It does not establish that the script or the quiz answers follow from it, especially after an edit. That rests on the educator, who must tick "I have read the supporting excerpts and confirm they support this script and both questions." The confirmation is recorded with the content hash.

**Deviations from the specs (explicit).**
- F094, F096, F099 and SDD §10 steps 1 and 2: policy files and a reviewed mapping replace policy tables, embeddings and the 0.72 gate.
- F128 and SDD §10 step 7: **no model support check at approval**; code checks and the educator's confirmation only. **`policy_version_ids` stays empty**; cited versions are in `summary_json`. `reviewed_needed` is computed on read, not written.
- SDD §5 `HuddleRes`: the reply also carries the whole educator view and `created`; a third status `generating` exists.
- A fourth route, `POST /api/educator/huddles/:id/revise`, is not in the SDD. Revise is also allowed on a draft whose policy changed (the plan named approved huddles only), because that draft had no other way forward.
- K11 closed locally: the banner button is the `06a` §7.3 text "Review evidence and draft huddle" again.

**Found and fixed while building.**
- Migration 0004's first version treated a digest with no `audience` as unknown (SQL NULL), so a protected guest was selected and the foreign key stopped the cleanup. The existing guest-access test caught it; the condition now uses `coalesce`.
- The first commits of steps 2 and 3 were made on a failing build (a directory URL the bundler cannot resolve; my command chain hid the exit code). They were redone before anything else was built on them; policy files are now read through literal paths. Every commit in the range builds.

**Measured on `4cd56a3` (local).** `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,331 passed in 38 files (1,263 expected before: 68 added, of which 22 database, 32 huddle unit, 14 editor and list); `pnpm build` exit 0, no warnings; `pnpm db:migrate` applied 0004 to the local database. Browser, the built app on port 3100 as an existing guest educator and guest learner: dashboard button reads "Review evidence and draft huddle"; the evidence page shows the Huddle section with the guest note, the content label and "Draft huddle"; `/learn` shows no huddle; no console errors; no sideways scroll.

**Not done or not verified.**
- **No real Claude call.** The prompt has never met the model; the token bound and the output checks are untested against real output.
- **"Draft huddle" was not clicked in a browser**, so the draft, edit, save, confirm, approve and revise screens were not seen live. `.env.local` does not set the fake provider, so a click could have made a paid call; the fake provider is refused under `next start`; and a second dev server was not started beside the other session's. Those states are covered by rendered-HTML tests and the route tests.
- The seeded Alert fires H4 and H5 (drill-down cues 5 and 6). Only H4 is supported, so the demo huddle is about H4.
- The non-guest path (publish to unit, learner sees it) is shown by tests only: the build has no non-guest sign-in.
- The hosted database does not have migration 0004. Nothing is pushed.
- The approved video script says to click "Review evidence"; with these commits the button reads "Review evidence and draft huddle".
- Editor copy has no spec wording and is draft text for Sim. Subagent spec review not run.
- `.claude/launch.json` (untracked) gained a second entry, `shiftready-start-3100`, for the built app.

## 2026-11-18 — E6: one real huddle generation on the local database, a page bug found and fixed, browser click-through (Sim)

Sim approved one real call. **E6 is still unticked; ticking is Sim's decision.** Local only, nothing pushed.

**The call.** Made once, by a script that called `generateHuddle` directly for a local guest educator on the seeded 4-West Alert. One attempt, no retry. The local database and environment were both closed (both kill switches on, budgets 0). For this run only: the database switch was opened with budgets that fit exactly one reservation (27,000 micro-USD), the environment switch was overridden in that process, and the stored limits were restored afterwards and read back (kill switch on, budgets 0). `.env.local` was not changed.

**Measured.** Token-count preflight 1,971 input tokens (limit 6,000). Generation: 1,971 input, 551 output tokens, 5.7 s, `claude-sonnet-5-5`, audited `ok`. Cost 9,452 micro-USD (**$0.009452**) against the 27,000 reserved. Result: a draft of **104 words** that passed every code check on the first response. Citations: H4 to POL-LAB-009 v1.4 §3 and POL-COM-003 v3.1 §2, both among the approved links; nothing about H5 or POL-ESC-007. The script states the chart fact (potassium 3.1, repeat BMP pending) as the chart line and the policy text as what the policies ask; it adds no threshold or time limit. One sample is not a rate: nothing here says how often a response passes.

**Bug found by this check, fixed.** With a huddle stored, the evidence page answered 500 under `next start`: inside a page render the bundled `new URL(..., import.meta.url)` is not a Node URL and `readFileSync` refused it. Tests and the script do not go through the bundler, so they passed. Policy files and the mapping are now located from `process.cwd()` and a fixed folder. **A hosted deployment would need those files traced into the server bundle; not checked.** The prompt file still uses the URL form, as scoring's does, and is read only in the route.

**Browser, built app on port 3100, as that guest educator (1360 px).** Draft shown with the two excerpts beside the script; 114 words blocks Save and shows the message; an edit to 106 words saved (PATCH 200); a request with an old revision answered 409; approval without the confirmation answered 400; ticking the confirmation enabled "Approve private huddle"; approval showed "Approved · private to you." read-only with both correct options marked; "Revise huddle" returned it to a draft with the confirmation cleared; re-approved. The dashboard lists it as "Approved · private to you." with a link; `/learn` as a guest learner shows no huddle. No sideways scroll. The only console errors were my three deliberate refused requests.

**Still not verified.** The "Draft huddle" button itself was not clicked: the real call went through the function, not the route (the route is tested only for the existing-huddle reply and input validation). The "Policy updated" path and the non-guest path are covered by tests only. One approved private huddle and its audit and usage rows are left in the local database.

**Ticked.** Sim ticked E6 on Nov 18, 2026, on the evidence above (`77cc3ac`). The tick is for the local build: E6 is not pushed, the hosted database lacks migration 0004, and the submission texts still say the huddle is Planned, which stays true of the hosted site.

## 2026-11-18 — Prepared for E6 and B6 going live: notice typed-4, limitations, file tracing, submission texts; nothing pushed (Sim)

Sim decided that E6 (huddle) and B6 (review queue) go live. This entry makes the repository true of that build. **Nothing is pushed and the hosted site and database are unchanged.** The new wording below was drafted here and is **not yet approved by Sim**; S2 and S3 are unticked until it is and the deck is rebuilt.

**App.**
- **Notice `typed-4`** (`lib/auth.ts`; was `typed-3`), eleven lines. New line: "If you draft a huddle as a guest educator, Anthropic's Claude writes it from synthetic chart text and mock policy text. The draft and your edits are stored in this prototype's database and are private to your guest profile." The deletion list now names "your review decisions" and "your huddles" (cleanup has deleted reviews since 0002 and deletes private huddles with migration 0004). The retained-records line now reads "AI scoring and huddle drafting". **Every existing guest must accept the notice again after the deploy.**
- **Limitations page:** a new section "AI huddle drafts" with four limits (model text can be wrong; code checks length and that citations are approved mock excerpts, not that the text follows from them; an educator must approve; a guest's huddle is private).
- **`next.config.ts`:** `outputFileTracingIncludes` names `content/policies` for the three pages and four routes that read a huddle, so the deployed server bundles carry the policy files and the mapping. **Not verifiable locally; check on the hosted site after the deploy** (open the evidence page with a huddle stored).

**Submission texts (same wording in `deck-content.md` and `build-deck.py`).**
- Huddle sentence, replacing Sim's "Educators can review the evidence behind an Alert. Huddle drafting and approval are planned.": **"An educator can draft a huddle from an Alert with a Claude model, then edit and approve it."** Tag **Partial**. Deck slide 4 box is "Huddle (Partial)" in the Partial colour; slide 9 human-oversight row; slide 15 table moves the huddle to the Partial column as "Huddle draft and approval (private for guests)" and adds "For the huddle: one measured local generation; a guest's huddle is private."; slide 11 educator row names the button "Review evidence and draft huddle" and the private draft.
- `feature-status.md`: huddle row is Partial with its basis and what is missing; the dashboard row gives the new button label; test count 1,332.
- `form-answers.md`: section 2.1 ends "An educator can also draft a huddle with a Claude model, then edit and approve it (Partial)." (1,987 characters, unchanged; 1,995 if a line break counts as two). Section 2.2 moves the huddle into the Partial paragraph, "(private for guests)", and gives 1,332 tests (1,491 characters; 1,499 if a line break counts as two; limit 1,500).
- `video-script.md`: the last narration line lists the huddle as Partial (37 words, total 334); a note says the Alert button label differs on the new build. No huddle footage is added.
- Test count 1,332 in the deck text and builder (slides 3 and 7).

**Not done.**
- **The deck PPTX and PDF are not rebuilt:** `ShiftReady-deck.pdf` still carries the old wording and 1,252. It must be rebuilt and viewed after Sim approves the wording (the new slide 4 box and slide 15 cell hold more text and may not fit).
- S2 and S3 unticked. S1's file changed too; its tick is left with this note.
- The S4 recording, the push, the hosted migration 0004, and the portal submission.

**To go live, each on Sim's approval, in this order.**
1. Apply migration 0004 to the hosted database (replaces one function; no table change). Safe before the push: the old build never writes a private huddle.
2. Push `main` (21 commits: B6, the six UI commits, E6, this one). The push redeploys production.
3. On the hosted site with fresh guests: accept notice `typed-4`; educator dashboard shows "Review evidence and draft huddle"; the review queue loads and saves one decision; "Draft huddle" makes one paid generation and the evidence page reloads with the huddle (this is the check that the policy files are in the bundle); edit, confirm, approve; `/learn` shows no huddle; `/limitations` shows the new section.
4. Then the deck rebuild if not done, S4 on that build, and S5.

**Costs and risks on the hosted site.**
- **Huddle drafts spend the same hosted budget as hand-off scoring** (daily $2, total $5). Each guest educator can make one generation per Alert: 27,000 micro-USD reserved, about 9,500 actual on the one measured run. About 74 reservations fill a $2 day with no scoring at all. When the budget is used up the editor says "Huddle drafting is paused for this demo. Try again later." and scoring pauses too.
- A hosted reseed that changes warning evidence stops while any huddle points at the snapshot (K07).
- "Draft huddle" has never been clicked through the route with the real provider; step 3 is its first run.

**Checks (local).** `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,332 passed in 38 files (one notice test added; notice tests updated to `typed-4`); `pnpm build` exit 0. Browser, built app on port 3100: the notice gate reappears with the eleven lines above; `/limitations` shows "AI huddle drafts"; no sideways scroll. The portal field lengths were counted by script.

## 2026-11-18 — Huddle wording approved by Sim; deck rebuilt; S3 ticked, S2 waits for Sim's look at six pages (Sim)

Sim approved the wording of the entry above (huddle sentence, notice `typed-4`, limitations section, form answers, feature status, video line) and asked for the deck rebuild.

**Rebuild.** `python build-deck.py` with `python-pptx` 1.0.2 from an earlier scratch environment, template `[PUB] Future Health Digital Innovation Challenge _ Submission Template.pptx` from Sim's Downloads; PowerPoint exported a uniquely named copy. `submission/ShiftReady-deck.pdf`: 16 pages, 662,633 bytes (limit 5 MB).

**Checks.** Page text compared with the PDF at `96c1a79`: only pages 3, 4, 7, 9, 11 and 15 differ, each only in the intended lines. Pages 4, 9, 11 and 15 viewed as images: slide 4's "Huddle (Partial)" box is in the Partial colour and its three lines fit; slide 9's human-oversight row fits on two lines; slide 11's educator row fits in four lines; slide 15's Partial column holds four rows and the note fits on two lines. No "1,252" and no "Huddle drafting and approval are planned" is left in the PDF. Pages 3 and 7 changed one number each and were not viewed.

**Open.** S3 is ticked on Sim's approval of the wording. **S2 stays unticked until Sim has viewed the six changed pages.** Slide 9 still says cues appear as numbers on the educator pages; that remains true of the evidence page, but a huddle's script names the missed cue to its educator. Nothing is pushed; the texts are true of the live site only after the deploy and the hosted check.

**S2 ticked.** Sim approved the six changed pages on Nov 18, 2026 (`20f3480`). The deck is true of the live site only after the deploy and the hosted check.

## 2026-11-18 — Hosted migration 0004 applied; `main` pushed for E6 and B6 (Sim)

On Sim's approval ("migrate and push").

**Hosted database, one write (2026-11-19 04:24:43 UTC).** Target `aws-1-us-west-1.pooler.supabase.com:5432/postgres`, project ref `ojrblswdyizaucdnikln`, checked by the script before it connected; it ran with `--env-file=.env.hosted` and Claude did not read that file. A read-only run came first: `0001` to `0003` applied, exactly `0004_guest_huddle_cleanup.sql` pending, 0 digest rows, 8 guest profiles, kill switch off, budgets daily 2,000,000 and total 5,000,000 micro-USD, one price row (`claude-sonnet-5-5`). Then `migrate()`: `Applied: 0004_guest_huddle_cleanup.sql`. Read back: four migrations listed, `cleanup_expired_guests` now holds the private-huddle rule, digest rows, guests, limits and prices unchanged. No table or row was changed; the migration replaces one function.

**Push.** `main` pushed after the migration (the range and the deployment check are in the Evidence Log row and the next entry).

## 2026-11-18 — `main` pushed (`c5778eb..7b5f5af`); new build seen on the live site; hosted check with guests still owed (Sim)

**Before the push.** One full run failed 3 tests in `tests/db/reviews.test.ts` (404 where 200 was expected). Cause: the test helper `seededItem` picked the first seeded item of a verdict from any unit, and the extra seeded 3 North item has a random id that sorted first on that run. A test fault, not a product fault; it had passed on every earlier run today. The helper now filters to 4-West (`7b5f5af`). After the fix: `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,332 passed, twice in a row; `pnpm build` exit 0.

**Push.** `git push origin main`: `c5778eb..7b5f5af` (25 commits: B6, the six UI commits, E6, the going-live texts, the deck, the records and the test fix). Hosted migration 0004 had been applied first.

**Live site, public pages only, about 1 minute after the push** (`https://shiftready-mauve.vercel.app`, browser pane; Vercel itself was not read, so the deployed commit is inferred from the pages).
- `/limitations` did not have the section at first load and had "AI huddle drafts" 30 seconds later: the new build went live in that window.
- `/educator`, with a guest session the pane already held, redirected to `/notice?as=educator` showing eleven lines including the huddle line: notice `typed-4` gates existing guests as intended. **The notice was not accepted.**
- `/api/health`: `{"status":"ok"}`.

**Not done: the hosted check with guests.** Nothing was accepted, created or clicked as a guest. Still unverified on the hosted site: the dashboard button label, the review queue, the first "Draft huddle" through the route (one paid call from the hosted budget; also the proof that `content/policies` is in the deployed bundle), edit and approve, and `/learn` showing no huddle. **Until that check passes, the submission texts describe a hosted build that has been deployed but not exercised.** S4 and S5 are open.

## 2026-11-18 — Hosted check of E6 and B6 passed with guest sessions; the three unverified paths exercised (Sim)

On Sim's approval ("run the check"), then Sim's request to verify the three items still listed as unverified.

**Hosted site (`https://shiftready-mauve.vercel.app`, build pushed as `7b5f5af`), browser pane, with the guest educator and guest learner sessions the pane already held (no new guest was created).**
- Notice `typed-4` accepted as the educator; dashboard button reads "Review evidence and draft huddle"; the sidebar and the "Review queue" link are present.
- **Review queue (B6):** 132 items, filter counts 132 / 9 / 1 / 104 / 18; "Confirm" on the first item saved (POST 200), "Your decision: confirmed", "1 / 132".
- **"Draft huddle" clicked once, through the route** (`POST /api/educator/huddle-generate` 200): a draft of 105 words with no problems listed, citing Critical Lab Reporting §3 and SBAR Hand-Off Standard §2. Hosted audit: preflight 1,971 input tokens; generation 1,971 input and 557 output tokens, 4.8 s, `ok`. Cost 9,512 micro-USD (**$0.009512**) of 27,000 reserved. Hosted spend is now 31,006 micro-USD in total (daily limit 2,000,000; total limit 5,000,000).
- **The evidence page reloaded with the stored huddle and its two excerpts**, so `content/policies` is in the deployed bundle (the failure seen locally under `next start` does not occur on Vercel).
- Edited to 107 words and saved (PATCH 200); confirmation ticked; "Approve private huddle" (POST 200); "Approved · private to you."; the dashboard lists it.
- Notice accepted as the learner; `/learn` shows no huddle.
- No console errors. Hosted rows afterwards: one huddle (`approved_published`, `private`, revision 2, content hash stored) and one review decision.

**The three items listed as not verified, now exercised.**
1. **"Draft huddle" through the route with the real provider:** done on the hosted site, above.
2. **Non-guest publish to the unit (local, built app on `127.0.0.1:3100`):** a non-guest test educator and a guest test learner were created on the local database with signed test sessions, and the draft came from the deterministic fake provider (no model call; the local limits were opened for one reservation and restored to closed). The educator saw "Approve & publish to unit" and no guest note; before approval the learner page showed nothing; after confirm and approve the page said "Approved · published to the unit." and the learner's `/learn` showed "Unit huddle" with the script, both questions and the citation line, with no "(correct)", no excerpt text, no input, and no `answerIndex` anywhere in the page HTML.
3. **"Policy updated" (same local sessions):** one sentence of `POL-LAB-009.v1.4.md` §3 was changed on disk for the test. The dashboard and evidence page showed "Policy updated: needs re-review" and `/learn` stopped showing the huddle. "Revise huddle" returned it to a draft showing the changed excerpt, with the confirmation cleared, still off `/learn`. After confirm and approve it was back on `/learn`. The policy file was then restored with `git checkout` (working tree clean; the 32 huddle unit tests pass), and the two test profiles and their huddle were deleted. The local guest's huddle from the real call is still there.

**Noticed, not changed.** A stale approved huddle shows "Approved · published to the unit." next to "Policy updated: needs re-review"; nothing on the educator's page says learners no longer see it.

**Still true.** The non-guest and policy-change paths cannot be reached on the hosted site (no non-guest sign-in; policies change only with a deploy). One hosted generation and one local generation are two samples, not a rate. The hosted check used existing sessions, so guest sign-up was not re-tested on this build. This entry and the previous one are local commits, not pushed. S4 and S5 are open.

## 2026-11-18 — A third real generation was rejected as over 110 words; learner view with real content not shown; push held (Sim)

Sim asked for a test that a learner actually sees a real huddle (the earlier local learner check used the fake provider, so the page showed "Fake option A"), then a push.

**What happened.** One real generation was made on the local database as a temporary non-guest test educator (same procedure as before: local limits opened for one reservation, restored to closed and read back). **The response was rejected by the code check `content_too_long`: the script was over 110 words.** 1,971 input and 563 output tokens, 4.6 s, 9,572 micro-USD ($0.009572). No draft was stored, the claim row was cleared, and the audit row records the failed attempt. One attempt, no retry, as built.

**What this means.**
- **Real generations so far: 2 kept, 1 rejected** (local 104 words, hosted 105 words, local over 110). Three samples, not a rate, but the two kept drafts sit within six words of the limit: the prompt tells the model "at most 110 words" and it writes right up to it.
- On the hosted site a guest educator whose draft is rejected sees "Something went wrong. Try again later." and can click again; each rejected response still costs about $0.0096 of the shared budget.
- **Not verified:** a learner page showing a real model-written huddle. The non-guest publish path is verified with fake content only.

**Not done.** No second call was made: it was not approved, and the failure is a finding to decide on first. The two test profiles were removed. **Nothing was pushed**; the two earlier records commits and this one are local.

**Options for Sim.** (a) Give the prompt a margin (ask for at most 95 words; the code limit stays 110) as a new prompt version, then one paid call to check it and to show the learner view. (b) Retry the current prompt once, accepting that some drafts will be rejected. (c) Leave it and say so in the limits.

## 2026-11-18 — Huddle prompt v2 (95-word target); a learner page shown with a real huddle; pushed (Sim)

Sim chose "add a prompt margin" after the rejected draft above, and had asked for the learner test and then a push.

**Change (`76bd8f3`).** `prompts/huddle-generator.v2.md`: the same prompt, asking for "at most 95 words", telling the model to count and that a longer script is discarded. `lib/huddle.ts` loads v2 (`HUDDLE_PROMPT_TARGET_WORDS` 95, pipeline `e6.2`). **The code limit is unchanged at 110** (`HUDDLE_MAX_WORDS`, locked). v1 stays in the repository. The SDD names `huddle-generator.v1`; v2 is a deviation in the prompt version only. `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,332 passed; `pnpm build` exit 0.

**One real generation with v2 (local database, temporary non-guest test educator; limits opened for one reservation and restored to closed).** Accepted on the first response: **64 words**, no problems listed, citing Critical Lab Reporting §3 and SBAR Hand-Off Standard §2. 2,013 input and 434 output tokens, 3.6 s, 8,366 micro-USD ($0.008366). One sample: it shows v2 can land well under the limit, not how often.

**Learner view with real content (built app on `127.0.0.1:3100`, local test sessions).** The educator saw the 64-word draft with "Approve & publish to unit", confirmed and approved: "Approved · published to the unit." The guest test learner's `/learn` then showed "Unit huddle" with that script, both model-written questions with their four options each, and the citation line. Not on the page: any "(correct)" mark, any excerpt text, any control, and `answerIndex` anywhere in the HTML. No console errors, no sideways scroll. The test profiles and their huddle were then deleted.

**Real generations to date:** v1: 104 words kept (local), 105 kept (hosted), one over 110 rejected (local). v2: 64 words kept (local). Local model spend for the four huddle calls is about $0.037; hosted $0.0095.

**Push.** `main` pushed with prompt v2 and the records commits (range and the live check in the Evidence Log). The hosted huddle drafted earlier was written with v1 and is unaffected. Still local-only by nature: the non-guest publish path and the policy-change path.

## 2026-11-18 — L1.2 follow-up: demo accounts built on a local branch; guest access unchanged; nothing pushed (Sim)

**Decision (Sim, Nov 18).** Add demo accounts beside guest access: a username (a made-up email works) and a password, a role chosen at creation, a settings page, sign-out. Ticket "L1.2 follow-up — Demo accounts", traced to **REQ-FUNC-001 as a documented partial implementation**. This changes part of the L1.2 lean decision ("No email or password"). **Still not built and still planned:** Google sign-in, verified email, password recovery, new accounts as learners only, educator accounts set up by an administrator. The logged decision "no RLS or Supabase Auth" stands: neither is used.

**Design.** A demo account is a private guest profile with a password: it has a `guest_profiles` row, so `isGuest` stays true and everything private for a guest stays private for it (a non-guest educator's huddle has the audience `unit`, `lib/huddle.ts`; a self-registered educator must never get that). `Session.kind` (`guest`, `demo_account`, `member`) comes from the database, never from the kind of token. Account sessions are random `s2_` tokens stored as a SHA-256 in `user_sessions`; a signed cookie is refused for any profile that has a password. Existing guest cookies and the seeded non-guest profiles behave as before.

**Values approved by Sim.** Username 3 to 20 characters (letters, digits, `. _ - @`), unique ignoring case. Password 8 to 128 characters with at least 2 of the 4 character types in any order (Sim's rule, replacing a 15-character passphrase rule proposed in review), refused if on a local common-password list or if it contains the username; no outside breach lookup. Account life 60 days, extended only by a successful sign-in; session 7 days. Sign-in attempts: 10 per username and 30 per address per 15 minutes, recorded before the password is checked. Registration counts against the guest creation limits. Notice: accounts use `account-1` with Sim's approved account wording; the guest notice stays `typed-4`, so no guest accepts again.

**Migration `0005_demo_accounts.sql`.** `demo_accounts`, `user_sessions`, `login_attempts`; `access_limits.account_signup_open` (default false, ships closed; closing blocks new public registrations only) and `account_days` (default 60). Session issue, password change and rename lock the account row and recheck the hash just verified. `cleanup_expired_guests` keeps 0004's protected-record checks first and deletes credentials and sessions only for profiles that passed them. `provision_demo_account` (operator, no caller flag, execute revoked from `public`) is used by `pnpm demo:accounts`.

**Verified locally (branch `demo-accounts`, `3f9a72c`, `66d1440`).** `pnpm tsc --noEmit` exit 0; `pnpm test` 1,372 passed, 40 files; `pnpm build` passed. Tests cover: both orders of a sign-in racing a password change on two connections; bursts of 18 and 38 simultaneous sign-ins admitting exactly 10 and 30; a signed-in demo account clicking a guest button gets a new plain guest; a failed sign-in or taken username changes no cookie; a browser holding both guest roles signs in then out and ends with no session; a skipped expired profile keeps its credentials; an ordinary guest still expires at 168 hours; a demo educator's approved huddle is private while the existing non-guest educator still publishes to the unit. Browser (built app on `localhost:3100`, local database): signup refused while closed; weak password refused; account created and shown the account notice; taken username refused in settings; rename; password change; sign-out to `/login`; old password refused with the guest session still usable; new password accepted; guest button gave a plain guest. Local 0005 applied; six local judge accounts created with signup closed and a rerun reported all six as existing.

**Not verified.** Scoring and huddle drafting were not run in the browser as a demo account (the code paths are the guest paths and are covered by tests with stand-ins; no model call was made). Nothing was checked on the hosted site. The submission texts were not changed: `submission/form-answers.md` and `deck-content.md` describe guest access, which stays true.

**Open decisions for the hosted rollout (separate approval; recommended after S5).** (1) The app and the operator script share one database role, so the revoke on `provision_demo_account` does not yet separate them. Before rollout it must be shown that the deployed app's role cannot execute it while the operator can provision with signup closed. (2) Order: apply 0005 with signup closed, deploy, verify existing and fresh guests, provision the six accounts, verify one of each role, open signup last. If guest access regresses, roll the app back.

## 2026-11-18 — Demo accounts: spec review, C35 fixed, local release check done; Sim approved the hosted rollout (Sim)

**Spec review (read-only subagent, against the plan and CLAUDE.md §6).** No must-fix. Fixed (`ea3824e`): (1) lock order: sign-in locked the credentials then the guest row, while cleanup locks the guest row then deletes the credentials, so the two could deadlock on an expiring account; every account function now takes the guest row first. (2) A successful sign-in or signup from a browser that held an account session now revokes that session. (3) Sign-in attempt rows older than a day are pruned whoever made them. Two findings were misreadings and changed nothing: the rename check does refuse a new username contained in the password, as intended; the account notice reuses the audio line, not the guest-profile line. Accepted as known limits (KNOWN_ISSUES C35): ten failures lock a named account out for the window; signup tells a visitor that a name is taken; a username is shown as the profile name.

**C35 fixed (`b9e2f26`).** When a guest button replaces an account's cookie, the displaced account session is deleted on the server, only after the guest exists. A failed switch (guest access closed, creation limit, wrong origin) leaves the account signed in. Tested both ways, including a replay of the old token after a successful switch.

**Password rule recorded as the demo policy (Sim, Nov 18).** 8 to 128 characters with any two of the four character types, in any order; all four recommended. Chosen for the demo. **Revisit for the pilot.**

**Local release check (dev server on `localhost:3200` from a separate checkout of `ea3824e`, `SCORING_FAKE_PROVIDER=ok`, empty API key, local database; no model call).** (a) A demo learner created an account, submitted a synthetic hand-off, got a result labeled "Fake scoring (local test, no model call)", signed out (the result address then led to `/login`), signed back in and reopened the same result from "Your submitted hand-offs". (b) A private huddle was prepared for the local `educator1` with the stand-in client and approved; `educator1` saw "Approved · private to you."; a second demo educator opened the same Alert and saw no huddle, only "Draft huddle". (c) The earlier check on `localhost:3100` showed an old guest cookie and both guest buttons working. Local limits were opened for the two fake runs and restored to closed and read back (kill switch on, both budgets 0). `pnpm test`: 1,376 passed, 40 files; tsc exit 0; build passed.

**Release plan changed by Sim (Nov 18).** Demo accounts go to the live site and into the submission, in this order: C34 shown on hosted (the app's database role cannot provision, the operator can), hosted 0005 with signup closed, merge and push, production commit confirmed, existing and fresh guests checked, six fresh judge accounts, one of each role verified, public signup opened and tested, then the submission texts. If guest access regresses the app is rolled back; if only accounts fail, signup stays closed.

## 2026-11-18 — C34: app database role (0006); hosted 0005 and 0006 applied; `main` pushed; production check BLOCKED by a domain redirect (Sim)

**Sim's decisions (Nov 18).** Hosted scoring stays as it is (kill switch off, daily $2, total $5): the line "keep the kill switch on and budgets at zero" in the rollout note is not applied to hosted. C34 is met with a new least-privilege role for the app.

**Migration `0006_app_role.sql` (`63975db`).** Role `shiftready_app`, created without login and owning nothing. It gets the table access the app uses and nothing else: read-only on `access_limits`, `model_prices` and `schema_migrations`; insert and read on `audit_log`; read and delete on `demo_accounts`. It cannot execute `provision_demo_account` or the two helper functions. The four credential writers (`create_demo_account`, `issue_account_session`, `change_demo_password`, `rename_demo_account`) run as the owner and are closed to `PUBLIC`. `anon` and `authenticated` lose all rights on the three account tables. Every later migration that adds a table or function must grant it (`tests/db/app-role.test.ts` fails on a table with no decision). Tests run the guest flow, the account flow, an attempt and a stand-in huddle on a connection whose session role is `shiftready_app`. `pnpm test`: 1,382 passed, 41 files; tsc exit 0; build passed. Hand-off scoring was not run as the app role (covered by the table grants only).

**Hosted database (operator connection, Nov 19 about 06:26 UTC).** `Applied: 0005_demo_accounts.sql, 0006_app_role.sql`. Read back: migrations 0001 to 0006; `account_signup_open` false, `account_days` 60; limits unchanged (kill switch off, 2,000,000 and 5,000,000 micro-USD; guests 168 h, 100, 10); 10 guest profiles, all live; 0 accounts, 0 sessions; `shiftready_app` exists, no login, not superuser; **the app role cannot execute `provision_demo_account`, the operator can** (catalog check, not yet a check of the deployed app's connection).

**Push.** `main` fast-forwarded to the branch and pushed, `39d250f..63975db`. Vercel reported `success` for `63975db`. The app still connects as the owner role until Sim sets the new role's password and changes `DATABASE_URL` in Vercel.

**BLOCKED: the live address does not serve the app.** `https://shiftready-mauve.vercel.app/...` answers `307` from Vercel's edge (not from the app) to `https://shiftready.app/...`, and `shiftready.app` fails the TLS handshake: its DNS is at Porkbun (`www` points to Porkbun's parking host), not at Vercel. This is a Vercel domain setting, not something in the repository (no redirect, proxy or `vercel.json` exists). It was not checked whether the redirect predates this push. **Not verified on production as a result:** the commit being served, an existing guest session, fresh guest entry, anything about accounts. Signup stays closed and no judge account was created.

**Found while reading hosted, not changed.** `anon` and `authenticated` hold full rights (select, insert, update, delete, truncate) on the other 25 tables in `public`, and no table has row-level security. If the project's Data API is on, anyone holding the project's anon key can read and write those tables without going through the app, the scoring key and `scenario_secrets` included. The three account tables are excluded by 0006. Needs Sim's decision.

## 2026-11-18 — Production guest check passed on the build with demo accounts; signup still closed (Sim)

The redirect from `shiftready-mauve.vercel.app` to `shiftready.app` was gone when rechecked (Sim is fixing the domain; `shiftready.app` itself still fails TLS and is not used in any submission text). Checked on `https://shiftready-mauve.vercel.app` (Nov 19 about 06:35 UTC), Vercel `success` for `63975db`:
- **New build served:** `/login` shows both guest buttons and the demo account form with the pilot note; `/api/health` 200.
- **Existing guest sessions** (signed cookies issued before this deploy, learner and educator): both pages opened with no new notice; the learner's earlier submitted hand-off was listed.
- **Signup closed:** `POST /api/account/signup` answered 403 "New demo accounts are not open right now. Guest access still works."
- **Sign-out:** the guest sign-out cleared both sessions and `/educator` then led to `/login`.
- **Fresh guests:** a new guest learner and a new guest educator each saw the unchanged guest notice, accepted it and reached their pages; the review queue opened. No console errors.

**Not done yet.** The app still connects as the owner role (C34 is shown in the catalog only). No judge accounts, signup closed, submission texts unchanged. The served commit was inferred from the page content and Vercel's status, not read from the Vercel dashboard. The earlier check guest in this browser was signed out and can no longer be opened.

## 2026-11-18 — C34 met on hosted: the deployed app connects as `shiftready_app` (Sim)

Sim set the role's password in Supabase, changed production `DATABASE_URL` in Vercel to the same session pooler with the user `shiftready_app.<project-ref>`, and redeployed. The operator connection (`.env.hosted`) stays on the owner role. Rollback is restoring the previous value and redeploying.

**Checked (Nov 19 about 06:44 UTC).** `/api/health` 200 and `/login` 200. A sign-in probe with an unknown username answered 401, and its attempt row appeared in `login_attempts` at the same second. `pg_stat_activity` showed connections of `shiftready_app` opened at that second: the deployed app is using the new role. Catalog: `shiftready_app` cannot execute `provision_demo_account`; the owner can. Signup probe: 403 while closed. In the browser: the existing guest educator page opened; after sign-out a fresh guest learner was created (so `create_guest` and its cleanup run under the app role), saw the guest notice, accepted it and reached `/learn`.

**Not checked under the app role on hosted:** a scored hand-off and a huddle draft (both paid calls; the local test covers a stand-in huddle as this role, and scoring by table grants only).

## 2026-11-18 — Demo accounts live: six judge accounts, public signup open and checked; submission texts updated, waiting for Sim's approval (Sim)

**Judge accounts (Sim ran `pnpm demo:accounts` against hosted, Nov 19 about 06:46 UTC).** Six created: `learner1`-`3`, `educator1`-`3`. Read back without secrets: all operator-made, 60 days each. **The command was run from the chat, so the six passwords are in that conversation's transcript**; they are in no file and not in Git. Sim signed in to `learner1` and then `educator1` in the browser pane: each landed on its own pages with "(demo account)" in the heading; the other role's area led to `/login`; when `educator1` signed in, `learner1`'s session was gone from the database.

**Public signup opened** (`account_signup_open` true, read back; model limits unchanged). Sim registered an account through the form, signed out and signed back in. Read back: one account made by public signup, a learner, notice `account-1`, 60 days, exactly one live session.

**Not verified on hosted:** a scored hand-off or a huddle draft as a demo account or under the app role (paid calls); an educator registered through the public form; rename and password change (checked locally only).

**Submission texts (not yet approved by Sim; S2 and S3 are ticked on the previous texts).** Sim's sentence, "Continue as a guest for immediate access, or create a demo account to return to your saved work.", is on slide 11 and opens the third paragraph of the summary answer. To fit, the summary's sentence about the huddle was removed (the huddle stays in the "built" answer and on the deck). Statements that were no longer true were changed: "No login or password"; "signed guest cookies"; "No row-level security or account system"; the visitor-data row and the retention bullet. Counts by script: summary 1,991 of 2,000 (1,999 if a line break counts as two); built 1,489 of 1,500 (1,497). `feature-status.md` has a new row for demo accounts. The test count in the texts (1,332, measured earlier on Nov 18) was left as it is; the suite is now 1,382.

**Deck.** Rebuilt with `python-pptx` 1.0.2 from an earlier scratch environment and the template in Sim's Downloads; PowerPoint exported a uniquely named copy. 16 pages, 663,783 bytes (limit 5 MB). Against the approved PDF only pages 4, 8, 9 and 11 differ; all four were viewed as images and nothing overlaps or leaves the page; smallest type 7 pt. The slide 11 link is `https://shiftready-mauve.vercel.app`, which answered 200.

## 2026-11-18 — Sim approved the demo account wording; S2 and S3 stand on the new texts (Sim)

Sim approved the updated deck (pages 4, 8, 9 and 11) and form answers as pushed in `1699df8`: summary 1,991 of 2,000, built 1,489 of 1,500, deck 16 pages and 663,783 bytes. S2 and S3 stay ticked, now on these texts. Left for S5: Sim's captioned recording and its link (S4), the portal submission, and the saved confirmation. Still open: the judge passwords are in a chat transcript; the Data API rights on 25 hosted tables.

## 2026-11-18 — Supabase Data API switched off by Sim (reported; not confirmed from outside)

Sim switched off "Enable Data API" in the Supabase dashboard (screenshot seen, toggle off, with the Save button still showing). Sim then confirmed it was saved and that the toggle stayed off after a reload. This answers the finding that `anon` and `authenticated` hold full rights on 25 tables: with the API off, those rights have no public route. The grants themselves are unchanged. **Not confirmed independently:** a request to `/rest/v1/` without a key answers 401 "No API key found" whether the API is on or off, and the database holds no setting that shows it. The app was unaffected: health 200, sign-in page 200, a sign-in probe answered 401 from the database. If the Data API is ever turned back on, revoke the grants first.

## 2026-11-18 — SBAR sections style for the hand-off; private preview of the learner view of a huddle; policy practice deferred (Sim)

Built after the Nov 17 feature freeze on Sim's decision (late Nov 18). Local commits `845bb12` and `e8fb6cd`; **not pushed, not on the hosted site.**

**1. SBAR sections (A5 follow-up, REQ-FUNC-018, 019; `845bb12`).** The learner chooses "Free text" (the default) or "SBAR sections": four boxes, Situation, Background, Assessment, Recommendation. The boxes are joined into one text, each filled section under its heading with a blank line between, and that one text is counted against the existing 4,000 limit, saved as the draft, submitted once through the existing call and locked. An empty section is left out. Submit is disabled in both styles until the hand-off has content. No route, schema, prompt or scoring change; `inputMode` stays `typed`.
- **Nothing typed is changed or dropped.** A section's text is never trimmed. Switching style and switching back without an edit restores exactly what was there. The style and the four boxes are kept in the tab's sessionStorage beside the draft and follow the draft's rules (deleted for another learner, for a closed attempt, and on submit), so a reload puts each word back in its own box, including a learner who types "Assessment:" inside another section.
- **Free text that is not in the joined form goes into Situation.** A free-text draft of 4,000 characters then counts 4,011 with the heading; the count shows it, Submit answers "Your hand-off is 4,011 characters. The limit is 4,000.", and every character is kept. Switching back gives the 4,000 characters again.
- **Known limit.** After an edit in free text, a later heading that starts a paragraph is read as that section when switching to sections. The text itself is the same either way.
- **Effect on feedback, to say in the recording (Sim).** SBAR sections is guided practice: the interface supplies the section order, so the model's one-sentence comment on SBAR order says little in this style. The four headings are the generic framework, the same for every patient; no key, hint or cue reaches the browser (REQ-FUNC-020 unchanged).
- **Draft wording, no spec text (Sim to confirm):** "Hand-off style", "Free text", "SBAR sections", "Guided practice: the four headings are added to your hand-off in this order. An empty section is left out."

**2. Private preview (E6 follow-up, REQ-FUNC-098, 132; `e8fb6cd`).** The owner of a private huddle gets "Preview learner view" on the evidence page, on a draft (showing the current edits) and on an approved huddle. It shows "Private preview · Only you can see this huddle." (Sim's wording), the mock-content label, then the script, both questions without the answers, and the cited policies, through the same component and the same mapping (`learnerHuddleContent`) that `/learn` uses. It is drawn in the browser from the huddle already on the page: no request, no route, nothing stored. **D11 is unchanged** for guests, self-registered and operator-created demo educators: no learner and no other educator sees a private huddle. A unit huddle gets no preview button.

**3. Learner policy practice: deferred (Sim).** Policy Q&A (2.C) stays on the roadmap. A scored learner quiz would need its own scope. The two huddle discussion questions appear in the preview, unscored.

**Checks.** `pnpm tsc --noEmit` exit 0. `pnpm test`: 1,410 passed, 42 files (1,382 before). `pnpm build` passed. Browser, local dev server, fresh guest learner and guest educator, local kill switch on and budgets 0 (read back): style switch and reload with a partly filled draft, "Assessment:" typed as its own paragraph inside Background stayed in Background through a switch, a reload in each style, and a switch after the reload; the 4,000-character case as above; a submit in sections style ended "Your hand-off is saved. Scoring is paused for this demo. Try again later." with the locked text showing both headings and no heading for a section holding only spaces; the style entry was gone from storage afterwards. Preview: opened on a private draft, text as described, no "(correct)", no excerpt; `/learn` for the guest learner showed no huddle. The second-educator and learner cases for an approved private huddle are covered by `tests/db/huddle.test.ts` (run in the suite), not by a second browser.

**Not done, not verified.** No model call was made, so no SBAR-style hand-off has been scored and the effect of the headings on a real score is unmeasured. The preview's huddle was a local fixture row copied from an existing local fake huddle and deleted afterwards. Nothing was checked on the hosted site. The deck, form answers, feature status and video script do not mention either change; the test count in the texts is still 1,332. One local guest learner (one submitted attempt) and one local guest educator from the check remain in the local database.

## 2026-11-18 — SBAR sections and the private preview pushed; live guest flow rechecked on `11d1163` (Sim)

On Sim's instruction ("finish anything left then push"). The training-only Watch and a second learner scenario were considered and **skipped by Sim**: Signal A counts only critical key items, all six critical Bed 12 items are in recognizing deterioration (the Alert's family), so a training-only Watch would need a key change or a third unit.

**Before the push (`11d1163`).** `submission/video-script.md` has a new section 5: two caption-only shots (SBAR sections as guided practice; the private preview from the educator side) and a note that `/login` now shows the account form. Sections 1 to 4, the approved script, are unchanged. `submission/feature-status.md` has one added sentence on the typed hand-off row and one on the huddle row. **All of these additions are drafts, not approved by Sim.** `pnpm tsc --noEmit` exit 0; `pnpm test` 1,410 passed, 42 files; `pnpm build` passed on the same code (`df8dd5d`; only two Markdown files changed after it).

**Push.** `1699df8..11d1163` to `main`. The Vercel commit status went from pending to `success`. `/api/health` 200, `/login` 200.

**Live check on `https://shiftready-mauve.vercel.app`, fresh guests, in the app's browser pane.**
- Learner: guest button, notice, `/learn`, the Bed 12 chart, "Start hand-off". The panel opened in "Free text" with Submit disabled. In "SBAR sections", text typed in Situation and Background (with "Assessment:" as its own paragraph inside Background) counted 94 / 4,000; after a reload the style and both boxes were as typed. **Nothing was submitted**, so no model call was made; one open attempt is left on that guest.
- Educator: guest button, notice, `/educator` with the "about 75%" Alert and a Watch, "Review evidence and draft huddle", the drill-down with the 2.875 threshold and the "Draft huddle" button. No console errors in either session.

**Not checked on the live site.** The private preview (it needs a huddle, and a draft is a paid call); a submit in SBAR sections style; a scored result for one; demo-account sign-in on this build. Hosted scoring was left as it was (open on Sim's $5 budget); nothing was changed in the hosted database. The deck and form answers do not mention either change and still say 1,332 tests.

## 2026-11-18 — Test count in the submission texts changed to 1,410; deck rebuilt; waiting for Sim's approval (Sim)

On Sim's instruction. "1,332 automated tests" became "1,410 automated tests" in `deck-content.md` (slides 3 and 7), `build-deck.py`, `form-answers.md` section 2.2 and `feature-status.md` section 3. 1,410 is `pnpm test` on `11d1163` (42 files, all passed, late Nov 18); the sentence still says "locally on Nov 18 (measured)". The two numbers have the same length, so the form answer counts are unchanged (summary 1,991 of 2,000; built 1,489 of 1,500). Earlier notes that record what was approved with 1,332 were left as written.

**Deck.** Rebuilt with `python-pptx` 1.0.2 from an earlier scratch environment and the template in Sim's Downloads; PowerPoint exported a uniquely named copy. 16 pages, 663,731 bytes (limit 5 MB; was 663,783). Page text against the approved PDF: only pages 3 and 7 differ, and only in that number. Both pages were viewed as images; nothing moved or overlaps. **S2 and S3 stay ticked on the approved wording; this change needs Sim's approval before S5.**

Also: one pointer in `HANDOFF.md` section 4 corrected (where the new code sits in `HandoffPanel.tsx`).

## 2026-11-18 — Sim approved the test count of 1,410 and the rebuilt deck; S2 and S3 stand (Sim)

Sim approved the rebuilt deck (pages 3 and 7, the number only; 16 pages, 663,731 bytes) and the same number in the form answers and feature status. S2 and S3 stay ticked on these texts. **Still not approved:** `submission/video-script.md` section 5 (the two caption-only shots) and the two sentences added to `feature-status.md` for SBAR sections and the private preview. Left: that approval, Sim's S4 recording, then S5.

## 2026-11-18 — Sim approved the two feature-status sentences for SBAR sections and the private preview (Sim)

Sim approved, as written, the sentence added to the typed hand-off row and the sentence added to the educator huddle row of `submission/feature-status.md`. The "not yet approved" markers were removed and the approval is noted in the file's header. **Still not approved:** `submission/video-script.md` section 5 (the two caption-only shots). Left: that decision, Sim's S4 recording, then S5.

## 2026-11-18 — Sim approved video script section 5: two caption-only shots (Sim)

Sim approved `submission/video-script.md` section 5 as written: a shot of the SBAR sections style in a second learner session with the caption "SBAR sections: guided practice. The interface supplies the section order. One text is submitted either way.", and a shot of "Preview learner view" in the educator session with its caption. No narration words are added; sections 1 to 4 are unchanged. **Conditions that still hold:** the preview shot needs a huddle owned by the recording educator session, or it is dropped; nothing is submitted in the SBAR shot; the runtime with the two shots is not rehearsed. S4 stays unticked until the captioned recording is confirmed under three minutes. Left: Sim's S4 recording, then S5.

## 2026-11-18 — README for a public repository written (Sim)

`submission/public-repo/README.md`: a project description with the live demo link, for Sim to publish in a separate public repository (this repository stays private). Wording and numbers come from the approved deck, form answers and feature status. After a reviewer's two notes, the synthetic-data sentences say "the demo's seeded patient charts, learner records and incident reports", and the scoring sentences say a submitted hand-off is saved and is sent to Anthropic's Claude API when scoring runs. It names Sim as the author, has no license section and no screenshots. **Not published by Claude; nothing was sent to any public repository.**

## 2026-11-19 — Reviewer's four findings on `7682ffa` checked; all fixes deferred until after Nov 20 (reviewer; no code change)

A reviewer reported four issues, each reproduced locally with synthetic in-memory data. All four were confirmed by reading the code on `61412a9`. No code, test, threshold or submission text changed. They are listed in `docs/KNOWN_ISSUES.md` as R08, K07, R06 (updated) and R09.

- **R08, timestamp tie (REQ-FUNC-077).** Checked read-only: the seed validator rejects a repeated learner and the Bed 12 roster has 12 rows, 12 learners and no shared timestamp, so the seeded demo cannot hold a tie. The hosted database was not queried. Rule for the later fix: latest submission at full PostgreSQL precision, then the greatest attempt id on an exact tie.
- **R06, raw episode count, and R09, latency with no incidents (REQ-FUNC-105 to 107).** Recomputed in memory for 10 seeds × 4 modes on `61412a9`: raw and reported episode counts are equal in all 40 runs, the 10 full-data runs give 96 false Alert episodes as published, and every seed has incidents (latency median 36 to 37 h, maximum 72 h). No submitted value is affected.
- **K07, rejected output not kept (REQ-FUNC-113).** A digest and length until D4 is settled is the reviewer's recommendation. Sim has not decided it and nothing is built.
- S4 and S5 stay on the critical path.

## 2026-11-19 — Sim accepted the digest-and-length rule for rejected model output until D4 is settled (Sim)

K07 (REQ-FUNC-113). Until D4 is settled, a rejected output's audit row is to keep the rejection reason, the attempt number, the output's length and a digest, keyed if later samples are to be matched. The output itself is not kept, so a reviewer still cannot reconstruct it and REQ-FUNC-113 stays partly unmet for rejected outputs. Nothing is built; implementation stays deferred until after Nov 20. This replaces "Sim has not decided it" in the entry above.

## 2026-11-19 — Video script narration rewritten to sound spoken; approved by Sim with two fixes (Sim)

S4, REQ-NONFUNC-041. `submission/video-script.md` section 1 now holds the Nov 19 narration. Facts, numbers, segment order, the on-screen column and the learner's quote are unchanged from the Nov 18 approved wording (compared line by line). Two fixes were made at approval: the opener names the pattern before pointing to it, and the 4-West line says "In their practice hand-offs" instead of "In practice", which could be heard as "in reality". Counted by script: 346 words (334 before); about 2:18 at 150 words per minute, about 0:29 left after the two caption-only shots (computed, not spoken). The opener is the densest segment at 41 words in 15 s. Not read aloud; S4 stays unticked until the captioned recording is confirmed under three minutes.

## 2026-11-19 — Portal form answers: three wording edits approved by Sim; deck unchanged (Sim)

S3, REQ-NONFUNC-042. The other submission texts were read for tone. Sim approved three edits to `submission/form-answers.md` and no others; no fact or number changed. Section 2.1: "To try it, continue as a guest, or create a demo account to come back to your saved work." and "For each unit, the warning rule combines two kinds of signal:". Section 2.2: "I'm a computer science student, working solo." Counted by script, plain ASCII: summary 1,992 of 2,000 (exactly 2,000 if the portal counts each of its 8 line breaks as two), built 1,486 of 1,500 (1,494). The deck, the feature status and the public README were left as they are; slide 11 keeps the earlier guest sentence, which differs in wording only. Not submitted.

## 2026-11-19 — Sim decided to record the video on the live site, with a live score and a live huddle draft; script redrafted, not yet approved (Sim)

S4, REQ-NONFUNC-041. Sim's decisions in chat: record on `https://shiftready-mauve.vercel.app`, score one hand-off on camera and draft one huddle on camera. Hosted scoring is already open (daily $2, total $5), so no database is changed; the local database stays closed.

- **Honesty of the hand-off line.** The text pasted on camera is the seeded `h4_missed` text (584 characters), the same text scored on the local build on Nov 18. The narration says the text is the same and the run is new; it never presents the new result as the Nov 18 result.
- **Redrafted in `submission/video-script.md`, awaiting Sim's approval:** the 0:40-1:00 narration (no "scored once", no 9.46 s, no "I'm not scoring it again"), one sentence at 2:33-2:55 ("Besides the run you just watched, there are two measured live scoring results, both from November 18."), the recording rules (section 3) and the huddle shot (section 5). 347 words by script; about 2:19 at 150 words per minute (computed).
- **Not predictable:** the new run's counts and quote. The 1:00-2:05 narration is written for the Nov 18 result; the rule is to read the screen, and to fall back to the stored local result if the potassium item is not shown as missed.
- **Other texts.** Each scored take is a new live result. The form answers and the deck say two results dated Nov 18 and were not changed. `submission/feature-status.md` is not updated for a run that has not happened; it needs a line once the recording is done.
- Not rehearsed on the live site. S4 stays unticked.

## 2026-11-19 — Sim approved the two narration lines for the live-site recording (Sim)

S4, REQ-NONFUNC-041. Approved as written: the 0:40-1:00 narration ("Now, one learner. This is the same hand-off text I scored on November 18. I'm scoring it again now, on the live site, with a Claude model. Last time, that took about ten seconds.") and the 2:33-2:55 sentence ("Besides the run you just watched, there are two measured live scoring results, both from November 18."). The recording rules in sections 3 and 5 of the script were given to Sim in summary and are not separately approved. Not read aloud and not rehearsed on the live site; S4 stays unticked.

## 2026-11-19 — Sim approved the live-site recording rules (script sections 3 and 5) (Sim)

S4, REQ-NONFUNC-041. Sim approved the redrafted rules in sections 3 and 5 of `submission/video-script.md` as written, and asked for `main` to be pushed. Not read aloud and not rehearsed on the live site; S4 stays unticked.

## 2026-11-19 — K12: the evidence page names each cue and shows its dependency; live; submission texts prepared (Sim, reviewer)

E5 follow-up, REQ-FUNC-085. Plan approved by Sim after two rounds of reviewer conditions (`1132c40`).

**Checked first, on the reviewer's question.** In the warning rule a blocked dependent cue counts as a miss (`MISS_VERDICTS`, `lib/warning/evaluate.ts`); the first draft of the page text said the opposite and was dropped. A new case in `tests/unit/warning.test.ts` proves it and passed on its first run: among results the warning includes, a blocked verdict counts as a missed one; a result awaiting review, one outside the seven-day window and one replaced by the learner's later attempt are left out. In the seed, H4 (potassium) is missed by 9 of 12 and its dependent H5 is blocked for the same 9: two cues with the same rounded percentage.

**Built.** `readWarningDetail` reads scoring-key labels last, after the educator, own-unit and snapshot checks, only for the cue ids in visible evidence, and not at all for a suppressed unit or an empty list. The page shows the label, with "Critical cue N" as the fallback; a dependent cue shows "Depends on: [parent cue]. For results included in this warning, a blocked cue counts as a miss."; above the list, "Cue names come from the scoring key. Not clinically reviewed." Unchanged: the rule, the snapshot, its evidence hash, the banner, the constants, the seed and the schema.

**Checks.** `pnpm tsc --noEmit` exit 0. `pnpm test`: 1,416 passed, 42 files (1,410 before; 6 added, database tests included). `pnpm build` passed. Database tests: seeded labels and parent returned; a learner is refused, another unit's educator gets `not_found`, a suppressed unit gets no names, and no label appears in any of those answers; snapshot rows identical before and after a read. Local browser (`next start`, a new guest educator on `127.0.0.1`, so the original local guest pane was not touched): the potassium cue and its dependent cue named; no console errors.

**Live.** Pushed `4eed0a1..1132c40` on Sim's approval. GitHub commit status for `1132c40`: Vercel, "Deployment has completed". On `https://shiftready-mauve.vercel.app`, a new guest educator, "Review evidence and draft huddle": six named cues, three with a "Depends on" line, the unreviewed note, no console errors. One guest educator profile was created on the hosted site by this check.

**Submission texts, prepared and not yet approved by Sim.** `docs/KNOWN_ISSUES.md` K12 closed. `feature-status.md`: the dashboard row and the test count (1,416, Nov 19). `video-script.md`: the 0:15-0:40 caption no longer says the cue name is not on the page and keeps the 3 and 1 caveat; section 4 calls them two cues with the same rounded percentage; narration unchanged. Slide 9 limit cell (reviewer's wording): "The Alert banner identifies the cue family. The evidence page names each contributing cue and shows its dependency when applicable." Slides 3 and 7, `form-answers.md` section 2.2 and the public README: 1,416 tests, November 19 (same length; form counts unchanged).

**Deck rebuilt.** `python build-deck.py` with `python-pptx` 1.0.2 in a new scratch environment, template from Sim's Downloads, PowerPoint export of a uniquely named copy. 16 pages, 663,888 bytes. Page text compared with the previous PDF: only pages 3, 7 and 9 differ; all three viewed as images, nothing overlaps or leaves the page. Sim reviews the PDF before the portal submission. `HANDOFF.md` is not updated yet.

## 2026-11-19 — Sim approved the K12 submission texts and the rebuilt deck (Sim)

Approved as prepared in `0a7a830`: slide 9's limit cell, the test count of 1,416 (slides 3 and 7, form answer 2.2, feature status, README), the video caption and section 4 note, and the rebuilt PDF (16 pages, 663,888 bytes; pages 3, 7 and 9 changed). Pushed on Sim's request. S2 and S3 stand on these texts. S4 and S5 remain; `HANDOFF.md` is not updated yet.

## 2026-11-19 — Hosted per-address guest limit raised from 10 to 30 for the recording (Sim)

**Why.** While preparing the S4 recording on the live site, Sim's address reached the limit of 10 new guest profiles per hour ("Too many guest sign-ins right now"). Read-only checks at about 6:42 to 6:44 PM Pacific showed 9 and then 10 profiles from that address in the last hour, 38 guest profiles in all.

**Hosted database, one write, run by Sim (2026-11-20 02:48:09 UTC).** Target `aws-1-us-west-1.pooler.supabase.com`, checked by the script before it connected; run with `--env-file=.env.hosted`, and Claude did not read that file. A one-row update that applies only when the value is 10: `guest_creates_per_addr_per_hour` 10 to 30. Read back: 30; `guest_creates_per_hour` 100, `guest_session_hours` 168, kill switch off, budgets 2,000,000 and 5,000,000 micro-USD, all unchanged. No guest profile was deleted. Claude's own attempt at this write was refused by the session's permission check, so Sim ran the command.

**Open.** Set the limit back to 10 after the recording, or decide to keep 30 for judging (several judges on one network share an address). The login page keeps `?error=guest_limit` in its address after a refusal, so a refresh shows the message again; a fix is proposed and not built.

## 2026-11-19 — Login page: a refused guest sign-in no longer stays in the address; the message points to demo accounts (Sim)

L1.2 follow-up, REQ-FUNC-001 (partial). Sim found that after "Too many guest sign-ins" the address stayed `/login?error=guest_limit`, so a refresh showed the message again although nothing was retried. Approved by Sim in chat, with the added wording.

- `components/auth/ClearLoginError.tsx` (new, client): when the page has loaded with an `error` in its address, the address becomes plain `/login`. The message stays on screen until the next load. No request, cookie or storage is touched.
- `app/(auth)/login/page.tsx`: renders it only when a message is shown. Message is now "Too many guest sign-ins right now. Try again later, or sign in with a demo account below." The limits, the sign-in actions and the database are unchanged.
- Checks: `pnpm tsc --noEmit` exit 0; `pnpm test` 1,417 passed, 42 files (1,416 before, 1 added); `pnpm build` passed. Local browser (`next start`): `/login?error=guest_limit` shows the message and the address becomes `/login`; after a reload there is no message and both guest buttons are present; no console errors.
- The submission texts say 1,416 tests, measured on `1132c40` on Nov 19. They are left as that dated measurement.
- Not pushed and not checked on the live site at the time of this entry.

## 2026-11-19 — S4 video recorded on the live site, cut, and uploaded unlisted (Sim)

REQ-NONFUNC-041. **Link:** `https://youtu.be/uPHFjbYAt80` (YouTube, Unlisted). **Length:** 2:53.1 by the file, 2:54 as YouTube shows it.

- **Recording.** One take by Sim on the live site, improvised narration, 3:00.4, 3456 x 2234. Reviewed by Claude from one frame every 6 seconds and a local automatic transcript; the audio was not heard.
- **Cut (Claude, at Sim's request).** Five silent pauses removed (about 10 s); background hum reduced with a noise sample from three pauses and the level raised by about 19 dB; captions of the spoken words; four on-screen notes; a 5-second closing status card. Four versions were made; v4 is the one uploaded. Sim uploaded the file; Claude set the title, the description, "not made for kids" and Unlisted in YouTube Studio at Sim's request.
- **Departures from the approved script, by Sim's decision.** The narration is not the script's. Two inaccurate spoken lines stay without a correcting note (account creation "as a learner or educator"; the learner view "only coded here"). The huddle is approved on camera seconds after the draft. A second voice is faintly audible in the first 15 seconds. Details in `submission/video-script.md` section 0.
- **New live activity on the hosted site from the recording.** A third live scoring result: 8 of 11 covered, 0 partly covered, 1 missed, 2 not counted, 0 under review, 1 critical item missed, read from the recording's frames. One huddle draft, approved as a private huddle; one review-queue confirmation. `submission/feature-status.md` section 2.1 records them. The deck and form answers still say two live results dated Nov 18.
- **Form answers.** The video link is in section 0 (row 10) and section 3.
- S4 is not ticked by Claude: Sim has not yet confirmed the captions against the audio.

## 2026-11-19 — Login fix live; video link checked signed out; handoff rewritten (Sim)

Pushed `4a09693..f0ed798` (Sim approved the login fix for after the recording). GitHub commit status for `f0ed798`: Vercel, "Deployment has completed". On the live site `/login?error=guest_limit` showed "Too many guest sign-ins right now. Try again later, or sign in with a demo account below." and its address became `/login`; plain `/login` showed no message and both guest buttons; no console errors. The video link `https://youtu.be/uPHFjbYAt80` opened in a browser with no Google sign-in: title as set, marked Unlisted, player duration 173.1 s. `HANDOFF.md` rewritten for the state at about 7:35 PM Pacific. Left: Sim's check of the captions against the audio (S4 tick), the guest-limit decision (30 or back to 10) and the S5 portal submission.

## 2026-11-19 — S5: project submitted on the portal by Sim (Sim)

REQ-NONFUNC-042. About 7:40 PM Pacific, roughly 14 hours 47 minutes before the portal closed.

- **Filled by Claude in Sim's Chrome at Sim's request:** challenge "[Population Health] Population and Workforce Health Early Warning"; the summary and "built" texts from `submission/form-answers.md` sections 2.1 and 2.2, pasted from the clipboard (a first typed attempt entered only part of the summary and was replaced); stage Prototype; AI agent, Software application, Analytics; `https://shiftready-mauve.vercel.app`; `submission/ShiftReady-deck.pdf` (16 pages in the portal's preview); Software; `https://youtu.be/uPHFjbYAt80`. The portal counts a line break as one character: 1992/2000 and 1486/1500.
- **Done by Sim:** the "None" conflict-of-interest box and Submit.
- **Read back.** The form opened fresh in a second tab holds every value above, with the "None" box ticked and the file shown as `ShiftReadydeck.pdf`. Two screenshots are in `submission/`. No separate confirmation message or email was seen by Claude; the Roadmap still shows the module as "Live now" until it closes.
- **Not done.** A full incognito judge flow on the final build. S4 is unticked until Sim confirms the captions against the audio. The hosted guest limit is still 30 per address per hour.
- The form can be resubmitted until Fri Nov 20, 10:29 AM Pacific.

## 2026-11-19 — S4 ticked on Sim's confirmation of the captions (Sim)

Sim confirmed in chat that the captions of the uploaded video match the audio. S4 is ticked: captioned, 2:53.1, Unlisted, plays signed out. The departures from the approved script recorded in `submission/video-script.md` section 0 stand. All five submission tickets (S1 to S5) are ticked. Open: the hosted guest limit (30), and the items deferred until after Nov 20.

