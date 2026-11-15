# ShiftReady bugs and known issues

One place for bugs that were fixed and for issues that are known and left open. Decisions and their reasons stay in `docs/CHANGELOG.md`; this file is the list.

- Add a row when a bug is fixed or an issue is accepted as open.
- Move a row from "Open" to "Fixed" when it is fixed, and name the commit.
- IDs: `R` rows come from the independent retest of Nov 12, 2026 (`ShiftReady_Retest.md`), `S` rows from its seed review, `K` rows from our own records.

## Fixed

| ID | Bug | Fix | Files | Tests | Commit |
|---|---|---|---|---|---|
| R01 | A feed timestamp after `asOf` passed the 14-day freshness check, so a feed with a bad clock could still allow an Alert. | A feed timestamp after `asOf` counts as missing: the level caps at Watch and the feed is named. Exactly at `asOf` is fresh. | `lib/warning/evaluate.ts` | `tests/unit/warning.test.ts` (both feeds, at `asOf` and 1 ms after) | `457e99e` |
| R02 | The Alert banner described both signals as current, even when one had fired earlier in the 7-day pairing window and was quiet now. | The earlier signal is worded in the past tense ("…in the past 7 days"). Text is unchanged when both fire now. | `lib/warning/display.ts` | `tests/unit/warning-display.test.ts` | `457e99e` |
| R03 | The chart importer checked only `subject.reference`, so an `AllergyIntolerance` (which uses `patient.reference`) linked to another patient was accepted. A resource with no patient link also passed. | Every non-Patient resource must link to the bundle's Patient. Allergies are checked through `patient`. | `scripts/synthea-to-chart.ts` | `tests/unit/chart-import.test.ts` | `457e99e` |
| K01 | `writeChart` deleted and re-inserted chart lines, which fails on a reseed once `scoring_key_items` reference them. | Lines are upserted on `(patient_id, line_no)`, so ids stay stable. | `scripts/synthea-to-chart.ts` | `tests/db/seed.test.ts` (seed runs twice) | `8ebfe22` |

Measured after R01-R03 (Nov 13, 2026): `pnpm vitest run` 122 passed; `pnpm tsc --noEmit` exit 0; `pnpm backtest --multi` 10-seed means unchanged (sensitivity 33%, PPV 25%, 0.07 false Alerts per 26 control unit-weeks).

## Open: known edge cases

None of these affects the seeded demo or a published back-test number. Each lists what would make it matter.

