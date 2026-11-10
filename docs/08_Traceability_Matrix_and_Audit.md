# 08_Traceability_Matrix_and_Audit.md

ShiftReady adversarial audit and traceability matrix, Tuesday, November 3, 2026.
Audits Artifacts 2-7 against the manifest, its addendum, the project PDFs, and your Phase 7 blueprint files.

---

## 1. Verdict

> **Superseded.** An independent review on Nov 3 found this verdict too strong. Use `09_Readiness_Resolution.md`. This file is kept as a record, and its counts and fixes are from before that review.

**Ready to start the build. Not ready for any clinical claim.**

| Area | Result |
|---|---|
| Requirements to tickets | All 168 requirements trace to a ticket or a deferred item |
| Defects found | 22: 7 High, 7 Medium, 8 Low |
| Defects fixed | All 22, applied to the files |
| Open risks | 8, in §6 |
| Biggest schedule risk | 69 tickets in about 88 hours |
| Biggest credibility risk | No licensed clinical review |

**Limits of this audit**
- The same AI wrote and audited these documents, so a truly independent review should come from a fresh session or a person.
- This checks documents only. No app code exists, so nothing here shows the product works.
- Three long PDFs were searched, not read line by line. They match Drive documents already in the manifest.
- Vendor behavior wasn't re-checked. The Phase 0 spikes do that.

### Checks run after the fixes

| Check | Result |
|---|---|
| Requirement numbering | 126 functional and 42 non-functional, no gaps |
| Coverage | No requirement lacks a ticket or deferred item |
| Must requirements resting only on an optional ticket | None |
| Ticket dependencies | All exist, and none point forward |
| Database DDL on Postgres with pgvector | 24 tables, 24 with RLS, loads cleanly |
| Audit log and synthetic constraints | Both rejected bad writes |
| `CLAUDE.md` length | 93 lines, under your template's target of about 95 |

---

## 2. Feature traceability matrix

Req IDs: F = REQ-FUNC, N = REQ-NONFUNC. The full per-requirement table is in Appendix A.

| Manifest feature | `03_SRS` | `04_SDD` API or component | `PROJECT_STATE` | `06a` test |
|---|---|---|---|---|
| **Pillar A: voice escalation** | | | | |
| Route choice by rules | F038, F039 | `POST /decision`, `lib/rules.ts`, `RoutePicker` | D5 | TS-06, 07, 08 |
| State machine | F040-044 | `lib/escalation/machine.ts` | D2 | TS-09, 10, 11 |
| Vitals and NEWS2 | F045 | `vitals.ts`, `news2.ts`, `VitalsTicker` | D1, D7 | TS-09 |
| Hashed live cues | F041, F124 | `cues.ts` | D3 | TS-09, 12 |
| Dr. Patel | F046, F122 | `POST /call`, `oncall-persona.v1` | D8 | TS-09, 11 |
| Speech and fallback | F049-051, N001, N035 | `POST /api/voice/token`, `deepgram.ts` | D6 | TS-12, 13 |
| Alarm | F048, N021, N032 | `AlarmPlayer` | D7 | TS-11 |
| Replay | F053, F123 | `replay.ts`, `POST /call/end` | D4 | TS-14 |
| Call scoring | F126 | `lib/scoring.ts`, `POST /call/end` | D9 | TS-30 |
| Read-back | F052 | `scoring.ts` | D10 (S) | TS-09 |
| **Pillar B: NCJMM scoring** | | | | |
| Attempt-first | F020, F021 | RLS, `POST /attempts/:id/submit` | A5, 1.5 | TS-25 |
| Number normalization | F022, F051 | `normalize.ts` | A4 | TS-12 |
| Verdicts and key mapping | F025-027 | `handoff-score.v2`, `scoring_key_items` | B4 | TS-01 |
| Causal rules | F028, F029 | `lib/scoring/causal.ts` | B3 | TS-02, 03 |
| Acuity inversion | F030 | `causal.ts` | B3 | TS-04 |
| Quote check | F031, F032 | `quotes.ts` | B1 | TS-05 |
| Confidence | F033 | `confidence.ts` | B2 | TS-05 |
| Results display | F034-036 | `FeedbackList`, `DiagnosticCard` | B5 | TS-02 |
| **Pillar C: cohort and huddle** | | | | |
| Tiers and review | F066-069 | `confidence.ts`, `ReviewQueue` | B2, B5, B6 (S) | TS-05 |
| Signal A, CVI | F076-079 | `evaluate.ts` | E2 | TS-21 |
| Signal B, incidents | F070-074, F080, F081 | `incident_reports`, `evaluate.ts` | E1, E2 | TS-21, 23 |
| Watch and Alert | F082, F083, F091 | `evaluateUnitWarning` | E2 | TS-21, 23 |
| Privacy views | F087-090, N030 | `display.ts`, `DisciplinaryNotice` | E3, E5 | TS-22 |
| Banner and drill-down | F084-086 | `WarningBanner`, `AlertDrilldown` | E5 | TS-21 |
| Huddle | F093-099 | `POST /huddle-generate`, `HuddleEditor` | E6 | TS-24, 32 |
| Back-test | F100-107, N019, N020 | `scripts/backtest` | G1-G3 | TS-27 |
| **Pillar D: policy and Audit Chip** | | | | |
| Version filter | F055, F063 | `match_policy_chunks`, `approve_policy_version` | C1, C2 | TS-15, 16 |
| Hybrid search | F056 | `lib/retrieval.ts` | C2 | TS-15 |
| Silence gate | F057, N006 | `best_policy_cosine` | C2 | TS-17 |
| Two-pass check | F058, F059, N015 | `policy-answer.ts` | C3 | TS-18, 20 |
| Fast track | F060, N008 | `policy-answer.ts` | C6 (S) | TS-18 |
| Audit Chip and refusal | F061, F062 | `CitationChip`, `RefusalShield` | C4 | TS-15, 17 |
| **Synthetic FHIR and compliance** | | | | |
| Bundles and chart | F012-014, N022 | `synthea-to-chart.ts`, `chart_lines` | A1, A3 | TS-01 |
| SMART on FHIR | F120 | Deferred | D-2 | None |
| Roles and RLS | F002-004, N025 | SDD §12.4 | 1.5 | TS-25, 26 |
| Audit log | F113-115 | `audit_log`, trigger | 1.5, 1.7 | TS-31 |
| Synthetic labels | F007, F009, N041 | `SyntheticBanner` | 1.8 | TS-01 |
| Attestation | N022, N027 | `05b` §10 | 5.3 | Checklist |
| Rate limit | N026 | `lib/rate-limit.ts` | 1.7 | TS-31 |
| Benchmark | F108-111, N011-014 | `scripts/eval.ts` | C5 | TS-15-19 |

