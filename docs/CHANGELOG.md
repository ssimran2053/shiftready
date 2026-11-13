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