| ID | Issue | Where | Why it is open | Matters when |
|---|---|---|---|---|
| R04 | Two resources with the same `resourceType/id` in one bundle are accepted; the later one silently wins. | `scripts/synthea-to-chart.ts`, `byRef` map in `buildChart` | The Bed 12 bundle has 46 resources and 46 unique ids (measured). | A hand-edited or generated bundle repeats an id. |
| R05 | The overlay text check looks only for the Observation's number. A wrong sign (`-3.1`) or wrong unit (`3.1 mg/dL`) passes. | `scripts/synthea-to-chart.ts`, `containsNumber` | It is a typo guard on text we author and review. A plain unit check would reject the valid chart: the bundle uses `mm[Hg]` and `/min` where lines #10 and #12 show neither. | Chart text comes from a source nobody reviews. |
| R06 | `totalAlertEpisodes` is the PPV denominator (repeat Alerts in one injected problem count once, SDD §11), not the raw episode count. The report column says "Alert episodes". | `scripts/backtest/score.ts`, `aggregate`; `scripts/backtest.ts` report table | Reported and raw counts were equal in all 40 runs (10 seeds × 4 modes, measured). | A run has two separate true episodes for one problem. Then rename the column or report both numbers. |
| R07 | Replay evaluates at week start + 162 hours. In a week with a clock change that is Sunday 17:00 or 19:00 local, not 18:00. | `scripts/backtest/replay.ts`, `EVAL_OFFSET_MS` | The back-test window (Sep 2025 to Feb 2026) has one such week, week 9. Anchoring to local Sunday 18:00 changed no output for any seed or mode (measured). | The window, generator, or pairing rule changes. Rerun the comparison then. |
| S1 | `pnpm seed` commits in several steps, not one transaction. Two checks run after writes begin: learner membership and key-item chart line. | `scripts/seed.ts` (steps 4 and 6) | Every step is an upsert on fixed ids, so a failed run is repaired by running it again. The file comment "check all content before the first write" overstates it. | A failed seed is left unrepaired on a shared database. |
| K03 | Guest cleanup has no schedule. Expired guest data is deleted on the next guest sign-in or `pnpm guests:cleanup`, so it can outlive expiry indefinitely on a quiet site. | `cleanup_expired_guests`, `scripts/guests-cleanup.ts` | Sim has not chosen a trigger (D3). | Before any retention statement is shown to users. |
| K04 | Retained `audit_log` rows hold the model output, which for scoring includes short quotes of submitted text, and the deleted guest's profile id. | `lib/audit.ts` | REQ-FUNC-113 requires the output; decision D4 is open. | Before B4 goes public. |
| K05 | The model budget is an estimate from configured prices and caller-supplied token bounds, not a hard dollar cap. A provider failure without usage keeps its full reservation until someone settles it by hand. | `reserve_model_action`, `runModelAction` | By design (conservative). | Budget drains during a provider outage; settle unsettled rows manually. |
| K06 | A valid signed cookie for a non-guest profile is accepted, but nothing mints one: seeded profiles have no sign-in path. | `lib/auth.ts`, `loadSession` | Kept for controlled demos later. | A sign-in path for seeded profiles is added. |
| K07 | If a reseed would change warning evidence that a huddle points at, the seed stops at step 7 and changes no snapshot. Steps 1-6 are already committed, so the stored snapshots are then older than the seed data. | `computeAndStoreUnitWarnings`, `scripts/seed.ts` | By decision: evidence behind a huddle is never replaced silently. | A reseed after E6 huddles exist. Sim decides what happens to the huddles, then reseeds. |
| K08 | Only demo units have warnings, and only `pnpm seed` computes them. A non-demo unit always reads as unavailable. | `lib/warning/load.ts` | No scheduler in the Nov 20 build. | A unit with `is_demo = false` is added. |
| K09 | Nothing records that a banner was shown (`banner_shown_at` stays null), so the 7-day banner cooldown (REQ-FUNC-091) never acts in the app. It is covered by the pure-function tests only. | `lib/warning/load.ts` | Reads are read-only and the demo instant is fixed. | Warnings are computed at more than one instant. |
| K10 | The Alert banner would read "about over 95%" when the top cue's miss rate is above 95%. | `lib/warning/display.ts`, `bannerText` | E3 file; the seeded demo shows 75%. The API's `displayPercent` already drops "about" for the two bands. | Seeded or live data pushes a firing cue above 95%. |
| K11 | The banner button reads "Review evidence", not the `06a` §7.3 text "Review evidence and draft huddle", and the drill-down says "Huddle drafting is not available yet." | `components/educator/labels.ts` | Temporary deviation approved by Sim (Nov 13): the huddle is ticket E6. | E6: restore the spec label when drafting works for the current user's permissions. |
| K12 | The drill-down lists cues as "Critical cue 1…6" without their names, and two cues (H4, H5) both show about 75%. | `components/educator/AlertDrilldown.tsx` | The stored snapshot holds key item ids only; H5 is blocked wherever H4 is missed. | Sim wants cue labels on the page (needs a label in the snapshot or a read of the key). |
| K13 | Percent rounding and the banner's "in the past 7 days" use the current `PERCENT_ROUNDING` and `ALERT_PAIRING_DAYS` on every read, not values stored with the snapshot. `PERCENT_ROUNDING` is not in the stored constants. | `lib/warning/display.ts` (`formatPercent`, `bannerText`), `lib/warning/load.ts` (`THRESHOLDS`) | The constants are locked, so stored and current values are equal. Storing it changes every evidence hash and needs a reseed. Found by the E5 spec review. | Either constant is ever changed, or snapshots from more than one rule version are shown. |
| K02 | `audit_log` is not guarded against `TRUNCATE`; the trigger blocks `UPDATE` and `DELETE` only. | `db/migrations/0001_lean_schema.sql` | Schema follows SDD §12 verbatim (CHANGELOG, Nov 12 L1.1 entry). | Before any deployment with a database role that can truncate. |

## Open: constraints on work not built yet