---

## 3. Defect log

| ID | Severity | Where | Finding | Status |
|---|---|---|---|---|
| AD-01 | High | SRS, tickets | Scoring the call transcript existed only inside an optional ticket. If cut, learners would get no call feedback and C3 would never be scored | Fixed |
| AD-02 | High | SDD vs `05a` | API returned `correct: true/false`, but `05a` defined three outcomes. Rapid Response couldn't be "not the seeded answer" | Fixed |
| AD-03 | High | SDD | Rate limiting counted audit rows, and one policy question writes several. Judges could hit the limit quickly | Fixed |
| AD-04 | High | SRS, `CLAUDE.md` | `CLAUDE.md` locked the certainty values, but SRS §3 omitted them. After ticket 1.3, Claude couldn't add them | Fixed |
| AD-05 | High | SRS vs `06a` | Chunks of 300-500 tokens are impossible, since mock policy sections are about 15-80 tokens. A strict test would fail | Fixed |
| AD-06 | High | SRS, `06b` | The package promises judge logins, but no requirement or ticket created them. Self-signup is off | Fixed |
| AD-07 | High | SRS | "Publish to Unit" had no destination, so the macro-loop stopped at a database row | Fixed |
| AD-08 | Medium | `05a` vs schema | Call items lacked required fields such as `aacn_code` and `cue_family`, so seeding would fail | Fixed |
| AD-09 | Medium | SDD | The review queue had no read route | Fixed |
| AD-10 | Medium | Tickets | Several tickets excluded files they must change. D7 lacked a dependency on D5, and hand-off voice had no owner | Fixed |
| AD-11 | Medium | `CLAUDE.md` vs tickets | Spikes were marked parallel while `CLAUDE.md` banned parallel work before 1.7. Module B wasn't marked parallel despite the plan | Fixed |
| AD-12 | Medium | Blueprint | Context7 install, LSP, `.worktreeinclude`, `.gitignore` entries, plan-context clearing, `/context`, `/usage`, and module-end review were missing | Fixed |
| AD-13 | Medium | SDD | Judge or tester attempts could change the demo Alert | Fixed |
| AD-20 | Medium | SRS | "Missed critical items first" from the Engineering Docs was dropped | Fixed |
| AD-14 | Low | `05a`, `05b`, `06a`, SDD | Stale version references | Fixed |
| AD-15 | Low | `02a` | Judging table claimed "policy upload", which is out of scope | Fixed |
| AD-16 | Low | SRS vs SDD | "Four states" didn't mention `DEBRIEF` | Fixed |
| AD-17 | Low | Tickets | Hack2skill activity, Thursday sessions, NH4H watch-only date, and Google Doc cleanup were dropped | Fixed |
| AD-18 | Low | Tickets | N027 was Must, but sat only on an optional ticket | Fixed |
| AD-19 | Low | `05b` | Example used "4 West", which would fail unit lookup | Fixed |
| AD-21 | Low | `06a` | K and S key items lacked some database fields | Fixed |
| AD-22 | Low | `06a` | New behavior had no test scenarios | Fixed |

---

## 4. Blueprint compliance

| Blueprint rule | Status | Where |
|---|---|---|
| Root `CLAUDE.md` is short | Met | 93 lines |
| Commands first, single test file | Met | §1 |
| Read state and spec first | Met | §2 |
| Mandatory 4-step loop | Met | §4 |
| Sequential vs. parallel gate | Met | §5, ticket Run column |
| No invented contracts | Met | §2 |
| Library grounding through Context7 | Met | §4, ticket 1.3 |
| LSP plugin | Met | Ticket 1.3 |
| Path-scoped rules | Met | `.claude/rules/` |
| `/handoff` skill with 6 sections | Met | `.claude/skills/handoff/` |
| Haiku exploration subagent | Met | `.claude/agents/explorer.md` |
| Deterministic hooks and deny rules | Met | `.claude/settings.json` |
| Cache TTL settings | Met, unconfirmed | Confirm in ticket 1.3 |
| Failing test before bug fix | Met | §7, Build Phase 4 |
| 2-turn rule, `/rewind` | Met | §7 |
| One module per session | Met | §7 |
| Worktree handoff filenames | Met | §5, skill |
| Living phase tracker | Met, adapted | 17 days, not 18 |
| Phase 0 spec interview | Adapted | Replaced by Artifacts 1-6 and spikes |
| `/init` generation | Not used on purpose | `CLAUDE.md` is already written. Rerunning could overwrite guardrails |
| claude.ai Template 1 | Not used on purpose | Your repo work runs in Claude Code |
| Stated November 2026 plan terms | Not relied on | Check your own plan limits |

---

## 5. Dropped insight review

| Insight | Outcome |
|---|---|
| Student, not FNP | Applied through Artifacts 2-7. Old Drive docs D2-D4 still say FNP |
| Challenge 01 requirements | Excluded |
| 3-minute video and clinical intro | Kept as a student perspective |
| "Autopilot and flight simulator" line | Kept in Q&A |
| Metrics strip | Kept as S |
| Section 8 retitle | Kept in `06b` §6 |
| Publishing the Google Site | Excluded. You told Gemini not to touch it, and judges get the app URL |
| Lasater rubric | Excluded on purpose, to keep one rubric |
| `learner_skill_snapshots`, `competency_frameworks` | Tables exist, with no Nov 20 feature |
| "Last 5 attempts" home view | Kept as `RecentAttempts`, no separate requirement |
| Bridge for Billions, MIT Solve | Watch only |
| Build with AI, Devpost | Excluded for now, since those were unverified leads |
| Medical assistant as validator | Excluded |
| $5.19M, "24-hour deployment", market size figures | Excluded |

---

## 6. Open risks

| ID | Risk | Severity | Owner | Action |
|---|---|---|---|---|
| R-1 | No licensed clinical review. Includes the 40 mEq IV potassium order, fluid boluses, route choices, NEWS2 use | **High** | Sim | Keep the label. Seek a reviewer after Nov 20 |
| R-2 | 69 tickets average about 75 minutes each, with no slack for vendor problems | **High** | Sim | Cut S and C tickets at the gates. Keep the voice fallback |
| R-3 | Only `deterioration_recognition` has critical Bed 12 cues, so Signal A can't fire for other families | Medium | Sim | State it in limitations. Beds 7 and 21 don't change this much |
| R-4 | 0.72 and 0.88 are untested on real embeddings | Medium | Sim | Report wrong refusals. Follow the change rule |
| R-5 | Vendor details are unconfirmed | Medium | Sim | Phase 0 spikes |
| R-6 | Challenge 06 is a partial fit. A training tool may seem a stretch for "early warning" | Medium | Sim | Lead with the warning. Check Population Health statements 04, 05, 07, 08 and Wellbeing 10 at registration |
| R-7 | Right of first refusal's duration is unconfirmed | Medium | Sim | Read the full terms before registering |
| R-8 | Old Drive documents contain false FNP claims and bad statistics | Medium | Sim | Don't share them. Clean up or archive |

---

## 7. Replacement blocks

All blocks below are already applied to the delivered files. They're here so each change can be reviewed.

### AD-01: Add Must requirement and ticket for scoring the call

**File:** `03_SRS.md`

Find:

````text
| REQ-FUNC-125 | The seeded demo unit evaluates warnings at a fixed configured date, so the demo Alert stays reproducible throughout judging. The UI labels that date. | M | T |
````

Replace with:

````text
| REQ-FUNC-125 | The seeded demo unit evaluates warnings at a fixed configured date, so the demo Alert stays reproducible throughout judging. The UI labels that date. | M | T |
| REQ-FUNC-126 | At call end, the call transcript is scored with the same engine against the `escalation_call` key items C1-C3, and results appear on the attempt results page. | M | T |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| [ ] | D9 | Call key scoring and read-back (S) | F052 | `lib/scoring.ts` | B4, D8 | SEQ | `pnpm vitest run tests/unit/readback.test.ts` |
````

Replace with:

````text
| [ ] | D9 | Call key scoring C1-C3 and call results | F126 | `lib/scoring.ts`, `app/api/attempts/[id]/call/end/` | B4, D4 | SEQ | `pnpm vitest run tests/unit/call-score.test.ts` |
| [ ] | D10 | Read-back scoring C4 (S) | F052 | `lib/scoring.ts` | D8, D9 | SEQ | `pnpm vitest run tests/unit/readback.test.ts` |
````

### AD-02: Three route outcomes

**File:** `03_SRS.md`

Find:

````text
| REQ-FUNC-039 | Route correctness is decided by `lib/rules.ts` from `escalation_rules` with no LLM, and returns the cited policy chunk. | M | T |
````

Replace with:

````text
| REQ-FUNC-039 | Route result is decided by `lib/rules.ts` from `escalation_rules` with no LLM. It returns `correct`, `alternate`, or `incorrect`, plus the cited policy chunk. `correct` and `alternate` open the call. `incorrect` requires a new choice. | M | T |
````

**File:** `04_SDD_and_Architecture.md`

Find:

````text
type DecisionRes = {
  correct: boolean;

````

Replace with:

````text
type DecisionRes = {
  result: 'correct'|'alternate'|'incorrect';
  callOpens: boolean;

````

**File:** `04_SDD_and_Architecture.md`

Find:

````text
  correct_option_id text not null check (correct_option_id in ('hospitalist','rrt','routine')),

````

Replace with:

````text
  correct_option_id text not null check (correct_option_id in ('hospitalist','rrt','routine')),
  alternate_option_ids text[] not null default '{}',

````

**File:** `06a_Synthetic_Scenarios_and_Policies.md`

Find:

````text
| Scenario | `correct_option_id` | Policy citation |
|---|---|---|
| Bed 12 | `hospitalist` | POL-ESC-007 §2 |
| Bed 7 | `hospitalist` | POL-ESC-007 §2 and POL-LAB-009 §5 |
| Bed 21 | `rrt` | POL-ESC-007 §3 |
````

Replace with:

````text
| Scenario | `correct_option_id` | `alternate_option_ids` | Policy citation |
|---|---|---|---|
| Bed 12 | `hospitalist` | `rrt` | POL-ESC-007 §2 |
| Bed 7 | `hospitalist` | `rrt` | POL-ESC-007 §2 and POL-LAB-009 §5 |
| Bed 21 | `rrt` | `hospitalist` | POL-ESC-007 §3 |

`routine` is `incorrect` in all three scenarios.
````

### AD-03: Rate limit per user action

**File:** `03_SRS.md`

Find:

````text
| REQ-NONFUNC-026 | LLM and voice requests are limited to 60 per user per hour. | M | T |
````

Replace with:

````text
| REQ-NONFUNC-026 | User actions that call a model or voice service are limited to 60 per user per hour. One user action counts once, however many model calls it makes. | M | T |
````

**File:** `04_SDD_and_Architecture.md`

Find:

````text
**Rate limit.** `lib/rate-limit.ts` counts the user's `audit_log` rows in the last hour. Voice token grants are logged with `flow = 'voice_token'`. Over 60 returns `rate_limited`.
````

Replace with:

````text
**Rate limit.** Each user action gets one `request_id`, shared by all its audit rows. `lib/rate-limit.ts` counts distinct `request_id` values for the user in the last hour, because one policy question can write several rows. Voice token grants are logged with `flow = 'voice_token'`. Over 60 returns `rate_limited`.
````

**File:** `04_SDD_and_Architecture.md`

Find:

````text
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  flow text not null,

````

Replace with:

````text
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null default gen_random_uuid(),
  actor_id uuid,
  flow text not null,

````

### AD-04: Add missing constants before the lock

**File:** `03_SRS.md`

Find:

````text
| `FEED_STALE_DAYS` | 14 |
````

Replace with:

````text
| `FEED_STALE_DAYS` | 14 |
| `CERTAINTY_MAP` | high 1.0, medium 0.7, low 0.4 |
| `HUDDLE_MAX_WORDS` | 110 |
| `CHUNK_MAX_TOKENS` | 500 |
| `STT_FALLBACK_SEC` | 3 |
| `STABILIZE_RAMP_SEC` | 10 |
````

### AD-05: Replace an impossible chunk size

**File:** `03_SRS.md`

Find:

````text
| REQ-FUNC-064 | Policies are chunked on Markdown headers at about 300-500 tokens, storing `section_path`, `char_start`, `char_end`. | M | T |
````

Replace with:

````text
| REQ-FUNC-064 | Policies are chunked on Markdown headers, one chunk per leaf section, up to 500 tokens, storing `section_path`, `char_start`, `char_end`. Header-only sections join their first child. | M | T |
````

**File:** `04_SDD_and_Architecture.md`

Find:

````text
Chunking (`scripts/import-policies.ts`): split on Markdown headers, target 300-500 tokens, keep `section_path`, `char_start`, and `char_end`.
````

Replace with:

````text
Chunking (`scripts/import-policies.ts`): split on Markdown headers, one chunk per leaf section, up to 500 tokens, keep `section_path`, `char_start`, and `char_end`. The short mock policies produce about 30 chunks.
````

**File:** `05b_AI_Safety_and_Data_Governance.md`

Find:

````text
| Target size | 300-500 tokens |
| Large sections | Split at paragraph breaks, keeping the same `section_path` |
| Small sections | Merge only with the next section under the same parent header |
````

Replace with:

````text
| Size | One chunk per leaf section, up to 500 tokens |
| Large sections | Split at paragraph breaks, keeping the same `section_path` |
| Header-only sections | Join their first child |
````

### AD-06: Judge logins

**File:** `03_SRS.md`

Find:

````text
| REQ-FUNC-005 | Seed scripts create one educator, one admin, and 12 synthetic learners for 4-West, with labeled demo logins. | M | D |
````

Replace with:

````text
| REQ-FUNC-005 | Seed scripts create one educator, one admin, 12 synthetic learners for 4-West, and 6 for 3 North, with labeled demo logins. They also create 5 judge learner logins and 1 judge educator login, whose attempts never enter warning calculations. | M | D |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| [ ] | 3.1 | Full demo seed, including §7 of `06a` | F117 |
````

Replace with:

````text
| [ ] | 3.1 | Full demo seed with judge logins, including §7 of `06a` | F005, F117 |
````

### AD-07: Show published huddles

**File:** `03_SRS.md`

Find:

````text
| REQ-FUNC-098 | Only an educator action, Approve & Publish to Unit, changes status to `approved_published`. | M | T |
````

Replace with:

````text
| REQ-FUNC-098 | Only an educator action, Approve & Publish to Unit, changes status to `approved_published`. Published huddles appear on `/learn` for that unit's learners and on the educator dashboard. | M | T |
````

**File:** `PROJECT_STATE.md`

Find:

````text
`lib/huddle.ts`, `prompts/huddle-generator.v1.md`, `app/api/educator/huddle*/`, `components/educator/HuddleEditor.tsx` |
````

Replace with:

````text
`lib/huddle.ts`, `prompts/huddle-generator.v1.md`, `app/api/educator/huddle*/`, `components/educator/HuddleEditor.tsx`, `components/learner/PublishedHuddle.tsx`, `app/(learner)/learn/page.tsx` |
````

### AD-08: Complete the call key

**File:** `05a_Clinical_Validation_Protocol.md`

Find:

````text
Route choice is scored separately by `lib/rules.ts`, with no model involved.
````

Replace with:

````text
| ID | AACN scored | AACN shown | CEX domain | Line | Cue family | Keywords |
|---|---|---|---|---|---|---|
| C1 | 2.2 | 2.2 | communication | #14 | `deterioration_recognition` | potassium, k, 3.1 |
| C2 | 2.2 | 2.2 | communication | #10 | `deterioration_recognition` | blood pressure, bp, systolic, pressure |
| C3 | 5.2c | 5.2 | clinical_judgment | #10 | `deterioration_recognition` | recommend, need, come, see, orders |
| C4 | 2.6b | 2.2 | communication | None | `medication_safety` | potassium, bolus, ecg |

Route choice is scored separately by `lib/rules.ts`, with no model involved.
````

**File:** `05a_Clinical_Validation_Protocol.md`

Find:

````text
| Activate Rapid Response Team | Not the seeded answer | Cites the policy; call still opens, since the learner shouldn't lose the rehearsal |
````

Replace with:

````text
| Activate Rapid Response Team | `alternate`: not the seeded answer | Cites the policy; call still opens, since the learner shouldn't lose the rehearsal |
````

### AD-09: Add review queue read route

**File:** `04_SDD_and_Architecture.md`

Find:

````text
| `POST /api/educator/reviews` | Educator | None | REQ-FUNC-069 |
````

Replace with:

````text
| `GET /api/educator/reviews?unitId=` | Educator | None | REQ-FUNC-068 |
| `POST /api/educator/reviews` | Educator | None | REQ-FUNC-069 |
````

### AD-10: Fix ticket boundaries and dependencies

**File:** `PROJECT_STATE.md`

Find:

````text
| F011, F012, F014 | `app/(learner)/learn/`, `components/chart/` |
````

Replace with:

````text
| F011, F012, F014 | `app/(learner)/learn/`, `app/api/scenarios/`, `components/chart/` |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| F034, F035, F036, F067 | `app/(learner)/learn/attempts/`, `components/results/` |
````

Replace with:

````text
| F034, F035, F036, F067 | `app/(learner)/learn/attempts/`, `app/api/attempts/[id]/results/`, `components/results/` |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| F041, F124 | `lib/escalation/cues.ts` |
````

Replace with:

````text
| F041, F124 | `lib/escalation/cues.ts`, `app/api/attempts/route.ts` |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| [ ] | D6 | Token route, Deepgram stream, fallbacks |
````

Replace with:

````text
| [ ] | D6 | Token route, Deepgram stream, fallbacks, voice input on the hand-off screen |
````

**File:** `PROJECT_STATE.md`

Find:

````text
`app/(learner)/learn/attempts/[id]/call/` | D3, D6 |
````

Replace with:

````text
`app/(learner)/learn/attempts/[id]/call/` | D3, D5, D6 |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| F054, F061, F062 | `app/(learner)/policy/`, `components/policy/` |
````

Replace with:

````text
| F054, F061, F062 | `app/(learner)/policy/`, `components/policy/`, link from `app/(learner)/learn/scenarios/` |
````

### AD-11: Align parallel rules

**File:** `CLAUDE.md`

Find:

````text
**Parallel:** only after ticket 1.7, only for tickets marked `PAR` in `PROJECT_STATE.md`, and only with zero overlapping files.
````

Replace with:

````text
**Parallel:** only for tickets marked `PAR` in `PROJECT_STATE.md`, and only with zero overlapping files. Apart from the isolated `spikes/` scripts in Build Phase 0, nothing runs in parallel before ticket 1.7 is done.
````

**File:** `PROJECT_STATE.md`

Find:

````text
Modules B and C share no files, so they may run in parallel. Module E starts after Module B's verdict types are committed.
````

Replace with:

````text
B1-B5 and C1-C4 share no files, so they may run in parallel in two worktrees, as group PAR-BC. Module E starts after Module B's verdict types are committed.
````

**File:** `PROJECT_STATE.md`

Find:

````text
| `lib/scoring/quotes.ts` | A4 | SEQ |
````

Replace with:

````text
| `lib/scoring/quotes.ts` | A4 | PAR-BC |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| `lib/confidence.ts` | B1 | SEQ |
````

Replace with:

````text
| `lib/confidence.ts` | B1 | PAR-BC |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| `lib/scoring/causal.ts` | B1 | SEQ |
````

Replace with:

````text
| `lib/scoring/causal.ts` | B1 | PAR-BC |
````

**File:** `PROJECT_STATE.md`

Find:

````text
`app/api/attempts/[id]/submit/` | B2, B3 | SEQ |
````

Replace with:

````text
`app/api/attempts/[id]/submit/` | B2, B3 | PAR-BC |
````

**File:** `PROJECT_STATE.md`

Find:

````text
`components/results/` | B4 | SEQ |
````

Replace with:

````text
`components/results/` | B4 | PAR-BC |
````

### AD-12: Add missing blueprint setup

**File:** `PROJECT_STATE.md`

Find:

````text
| [ ] | 1.3 | Install `.claude/` setup, then confirm constant lock | N036 | `.claude/` | 1.2 | SEQ | Try an edit to `constants.ts`; it's denied |
````

Replace with:

````text
| [ ] | 1.3 | Install `.claude/` setup, Context7, TypeScript LSP plugin, `.worktreeinclude`, and `.gitignore` entries for `.claude/worktrees/` and `CLAUDE.local.md`; confirm constant lock | N036 | `.claude/`, `.worktreeinclude`, `.gitignore` | 1.2 | SEQ | Try an edit to `constants.ts`; it's denied. `/context` shows Context7 and LSP |
````

**File:** `CLAUDE.md`

Find:

````text
- Don't toggle MCP servers mid-task. Use `/btw` for side questions.
````

Replace with:

````text
- Don't toggle MCP servers mid-task. Use `/btw` for side questions. Use `/rewind`, not `/compact`, to leave a bad path.
- Approve plans with planning context cleared. Check `/context` and `/usage` daily.
- End each module with a subagent review against the spec (skip style), then `/handoff` and `/clear`.
````

### AD-13: Keep practice out of the demo Alert

**File:** `04_SDD_and_Architecture.md`

Find:

````text
`lib/warning/load.ts` builds inputs from the database for a unit. `asOf` is `DEMO_AS_OF` for units with `is_demo = true`, and the current time otherwise.
````

Replace with:

````text
`lib/warning/load.ts` builds inputs from the database for a unit. `asOf` is `DEMO_AS_OF` for units with `is_demo = true`, and the current time otherwise. For demo units, it reads only attempts with `is_synthetic_seed = true`, so judge and tester practice can't change the Alert.
````

### AD-14: Remove stale version references

**File:** `05a_Clinical_Validation_Protocol.md`

Find:

````text
Implements `03_SRS.md` v1.1 and `04_SDD_and_Architecture.md` v1.1.
````

Replace with:

````text
Implements the current `03_SRS.md` and `04_SDD_and_Architecture.md`.
````

**File:** `05b_AI_Safety_and_Data_Governance.md`

Find:

````text
Implements `03_SRS.md` v1.1 and `04_SDD_and_Architecture.md` v1.1.
````

Replace with:

````text
Implements the current `03_SRS.md` and `04_SDD_and_Architecture.md`.
````

**File:** `06a_Synthetic_Scenarios_and_Policies.md`

Find:

````text
Implements `03_SRS.md` v1.1, `04_SDD_and_Architecture.md` v1.1, and `05a_Clinical_Validation_Protocol.md`.
````

Replace with:

````text
Implements the current `03_SRS.md`, `04_SDD_and_Architecture.md`, and `05a_Clinical_Validation_Protocol.md`.
````

**File:** `04_SDD_and_Architecture.md`

Find:

````text
Implements `03_SRS.md` v1.1.
````

Replace with:

````text
Implements the current `03_SRS.md`.
````

### AD-15: Fix proposal wording

**File:** `02a_Proposal_and_Action_Plan.md`

Find:

````text
| Scalability and deployment readiness | Synthetic charts, policy upload, FHIR structure |
````

Replace with:

````text
| Scalability and deployment readiness | Synthetic charts, scripted policy import, FHIR structure |
````

### AD-16: Name the terminal state

**File:** `03_SRS.md`

Find:

````text
| REQ-FUNC-040 | A pure, tested XState machine controls four states: `CALL_CONNECTED_BASELINE`, `HESITATION_DECOMPENSATING`, `STABILIZING_VERIFIED`, `CRITICAL_ALARM_STATE`. | M | T |
````

Replace with:

````text
| REQ-FUNC-040 | A pure, tested XState machine controls four clinical states: `CALL_CONNECTED_BASELINE`, `HESITATION_DECOMPENSATING`, `STABILIZING_VERIFIED`, `CRITICAL_ALARM_STATE`, plus a terminal `DEBRIEF` state. | M | T |
````

### AD-17: Add dropped actions

**File:** `PROJECT_STATE.md`

Find:

````text
| [ ] | Nov 12-13 | Student reads Bed 12 for language and clarity |
````

Replace with:

````text
| [ ] | Weekly | Stay active on Hack2skill channels and checkpoints; watch Thursday sessions or recordings |
| [ ] | Nov 12 | Watch the NH4H Pitch-A-Thon; review Future Health post-win terms only if selected |
| [ ] | Before reuse | Clean the Google Doc: remove old deadlines, restore MERIT values, replace "FNP" wording. Don't link old Drive docs to judges |
| [ ] | Nov 12-13 | Student reads Bed 12 for language and clarity |
````

### AD-18: Move a Must requirement off an optional ticket

**File:** `PROJECT_STATE.md`

Find:

````text
| F006, F119, N027 |
````

Replace with:

````text
| F006, F119 |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| N022, N041 | `docs/` by Sim |
````

Replace with:

````text
| N022, N027, N041 | `docs/` by Sim |
````

### AD-19: Use the canonical unit name

**File:** `05b_AI_Safety_and_Data_Governance.md`

Find:

````text
units: ["4 West Med-Surg"]
````

Replace with:

````text
units: ["4-West Med-Surg"]
````

**File:** `05b_AI_Safety_and_Data_Governance.md`

Find:

````text
v3.0, APPROVED, Superseded_By: NULL |
| Effective date and scope | `policy_versions` | Effective 2026-03-01, 4 West Med-Surg |
````

Replace with:

````text
v3.0, APPROVED, Superseded_By: NULL |
| Effective date and scope | `policy_versions` | Effective 2026-03-01, 4-West Med-Surg |
````

### AD-20: Restore critical-first ordering

**File:** `03_SRS.md`

Find:

````text
| REQ-FUNC-035 | The results page shows the top two diagnostic cards first and at most three Handoff CEX comments. | M | D |
````

Replace with:

````text
| REQ-FUNC-035 | The results page lists missed critical items first, shows the top two diagnostic cards up front, and shows at most three Handoff CEX comments. | M | D |
````

### AD-21: Define K and S key fields

**File:** `06a_Synthetic_Scenarios_and_Policies.md`

Find:

````text
### 3.3 Live cues and script
````

Replace with:

````text
Every K and S item also needs the `05a` §2.1 fields. Use the AACN and CEX codes for its NCJMM step from manifest §3.2, assign the cue family `deterioration_recognition` unless the item is about medication (K6: `medication_safety`), and write keywords when the ticket is built.

### 3.3 Live cues and script
````

### AD-22: Add test scenarios

**File:** `06a_Synthetic_Scenarios_and_Policies.md`

Find:

````text
| TS-29 | Bed 21 hospitalist route | Not the seeded answer (Could) |
````

Replace with:

````text
| TS-29 | Bed 21 hospitalist route | Not the seeded answer (Could) |
| TS-30 | End a Bed 12 call | C1-C3 scored; shown on results |
| TS-31 | One policy question | Rate limit counts one action |
| TS-32 | Approve a huddle, then open `/learn` | Huddle visible to that unit |
| TS-33 | Judge login practice on 4-West | Demo Alert unchanged |
````

**File:** `PROJECT_STATE.md`

Find:

````text
| [ ] | 3.2 | End-to-end loop: TS-01 to TS-29, except S and C items not built |
````

Replace with:

````text
| [ ] | 3.2 | End-to-end loop: TS-01 to TS-33, except S and C items not built |
````


---

## Appendix A: requirement traceability

| Req | Pri | SDD | Ticket | `06a` test |
|---|---|---|---|---|
| REQ-FUNC-001 | M | §3, §5.1, §12.4 | 1.6 | Ticket verify command |
| REQ-FUNC-002 | M | §3, §5.1, §12.4 | 1.5 | Ticket verify command |
| REQ-FUNC-003 | M | §3, §5.1, §12.4 | 1.5 | Ticket verify command |
| REQ-FUNC-004 | M | §3, §5.1, §12.4 | 1.5 | TS-26 |
| REQ-FUNC-005 | M | §3, §5.1, §12.4 | A2, 3.1 | TS-33 |
| REQ-FUNC-006 | S | §3, §5.1, §12.4 | 3.3 | Ticket verify command |
| REQ-FUNC-007 | M | §3, §5.1, §12.4 | 1.8 | Ticket verify command |
| REQ-FUNC-008 | M | §3, §5.1, §12.4 | 1.6 | Ticket verify command |
| REQ-FUNC-009 | M | §3, §5.1, §12.4 | 1.8 | Ticket verify command |
| REQ-FUNC-010 | M | §3, §12.2 | A2 | Ticket verify command |
| REQ-FUNC-011 | M | §3, §12.2 | A3 | TS-01 |
| REQ-FUNC-012 | M | §3, §12.2 | A3 | Ticket verify command |
| REQ-FUNC-013 | M | §3, §12.2 | A1 | Ticket verify command |
| REQ-FUNC-014 | S | §3, §12.2 | A3 | Ticket verify command |
| REQ-FUNC-015 | S | §3, §12.2 | 3.5 | TS-28 |
| REQ-FUNC-016 | C | §3, §12.2 | 3.6 | TS-29 |
| REQ-FUNC-017 | M | §3, §12.2 | 1.4, A1 | Ticket verify command |
| REQ-FUNC-018 | M | §3, §5.2, §6.6, §7.1 | A5 | Ticket verify command |
| REQ-FUNC-019 | M | §3, §5.2, §6.6, §7.1 | A5 | Ticket verify command |
| REQ-FUNC-020 | M | §3, §5.2, §6.6, §7.1 | A5 | TS-25 |
| REQ-FUNC-021 | M | §3, §5.2, §6.6, §7.1 | A5 | Ticket verify command |
| REQ-FUNC-022 | M | §3, §5.2, §6.6, §7.1 | A4 | TS-12 |
| REQ-FUNC-023 | M | §3, §5.2, §6.6, §7.1 | A5 | Ticket verify command |
| REQ-FUNC-024 | M | §3, §5.2, §6.6, §7.1 | A5 | Ticket verify command |
| REQ-FUNC-025 | M | §5.3, §7 | 0.2, B4 | Ticket verify command |
| REQ-FUNC-026 | M | §5.3, §7 | B4 | Ticket verify command |
| REQ-FUNC-027 | M | §5.3, §7 | B4 | Ticket verify command |
| REQ-FUNC-028 | M | §5.3, §7 | B3 | TS-02 |
| REQ-FUNC-029 | M | §5.3, §7 | B3 | TS-03 |
| REQ-FUNC-030 | M | §5.3, §7 | B3 | TS-04 |
| REQ-FUNC-031 | M | §5.3, §7 | B1 | Ticket verify command |
| REQ-FUNC-032 | M | §5.3, §7 | B1 | TS-05 |
| REQ-FUNC-033 | M | §5.3, §7 | B2 | Ticket verify command |
| REQ-FUNC-034 | M | §5.3, §7 | B5 | Ticket verify command |
| REQ-FUNC-035 | M | §5.3, §7 | B5 | Ticket verify command |
| REQ-FUNC-036 | M | §5.3, §7 | B5 | TS-02 |
| REQ-FUNC-037 | M | §5.3, §7 | A5 | Ticket verify command |
| REQ-FUNC-038 | M | §5.4, §6 | D5 | Ticket verify command |
| REQ-FUNC-039 | M | §5.4, §6 | D5 | TS-06, 07, 08 |
| REQ-FUNC-040 | M | §5.4, §6 | D2 | Ticket verify command |
| REQ-FUNC-041 | M | §5.4, §6 | D3 | Ticket verify command |
| REQ-FUNC-042 | M | §5.4, §6 | D2 | TS-10 |
| REQ-FUNC-043 | M | §5.4, §6 | D2 | TS-09 |
| REQ-FUNC-044 | M | §5.4, §6 | D2 | TS-11 |
| REQ-FUNC-045 | M | §5.4, §6 | D1 | Ticket verify command |
| REQ-FUNC-046 | M | §5.4, §6 | D8 | Ticket verify command |
| REQ-FUNC-047 | M | §5.4, §6 | D7 | Ticket verify command |
| REQ-FUNC-048 | M | §5.4, §6 | D7 | Ticket verify command |
| REQ-FUNC-049 | M | §5.4, §6 | 0.4, D6 | Ticket verify command |
| REQ-FUNC-050 | M | §5.4, §6 | D6 | TS-13 |
| REQ-FUNC-051 | M | §5.4, §6 | A4 | TS-12 |
| REQ-FUNC-052 | S | §5.4, §6 | D10 | Ticket verify command |
| REQ-FUNC-053 | M | §5.4, §6 | D4 | Ticket verify command |
| REQ-FUNC-054 | M | §5.5, §8, §12.3 | C4 | Ticket verify command |
| REQ-FUNC-055 | M | §5.5, §8, §12.3 | C2 | TS-15 |
| REQ-FUNC-056 | M | §5.5, §8, §12.3 | 0.5, C2 | Ticket verify command |
| REQ-FUNC-057 | M | §5.5, §8, §12.3 | C2 | TS-17 |
| REQ-FUNC-058 | M | §5.5, §8, §12.3 | 0.3, C3 | Ticket verify command |
| REQ-FUNC-059 | M | §5.5, §8, §12.3 | 0.3, C3 | TS-20 |
| REQ-FUNC-060 | S | §5.5, §8, §12.3 | C6 | TS-18 |
| REQ-FUNC-061 | M | §5.5, §8, §12.3 | C4 | TS-15 |
| REQ-FUNC-062 | M | §5.5, §8, §12.3 | C4 | TS-17 |
| REQ-FUNC-063 | M | §5.5, §8, §12.3 | C1 | Ticket verify command |
| REQ-FUNC-064 | M | §5.5, §8, §12.3 | C1 | Ticket verify command |
| REQ-FUNC-065 | M | §5.5, §8, §12.3 | C3 | Ticket verify command |
| REQ-FUNC-066 | M | §7.3, §7.4, §12.4 | B2 | Ticket verify command |
| REQ-FUNC-067 | M | §7.3, §7.4, §12.4 | B5 | Ticket verify command |
| REQ-FUNC-068 | S | §7.3, §7.4, §12.4 | B6 | Ticket verify command |
| REQ-FUNC-069 | S | §7.3, §7.4, §12.4 | B6 | Ticket verify command |
| REQ-FUNC-070 | M | §9, §12.2 | E1 | Ticket verify command |
| REQ-FUNC-071 | M | §9, §12.2 | E1 | Ticket verify command |
| REQ-FUNC-072 | M | §9, §12.2 | 1.4 | Ticket verify command |
| REQ-FUNC-073 | M | §9, §12.2 | E1 | Ticket verify command |
| REQ-FUNC-074 | M | §9, §12.2 | E1 | Ticket verify command |
| REQ-FUNC-075 | M | §5.6, §9 | E2 | Ticket verify command |
| REQ-FUNC-076 | M | §5.6, §9 | E2 | Ticket verify command |
| REQ-FUNC-077 | M | §5.6, §9 | E2 | Ticket verify command |
| REQ-FUNC-078 | M | §5.6, §9 | E2 | Ticket verify command |
| REQ-FUNC-079 | M | §5.6, §9 | E2 | TS-21 |
| REQ-FUNC-080 | M | §5.6, §9 | E2 | TS-21 |
| REQ-FUNC-081 | M | §5.6, §9 | E2 | Ticket verify command |
| REQ-FUNC-082 | M | §5.6, §9 | E2 | TS-21 |
| REQ-FUNC-083 | M | §5.6, §9 | E2 | TS-23 |
| REQ-FUNC-084 | M | §5.6, §9 | E5 | TS-21 |
| REQ-FUNC-085 | M | §5.6, §9 | E5 | Ticket verify command |
| REQ-FUNC-086 | M | §5.6, §9 | E5 | Ticket verify command |
| REQ-FUNC-087 | M | §5.6, §9 | E3 | TS-22 |
| REQ-FUNC-088 | M | §5.6, §9 | E3 | Ticket verify command |
| REQ-FUNC-089 | M | §5.6, §9 | E3 | Ticket verify command |
| REQ-FUNC-090 | M | §5.6, §9 | E5 | Ticket verify command |
| REQ-FUNC-091 | M | §5.6, §9 | E2 | Ticket verify command |
| REQ-FUNC-092 | S | §5.6, §9 | E7 | Ticket verify command |
| REQ-FUNC-093 | M | §5.6, §10 | E6 | Ticket verify command |
| REQ-FUNC-094 | M | §5.6, §10 | E6 | Ticket verify command |
| REQ-FUNC-095 | M | §5.6, §10 | E6 | TS-24 |
| REQ-FUNC-096 | M | §5.6, §10 | E6 | Ticket verify command |
| REQ-FUNC-097 | M | §5.6, §10 | E6 | TS-24 |
| REQ-FUNC-098 | M | §5.6, §10 | E6 | TS-24, 32 |
| REQ-FUNC-099 | M | §5.6, §10 | E6 | Ticket verify command |
| REQ-FUNC-100 | M | §11 | G1 | TS-27 |
| REQ-FUNC-101 | M | §11 | G1 | Ticket verify command |
| REQ-FUNC-102 | M | §11 | G2 | Ticket verify command |
| REQ-FUNC-103 | M | §11 | G1 | Ticket verify command |
| REQ-FUNC-104 | M | §11 | G2 | Ticket verify command |
| REQ-FUNC-105 | M | §11 | G3 | TS-27 |
| REQ-FUNC-106 | M | §11 | G3 | Ticket verify command |
| REQ-FUNC-107 | M | §11 | G3 | Ticket verify command |
| REQ-FUNC-108 | M | §15 | C5 | Ticket verify command |
| REQ-FUNC-109 | M | §15 | C5 | Ticket verify command |
| REQ-FUNC-110 | M | §15 | C5 | Ticket verify command |
| REQ-FUNC-111 | M | §15 | C5 | Ticket verify command |
| REQ-FUNC-112 | D | §15 | D-1 | Ticket verify command |
| REQ-FUNC-113 | M | §2, §12, §14 | 1.7 | Ticket verify command |
| REQ-FUNC-114 | M | §2, §12, §14 | 1.5 | Ticket verify command |
| REQ-FUNC-115 | M | §2, §12, §14 | 1.7 | Ticket verify command |
| REQ-FUNC-116 | M | §2, §12, §14 | 1.8 | Ticket verify command |
| REQ-FUNC-117 | M | §2, §12, §14 | A2, 3.1 | Ticket verify command |
| REQ-FUNC-118 | S | §2, §12, §14 | 3.4 | Ticket verify command |
| REQ-FUNC-119 | S | §2, §12, §14 | 3.3 | Ticket verify command |
| REQ-FUNC-120 | D | §2, §12, §14 | D-2 | Ticket verify command |
| REQ-FUNC-121 | D | §2, §12, §14 | D-3 | Ticket verify command |
| REQ-FUNC-122 | M | §6, §7, §9.3 | 0.6, D8 | Ticket verify command |
| REQ-FUNC-123 | M | §6, §7, §9.3 | D4 | TS-14 |
| REQ-FUNC-124 | M | §6, §7, §9.3 | D3 | Ticket verify command |
| REQ-FUNC-125 | M | §6, §7, §9.3 | E4 | TS-21, 33 |
| REQ-FUNC-126 | M | §6, §7, §9.3 | D9 | TS-30 |
| REQ-NONFUNC-001 | M | §6, §8, §15 | D6, 4.4 | Ticket verify command |
| REQ-NONFUNC-002 | S | §6, §8, §15 | 4.4 | Ticket verify command |
| REQ-NONFUNC-003 | M | §6, §8, §15 | 0.6, D8, 4.4 | Ticket verify command |
| REQ-NONFUNC-004 | M | §6, §8, §15 | D7 | Ticket verify command |
| REQ-NONFUNC-005 | M | §6, §8, §15 | B4, 4.4 | Ticket verify command |
| REQ-NONFUNC-006 | M | §6, §8, §15 | C2, 4.4 | Ticket verify command |
| REQ-NONFUNC-007 | M | §6, §8, §15 | C3, 4.4 | Ticket verify command |
| REQ-NONFUNC-008 | S | §6, §8, §15 | C6 | Ticket verify command |
| REQ-NONFUNC-009 | S | §6, §8, §15 | E2 | Ticket verify command |
| REQ-NONFUNC-010 | S | §6, §8, §15 | G3 | Ticket verify command |
| REQ-NONFUNC-011 | M | §8, §15 | C5 | TS-17 |
| REQ-NONFUNC-012 | M | §8, §15 | C5 | TS-15 |
| REQ-NONFUNC-013 | M | §8, §15 | C5 | Ticket verify command |
| REQ-NONFUNC-014 | M | §8, §15 | C5 | TS-05 |
| REQ-NONFUNC-015 | M | §8, §15 | C3, 4.2 | TS-20 |
| REQ-NONFUNC-016 | M | §6, §9 | E3 | Ticket verify command |
| REQ-NONFUNC-017 | M | §6, §9 | E3 | Ticket verify command |
| REQ-NONFUNC-018 | M | §6, §9 | E3 | Ticket verify command |
| REQ-NONFUNC-019 | M | §6, §9 | G3 | Ticket verify command |
| REQ-NONFUNC-020 | M | §6, §9 | G2 | Ticket verify command |
| REQ-NONFUNC-021 | M | §6, §9 | D2 | Ticket verify command |
| REQ-NONFUNC-022 | M | §7.5, §12, §13 | A1, 5.3 | Ticket verify command |
| REQ-NONFUNC-023 | M | §7.5, §12, §13 | 1.8 | Ticket verify command |
| REQ-NONFUNC-024 | M | §7.5, §12, §13 | 1.1, 5.2 | Ticket verify command |
| REQ-NONFUNC-025 | M | §7.5, §12, §13 | 1.5, 4.1 | Ticket verify command |
| REQ-NONFUNC-026 | M | §7.5, §12, §13 | 1.7 | TS-31 |
| REQ-NONFUNC-027 | M | §7.5, §12, §13 | 5.3 | Ticket verify command |
| REQ-NONFUNC-028 | M | §7.5, §12, §13 | 1.7, 5.2 | Ticket verify command |
| REQ-NONFUNC-029 | M | §7.5, §12, §13 | 1.7, 4.3 | TS-19 |
| REQ-NONFUNC-030 | M | §7.5, §12, §13 | E3 | Ticket verify command |
| REQ-NONFUNC-031 | S | §3, §6.5 | 5.1 | Ticket verify command |
| REQ-NONFUNC-032 | M | §3, §6.5 | D7 | Ticket verify command |
| REQ-NONFUNC-033 | M | §3, §6.5 | 0.7, 1.8 | Ticket verify command |
| REQ-NONFUNC-034 | M | §2, §14, §15 | 3.2 | Ticket verify command |
| REQ-NONFUNC-035 | M | §2, §14, §15 | D6, 4.2 | TS-13 |
| REQ-NONFUNC-036 | M | §2, §14, §15 | 0.1, 1.1, 1.3, 1.4 | Ticket verify command |
| REQ-NONFUNC-037 | M | §2, §14, §15 | 1.2 | Ticket verify command |
| REQ-NONFUNC-038 | S | §2, §14, §15 | 4.4 | Ticket verify command |
| REQ-NONFUNC-039 | M | §2, §14, §15 | 1.9 | Ticket verify command |
| REQ-NONFUNC-040 | M | §2, §14, §15 | 1.8 | Ticket verify command |
| REQ-NONFUNC-041 | M | §2, §14, §15 | 1.8, 5.3, 5.5 | Ticket verify command |
| REQ-NONFUNC-042 | M | §2, §14, §15 | 1.8, 5.4 | Ticket verify command |