| ID | Constraint | Applies to |
|---|---|---|
| C02 | **Hosted guest access is closed** (`access_limits`: guest creation 0 and 0, session hours null; read back Nov 14 after the L2.1 check). D1, D5, D6 were applied to the hosted database only for that check and removed again. Reopening for judges needs cleanup (D2, D3) and the retention notice (D10) to be final; then Sim applies the approved values again. Paid calls need D7-D9. The local database stays open. | Sim; before the Nov 19 submission |
| C06 | `/learn` is a placeholder page ("not built yet") until A3 replaces it; `/educator` was replaced by E5. Private attempt access and the hourly practice-limit message have not been seen in a browser. | Tickets A3, A5, B4 |
| C03 | Every provider call must go through `runModelAction` (`lib/audit.ts`). B4 must measure billed input tokens for the exact request and prove its bounds cover everything billed before prices are set. | Ticket B4 |
| C04 | Routes that change shared unit data (huddle edit, approve, publish; educator reviews) are closed to guests unless they isolate rows per guest (D11). | Tickets E6, B6 |
| C01 | Closed by E4 (`232145c`). The loader reads only attempts at or before `asOf`, and only seeded attempts on demo units. The feed heartbeat is not clamped: a heartbeat after `asOf` counts as a missing feed, and the seed writes it as `DEMO_AS_OF`. | Done |
| C07 | The `DEMO_AS_OF` set on Vercel must equal the value `pnpm seed` ran with. If they differ, the warning API answers 503 "Early warning data is not available yet." Both are `2026-11-19T18:00:00-08:00` since L2.1; a hosted reseed with another value needs the Vercel variable changed and a redeploy. | Any hosted reseed |
| C08 | A huddle insert must re-read its warning under lock in its own transaction and store the `evidenceHash` it was generated from. | Ticket E6 |
| C09 | `GET /api/educator/unit-warnings/:id` (SDD §5.1) is still deferred, not built: the drill-down is a server page that calls `readWarningDetail` (E5, `531f4ca`, `d08a845`). Build the route only when a client or integration needs it, with the same educator, notice and unit checks. The 3 North HTML test E5 owed is done. | A later ticket, if needed |
| C10 | The hosted `DATABASE_URL` must be the Supabase session pooler (port 5432). Through the transaction pooler (port 6543) `postgres` 4.1.0 stalled or returned another query's result when queries queued on one connection (measured Nov 14, CHANGELOG L2.1). The session pool holds 15 connections and `lib/db.ts` opens up to 5 per server instance; not load-tested. | Any change to the database client, its version, or the hosting plan |
| C11 | REQ-NONFUNC-039 (hard spending caps on all API accounts) is not yet exercised: no Anthropic key is configured on Vercel. Set the cap when the key is created, before `ANTHROPIC_API_KEY` is added. | Ticket B4, D7-D9 |
| C13 | Text from `normalize` (`lib/normalize.ts`) is for matching only. Its character offsets are not offsets into the submitted text, and it is not display text ("no one" becomes "no 1"). B3 must map each quote match back to the original text and take acuity-inversion positions there, not reuse normalized offsets; B5 shows quotes from the original text. B1 must compare numbers as whole tokens: a plain substring match finds `3.1` inside `3.15` and `13.1` (SDD §7.2 step 3). | Tickets B1, B3, B5 |
| C14 | `normalize` does not convert: a typed fraction of two or more digits after "point" ("3 point 15" stays), "oh" for zero, digit-by-digit readings ("one oh eight"), "thousand" and "twelve hundred" (`12 hundred`), fractions (`½` becomes `1 2`), signs, thousands separators (`1,000` becomes `1 000`), a decimal comma (`3,1` becomes `3 1`), trailing zeros (`3.10` stays). Superscripts and subscripts are split off (`10²` becomes `10 2`, `SpO₂` becomes `spo 2`). Accents are kept, so `josé` does not match `jose`. The variant list is only the two SDD §7.1 examples. None occurs in the Bed 12 values; revisit before voice (2.D) returns. | Tickets B1, B4; voice after Nov 20 |
| C15 | Two accepted side effects of `normalize`. (1) A punctuation mark directly beside the word "point" does not stop a decimal, so "hospital day 3. Point 1 on the list" becomes `3.1`. Every other mark ends a number phrase. Keeping that one boundary, joining typed "3 point 1", and idempotence cannot all hold for an input like "3, point 1"; the exception was Claude's resolution on Nov 14 and awaits Sim's confirmation. (2) The apostrophe-free allowlist expands "cant" and "wont" in every sense ("as is his wont" becomes "as is his will not"). Both apply to the hand-off text and the quote alike, so matching is unaffected; neither is display text. | Tickets B1, B3; voice after Nov 20 |
| C12 | The keep-alive workflow stops sending requests after 2026-12-15 and then only prints a notice. Its failure path has not been triggered, and no scheduled run has been observed yet. Disable or delete it after that date. | Sim; Dec 15, 2026 |

## Reviewed and not an issue

| ID | Claim | Why not |
|---|---|---|
| S2 | Seed cleanup deletes every `is_synthetic_seed` attempt, not only this scenario's. | This is the recorded reseed rule (CHANGELOG, A2 entry), and the seed is the only writer of those rows. Revisit only if a second script starts writing seeded attempts. |
| — | Database execution is unverified. | True for the reviewer's machine only. The 27 database tests pass on local Postgres 17 (part of the 122). |

## Back-test results against design targets

Not a bug, but it belongs with the known limits: across 10 seeds the rule measures 33% mean sensitivity and 25% mean PPV, against design targets of 80% and 60%. These are synthetic results and are reported as they are (REQ-NONFUNC-019). See the CHANGELOG entry of Nov 9.
