# 03_SRS.md: ShiftReady Software Requirements Specification

Version 1.7, Tuesday, November 3, 2026. Changes from v1.0 are listed in §11.
Inputs: `01_Master_Context_Manifest.md`, `01a_Manifest_Addendum_Gemini_and_Challenge06.md`, `02a_Proposal_and_Action_Plan.md`, `02b_Competition_and_IP_Brief.md`, and the seven project PDFs.
No outside research was used.

---

## 1. Introduction

### 1.1 Purpose

This document defines what the ShiftReady prototype must do for the Future Health Digital Innovation Challenge, Challenge 06 (due November 20, 2026). It's the source of requirement IDs for design, tickets, tests, and traceability.

### 1.2 Product scope

ShiftReady is a training simulator and workforce early warning tool. Learners rehearse hand-offs and deterioration calls on synthetic patients. Educators see explainable unit-level warnings and approve short huddles.

**In scope:** synthetic chart, hand-off practice and scoring, voice escalation, policy Q&A with refusal, synthetic incident signal, Unit Early Warning, huddle generator, back-test harness, audit logging.

**Out of scope:** real patient data, bedside use, EHR write-back, clinical decision support, employment decisions, environmental data, real policy upload, and geolocation below unit level.

### 1.3 Priority tiers

| Tier | Meaning |
|---|---|
| **M** Must | Required for Nov 20 |
| **S** Should | Built if time allows; submission can go without it |
| **C** Could | Only after all Should items |
| **D** Deferred | Specified for later; not built before Nov 20 |

### 1.4 Verification methods

**T** automated test, **D** demonstration on the deployed app, **I** inspection of code or documents, **E** evaluation script output.

### 1.5 Baseline conditions

- No code exists as of this document.
- Team: Simranpal Singh. A nursing student at Samuel Merritt University has been invited, not confirmed.
- No licensed clinical reviewer exists.
- Nothing here claims clinical validation.

### 1.6 Definitions

| Term | Meaning |
|---|---|
| Attempt | One learner run of a scenario |
| Chart line | Numbered fact in a synthetic chart |
| Critical cue | Scoring item with `critical = true` |
| Cue family | Shared category linking scoring items to incident reports (§6.4) |
| CVI | Cohort Vulnerability Index |
| Signal A | Simulation miss signal |
| Signal B | Synthetic incident report signal |
| Unit week | Monday through Sunday in the unit's time zone |

---

## 2. Users and personas

| Persona | System role | Goals | Can | Cannot |
|---|---|---|---|---|
| **BSN Student** | `learner` | Practice clinical judgment before floor rotations | Do scenarios, view own results, ask policy questions | See others' attempts, scoring keys before submit, or unit dashboards |
| **New-Grad RN (Maya)** | `learner` | Build hand-off and escalation confidence | Same as BSN Student | Same as BSN Student |
| **Nurse Educator (Dana)** | `educator` | Find unit gaps, act quickly, oversee AI output | View own unit's data, review items, approve huddles and policies | See other units, change scoring code, or use the tool for discipline |
| **Clinical Reviewer** | `clinical_reviewer` | Review content for clinical accuracy | View and sign off scenarios, orders, keys, transcripts | Edit learner data or be simulated by another role. **Role exists; no real person holds it** |
| **Admin (Sim)** | `admin` | Seed, run evaluations, maintain | Run scripts, read audit logs through service access | Use real patient data |
| **Dr. Patel** | AI actor | Simulated night hospitalist | Speak within guarded prompts | Change vitals, state, or scores |

Learner and educator accounts in the demo are synthetic, except voluntary tester accounts (REQ-FUNC-006).

---

## 3. System constants

All constants live in one typed config file. Changing a safety constant requires a test update and a changelog entry.

| Constant | Value |
|---|---|
| `CUE_CHECK_INTERVAL_MS` | 500 |
| `HESITATION_T_SEC` | 15 |
| `SILENCE_LIMIT_SEC` | 4.5 |
| `CRITICAL_T_SEC` | 30 |
| `CRITICAL_FLOOR_T_SEC` | 45 |
| `TAU_FUZZY_DEFAULT` | 0.86 |
| `TAU_FUZZY_NUMERIC` | 0.90 |
| `CONF_AUTO` | 0.92 |
| `CONF_REVIEW` | 0.70 |
| `CONF_WEIGHTS` | similarity 0.50, keyword coverage 0.30, model proxy 0.20 |
| `RRF_K` | 60 |
| `RETRIEVAL_TOP_N` | 6 |
| `SIM_GATE` | 0.72 |
| `SIM_FAST_TRACK` | 0.88 |
| `WEIGHT_CRITICAL` | 2.0 |
| `CVI_THRESHOLD` | 1.20 (fires when strictly above) |
| `CVI_WINDOW_DAYS` | 7 |
| `MIN_GROUP_SIZE` | 10 |
| `PERCENT_ROUNDING` | 5 |
| `INCIDENT_BASELINE_WEEKS` | 8 |
| `INCIDENT_SD_MULTIPLIER` | 2 |
| `INCIDENT_MIN_SD` | 1 |
| `INCIDENT_MIN_COUNT` | 2 |
| `ALERT_PAIRING_DAYS` | 7 |
| `ALERT_COOLDOWN_DAYS` | 7 |
| `RATE_LIMIT_PER_HOUR` | 60 |
| `FEED_STALE_DAYS` | 14 |
| `CALL_MAX_ACTIVE_SEC` | 120 |
| `CALL_MAX_WALL_SEC` | 300 |
| `CLOCK_SKEW_SEC` | 5 |
| `VOICE_TOKEN_TTL_SEC` | 30 |
| `VOICE_LEASE_SEC` | 60 |
| `VOICE_HEARTBEAT_SEC` | 20 |
| `ECHO_GUARD_MS` | 500 |
| `TTS_WATCHDOG_MS` | 20000 |
| `CERTAINTY_MAP` | high 1.0, medium 0.7, low 0.4 |
| `HUDDLE_MAX_WORDS` | 110 |
| `CHUNK_MAX_TOKENS` | 500 |
| `STT_FALLBACK_SEC` | 3 |

---

## 4. Functional requirements

### 4.1 Accounts, roles, notices

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-001 | Users sign in with email and password through Supabase Auth. Public self-signup is off. | M | T |
| REQ-FUNC-002 | The system enforces `learner`, `educator`, `clinical_reviewer`, `admin` through row-level security, not UI checks alone. | M | T |
| REQ-FUNC-003 | Learners can read only their own attempts and feedback. | M | T |
| REQ-FUNC-004 | Educators can read only data for their assigned unit. | M | T |
| REQ-FUNC-005 | Seed scripts create one educator, one admin, 12 synthetic learners for 4-West, and 6 for 3 North, with labeled demo logins. They also create 5 judge learner logins and 1 judge educator login, whose attempts never enter warning calculations. | M | D |
| REQ-FUNC-006 | Admin can create pseudonymous tester accounts that hold no real name. | S | D |
| REQ-FUNC-007 | Each screen shows "SYNTHETIC TRAINING PATIENT — NOT REAL PHI" where patient data appears, and a training-only notice in the footer. | M | T |
| REQ-FUNC-008 | First sign-in shows a notice: training only, don't enter real patient information, audio is sent to a speech provider and not stored by ShiftReady, and data handling. The user must accept before continuing. | M | D |
| REQ-FUNC-009 | Scenario and order content without reviewer sign-off shows "Not clinically reviewed". | M | T |

### 4.2 Scenarios and synthetic chart

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-010 | Learners see a list of active scenarios. Only approved scenarios appear. | M | D |
| REQ-FUNC-011 | The Bed 12 scenario is playable from start to finish. | M | D |
| REQ-FUNC-012 | The chart displays demographics, problems, scheduled and as-needed meds, allergies, vitals trends, resulted and pending labs, Morse Fall Scale, code status, preferred language. | M | D |
| REQ-FUNC-013 | Chart content displays as numbered lines #1-#20, and Line #8 and Line #14 match §6.2. | M | T |
| REQ-FUNC-014 | Each chart line with a FHIR source can show a provenance badge, such as "FHIR R4 Observation/obs-k-31 \| LOINC 2823-3". | S | D |
| REQ-FUNC-015 | A hyperkalemia scenario is playable. | S | D |
| REQ-FUNC-016 | A sepsis scenario is playable. | C | D |
| REQ-FUNC-017 | The scenario model supports additional patients without schema changes. | M | I |

### 4.3 Hand-off attempt

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-018 | A learner starts an attempt and enters a hand-off by voice or typing. | M | D |
| REQ-FUNC-019 | The learner can edit the transcript before submitting. | M | D |
| REQ-FUNC-020 | No key, hint, or feedback reaches the browser while `status` isn't `submitted` (attempt-first rule). | M | T |
| REQ-FUNC-021 | Submitting locks the attempt transcript. | M | T |
| REQ-FUNC-022 | Number normalization converts spoken forms ("three point one") to canonical values before scoring. | M | T |
| REQ-FUNC-023 | Raw audio isn't persisted by ShiftReady. | M | I |
| REQ-FUNC-024 | If voice fails, the learner can continue by typing without losing work. | M | D |

### 4.4 Cognitive scoring

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-025 | Scoring uses `prompts/handoff-score.v2.md` on claude-sonnet-5-5 with validated structured output, using only request settings that model supports (SDD §7.5). | M | I |
| REQ-FUNC-026 | Each item gets a verdict: `covered`, `partial`, `missed`, or `blocked_by_unrecognized_cue`, plus quote, one-line reason, and confidence. | M | T |
| REQ-FUNC-027 | Each key item maps to `ncjmm_step`, `cex_domain`, `aacn_code`, `sbar_section`, `critical`, `cue_family`, and optional `parent_cue_item_id`. | M | I |
| REQ-FUNC-028 | If a parent cue is missed, dependent items become `blocked_by_unrecognized_cue` and don't count as separate failures. | M | T |
| REQ-FUNC-029 | If a parent cue was said but follow-on analysis was missed, the UI shows "Cue Recognized, Analysis Omitted (NCJMM Step 2)". | M | T |
| REQ-FUNC-030 | Acuity inversion is flagged by deterministic code when an item with `urgency_class = routine` appears before an `urgent` item. `intro` items, such as patient identification, never trigger it. | M | T |
| REQ-FUNC-031 | Every quote passes two-step verification: normalized exact match, then sliding-window Levenshtein (window 0.8-1.2 of quote length) at `TAU_FUZZY_DEFAULT`, or `TAU_FUZZY_NUMERIC` for numbers. | M | T |
| REQ-FUNC-032 | An item whose quote fails verification becomes `missed` with `needs_review = true`. | M | T |
| REQ-FUNC-033 | Confidence is computed as C_item = 0.50·Similarity + 0.30·Keyword_Coverage + 0.20·Model_Certainty_Proxy, using the inputs in SDD §7.3. It's an uncalibrated routing heuristic. A `missed` item with no quote is capped at `standard_sample`, so it stays visible and sampled. | M | T |
| REQ-FUNC-034 | Results show plain counts, such as "9 of 11 Key Facts Covered \| 1 Critical Analysis Gap". Never pass or fail. | M | D |
| REQ-FUNC-035 | The results page lists missed critical items first, shows the top two diagnostic cards up front, and shows at most three Handoff CEX comments. | M | D |
| REQ-FUNC-036 | Clicking a feedback card highlights its chart line, and the reverse. | M | D |
| REQ-FUNC-037 | A learner can retry a scenario, and each retry is a new attempt. | M | D |

### 4.5 Escalation voice call

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-038 | The learner chooses one route: Notify On-Call Hospitalist, Activate Rapid Response Team, or Continue Routine Monitoring. | M | D |
| REQ-FUNC-039 | Route result comes from `lib/rules.ts` and `escalation_rules` with no LLM. It returns `accepted` or `incorrect`, plus the cited policy chunk. `accepted` opens the call and says the route isn't clinically reviewed. `incorrect` requires a new choice. | M | T |
| REQ-FUNC-040 | A pure, tested XState machine controls four clinical states: `CALL_CONNECTED_BASELINE`, `HESITATION_DECOMPENSATING`, `STABILIZING_VERIFIED`, `CRITICAL_ALARM_STATE`, plus a terminal `DEBRIEF` state. | M | T |
| REQ-FUNC-041 | The machine evaluates cues from finalized utterances every 500 ms. | M | T |
| REQ-FUNC-042 | The machine moves to hesitation at t ≥ 15 s if potassium or BP cues remain unspoken, or after 4.5 s of silence past t = 15 s, if not already stabilizing. | M | T |
| REQ-FUNC-043 | The machine moves to stabilizing when potassium and BP cues are both spoken by the tick at t = 30.0 s. Dr. Patel acknowledges and comes to the bedside. The recommendation cue is scored after the call. | M | T |
| REQ-FUNC-044 | The machine moves to critical at t ≥ 30 s if either cue remains unspoken. | M | T |
| REQ-FUNC-045 | Bed 12 vitals follow the canonical values in §4.5.1. Other scenarios follow their tables in `06a`. | M | T |
| REQ-FUNC-046 | Dr. Patel's replies come from claude-haiku-5-5, and state-specific lines are injected by the machine. The model can't set vitals or state, and never gives treatment orders, doses, or fluids. | M | T |
| REQ-FUNC-047 | The VitalsTicker updates by state and shows amber, flashing, blue, or crimson as defined. | M | D |
| REQ-FUNC-048 | The 880 Hz alarm plays only in `CRITICAL_ALARM_STATE`. A mute control is available, and color changes are matched with text. | M | T |
| REQ-FUNC-049 | Speech-to-text streams from the browser to Deepgram nova-3-medical using a short-lived token minted by the server, with chart-vocabulary boosting. The long-lived key never reaches the browser. | M | D |
| REQ-FUNC-050 | Browser speech recognition, then typed input, act as fallbacks, and a call can finish on either. | M | D |
| REQ-FUNC-051 | Finalized transcripts pass through number normalization, so a transcription variation of a correct value doesn't trigger a penalty. | M | T |
| REQ-FUNC-052 | In the stabilizing state, Dr. Patel asks the learner to repeat back the plan, and that's scored against the `READBACK` key item. | S | T |
| REQ-FUNC-053 | Ending a call saves transcript, state history, timings, and route. | M | T |

#### 4.5.1 Canonical state table

| State | Trigger | BP | HR / rhythm | RR | SpO₂ | NEWS2 | Display |
|---|---|---|---|---|---|---|---|
| `CALL_CONNECTED_BASELINE` | 0 ≤ t < 15 s | 90/58, then 88/54 at 10 s | 108, sinus tachycardia | 22 | 94% | 7 | Amber, 440 Hz beep |
| `HESITATION_DECOMPENSATING` | Per REQ-FUNC-042 | 84/50 | 122, multifocal PVCs | 26 | 92% | 10 | Flashing amber to red |
| `STABILIZING_VERIFIED` | Per REQ-FUNC-043 | Holds values at entry | Holds | Holds | Holds | As at entry | Blue, "Help on the way", alarms silenced |
| `CRITICAL_ALARM_STATE` | Per REQ-FUNC-044 | 74/42, 68/38 by 45 s | 136, unstable VT | 30 | 89% | 12 | Crimson, 880 Hz alarm |

NEWS2 values are computed by code from the vitals shown, assuming room air, alert, and normal temperature. They need licensed review. Vitals hold after escalation is acknowledged, because no treatment has been given, so the simulation never shows improvement as a result of talking.

Terminal rule: `CRITICAL_ALARM_STATE` doesn't return to stabilizing within an attempt. Dr. Patel activates the Code/RRT line, the call winds down, and the learner moves to debrief.

The timing is a teaching device, not a physiological model. This must appear in the product's limitations text.

### 4.6 Policy Q&A and Audit Chip

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-054 | Learners and educators can ask a policy question from any scenario and from a standalone page. | M | D |
| REQ-FUNC-055 | Retrieval filters to `status = 'approved'`, `superseded_by IS NULL`, and the user's unit before any ranking. | M | T |
| REQ-FUNC-056 | Hybrid search combines full-text and voyage-4 vector search through RRF (k = 60) and passes the top 6 chunks forward. | M | T |
| REQ-FUNC-057 | If best-chunk cosine similarity is below 0.72, the system stops before any Claude call and returns `not_covered`. | M | T |
| REQ-FUNC-058 | Pass 1 uses `prompts/policy-answer.v1.md` with native citations, and may return NOT_COVERED. | M | T |
| REQ-FUNC-059 | Each sentence goes through Pass 2 (`prompts/support-check.v1.md`). `unsupported` sentences are removed and the answer becomes `held_for_review`. | M | T |
| REQ-FUNC-060 | Fast track marks a sentence `supported` if similarity to its cited chunk is ≥ 0.88 and every dose and interval appears word for word in that chunk. | D | T |
| REQ-FUNC-061 | Each verified sentence has an Audit Chip showing policy title and slug, version and status, effective date and unit scope, chunk ID and character range, similarity and rank, verification method, model, prompt version, and audit log ID. | M | T |
| REQ-FUNC-062 | Refusal shows a crimson shield and "Unverified by Policy — Answer Refused: Your hospital's approved policies for [Unit Name] do not cover this question." No model-written text appears. | M | T |
| REQ-FUNC-063 | Approving a new policy version supersedes the old one in the same transaction. | M | T |
| REQ-FUNC-064 | Policies are chunked on Markdown headers, one chunk per leaf section, up to 500 tokens, storing `section_path`, `char_start`, `char_end`. Header-only sections join their first child. | M | T |
| REQ-FUNC-065 | The system answers only from retrieved approved text and gives no individual patient care advice. | M | E |

### 4.7 Educator review

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-066 | Each item is assigned `auto_approved` (≥ 0.92 and quote verified), `standard_sample` (0.70 to < 0.92, including `partial`), or `priority_review` (< 0.70, failed quote, or held policy answer). | M | T |
| REQ-FUNC-067 | `priority_review` items are hidden from learners until reviewed, and show "Under educator review". | M | T |
| REQ-FUNC-068 | Educators have a review queue sorted by tier, with priority items first. | M | D |
| REQ-FUNC-069 | Educators can confirm or override a verdict with a note. Originals remain in the audit trail. | M | T |

### 4.8 Synthetic incident signal (Signal B)

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-070 | The system stores synthetic incident reports using the schema in §6.5. | M | T |
| REQ-FUNC-071 | Reports contain no learner identity, patient identity, or free-text narrative of real events. | M | I |
| REQ-FUNC-072 | Each record has `is_synthetic = true`, enforced by a database constraint. | M | T |
| REQ-FUNC-073 | Categories map to cue families through a fixed table (§6.4). | M | T |
| REQ-FUNC-074 | A seeded generator produces reproducible 4-West history from a fixed seed. | M | T |

### 4.9 Unit Early Warning

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-075 | `evaluateUnitWarning(inputs, asOf)` is a pure, deterministic function with no LLM or clock access. Dashboard and back-test both use it. | M | T |
| REQ-FUNC-076 | For each critical cue: CVI = (active learners who missed / active learners) × 2.0, over the 7 days up to `asOf`. | M | T |
| REQ-FUNC-077 | Active learners are those with a submitted attempt on a scenario containing the cue within the window. For multiple attempts, only their most recent counts. | M | T |
| REQ-FUNC-078 | `missed` and `blocked_by_unrecognized_cue` count as misses. `partial` doesn't, and appears as a separate count in the drill-down. Items still in `priority_review`, and descendants holding on them, are excluded from CVI until an educator resolves them, and the drill-down shows how many were excluded. | M | T |
| REQ-FUNC-079 | Signal A fires for a cue family if any critical cue in it has CVI > 1.20 and active learners ≥ 10. | M | T |
| REQ-FUNC-080 | Signal B fires for a cue family if, in the current unit week, count ≥ 2 and count > mean + 2 × max(SD, 1), from the prior 8 complete weeks. | M | T |
| REQ-FUNC-081 | With under 8 prior weeks, Signal B returns `insufficient_baseline`. | M | T |
| REQ-FUNC-082 | Levels: **Alert** if both signals fire in the same cue family within 7 days; **Watch** if exactly one fires; **None** otherwise. | M | T |
| REQ-FUNC-083 | If an input is missing or stale, the maximum level is Watch and the UI states which feed is missing. | M | T |
| REQ-FUNC-084 | Alert shows a banner with unit, cue family, rounded percentage, incident trend, and a synthetic data label. | M | D |
| REQ-FUNC-085 | The Alert drill-down shows contributing signals, unit, time window, baseline, threshold, and assumptions. | M | D |
| REQ-FUNC-086 | Each Alert names the responsible role and recommends a proportionate action. For Nov 20, that's the unit educator and a pre-shift huddle. | M | D |
| REQ-FUNC-087 | Cohort views suppress groups under 10 active learners, showing "Not shown: group too small". | M | T |
| REQ-FUNC-088 | Percentages round to the nearest 5%. Values below 5% show "under 5%", and values above 95% show "over 95%". | M | T |
| REQ-FUNC-089 | The early warning view shows no individual names or rankings. | M | T |
| REQ-FUNC-090 | The early warning view states: "Not for employment, evaluation, or disciplinary use." | M | D |
| REQ-FUNC-091 | The same family doesn't raise a new banner within 7 days unless it moves from Watch to Alert. | M | T |
| REQ-FUNC-092 | A metrics strip shows completed assessments, median time to first critical cue, cue-level completion, and policy citation support rate, labeled synthetic or measured as applicable. | S | D |

Seed target: demo data must give 9 of 12 synthetic learners missing the critical pending-potassium cue, for a raw miss rate of 75% and CVI 1.50.

### 4.10 Huddle generator

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-093 | From an Alert, the educator can generate a huddle through `POST /api/educator/huddle-generate`. | M | D |
| REQ-FUNC-094 | Input is limited to the missed chart lines, the key item, and approved policy text. | M | T |
| REQ-FUNC-095 | Output is a 45-second script and two multiple-choice questions, one on recognizing and analyzing cues and one on choosing and taking action. | M | T |
| REQ-FUNC-096 | The script cites policy title, version, and effective date, and each cited policy must be active. | M | T |
| REQ-FUNC-097 | Huddles are saved as `draft`, and the educator can edit them. | M | D |
| REQ-FUNC-098 | Only an educator action, Approve & Publish to Unit, changes status to `approved_published`. Published huddles appear on `/learn` for that unit's learners and on the educator dashboard. | M | T |
| REQ-FUNC-099 | If no approved policy supports the content, generation refuses instead of inventing. | M | T |

### 4.11 Back-test

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-100 | One command generates 20 synthetic unit timelines of 26 weeks each, from a fixed seed. | M | E |
| REQ-FUNC-101 | 10 timelines include an injected rising problem followed by a simulated severe event. 10 are controls. | M | E |
| REQ-FUNC-102 | Replay is week by week, and uses only data available up to that week. | M | T |
| REQ-FUNC-103 | Ground truth isn't visible to `evaluateUnitWarning`. | M | T |
| REQ-FUNC-104 | Replay repeats with 10% and 30% of inputs removed, and with a full Signal B outage. | M | E |
| REQ-FUNC-105 | The report states sensitivity, PPV, false alarms per 26 control unit-weeks, lead time, data latency, and missing-data behavior. | M | E |
| REQ-FUNC-106 | The report states that generator and rule share assumptions, so it tests logic rather than real-world prediction. | M | I |
| REQ-FUNC-107 | Results save to a versioned run record with seed, config, and timestamp. | M | T |

### 4.12 Evaluation

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-108 | `eval/golden-questions.json` holds 30 questions: 15 answerable, 10 out of scope, 5 about v2.0 to v3.0 changes. | M | E |
| REQ-FUNC-109 | `eval/golden-transcripts.json` holds 20 hand-offs with planted Step 1, 2, 3 errors and invented-quote traps. | M | E |
| REQ-FUNC-110 | One command prints citation support, refusal rate, outdated-policy exclusion, invented-quote rejection, and agreement with the written key. | M | E |
| REQ-FUNC-111 | Reports call this an engineering benchmark and never clinical validation. | M | I |
| REQ-FUNC-112 | AI-vs-licensed-reviewer agreement (Cohen's kappa) runs when a licensed reviewer exists. | D | E |

### 4.13 Audit and admin

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-113 | Each model or embedding call writes one row to the append-only `audit_log`, with actor, flow, model, prompt version, input reference, chunk IDs, policy version IDs, verification method, output, tokens, latency, and time. | M | T |
| REQ-FUNC-114 | Only the server's service role can insert into `audit_log`. Updates and deletes are denied. | M | T |
| REQ-FUNC-115 | Key and policy versions used for each output are stored. | M | T |
| REQ-FUNC-116 | `/api/health` returns service status with no secrets. | M | T |
| REQ-FUNC-117 | Seed scripts rebuild the demo from zero with one command. | M | D |
| REQ-FUNC-118 | `DEMO_MODE=true` replays recorded responses, with a visible "Replay" label. | S | D |
| REQ-FUNC-119 | A reviewer sign-off table records reviewer, license state, item, version, and date. It's empty for now and has no fake rows. | S | I |
| REQ-FUNC-120 | SMART on FHIR adapter and `.well-known/smart-configuration`. | D | T |
| REQ-FUNC-121 | Weekly digest. | D | D |

### 4.14 Additions from the design review

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-FUNC-122 | Dr. Patel's replies are spoken aloud with browser speech synthesis and also shown as on-screen text. | M | D |
| REQ-FUNC-123 | The call machine runs in the browser for live feedback. At call end, the server validates the event log and replays it through the same machine, and the server's result is stored. Timing is client-reported, and replay isn't tamper detection. | M | T |
| REQ-FUNC-124 | Live cue checking uses salted hashes, so cues don't appear in plain text in the browser during a call. This is obfuscation, not a confidentiality guarantee. Cue definitions are stored in a server-only table. | M | T |
| REQ-FUNC-125 | The seeded demo unit evaluates warnings at a fixed configured date, so the demo Alert stays reproducible throughout judging. The UI labels that date. | M | T |
| REQ-FUNC-126 | At call end, the call transcript is scored with the same engine against the `escalation_call` key items C1-C3, and results appear on the attempt results page. | M | T |
| REQ-FUNC-127 | Live cues count only from finalized utterances, with the value in the same utterance as its fact. Negated or corrected statements don't count. Recognized speech identified as overlapping Dr. Patel's, by audio timing or recognizer generation, gets no cue credit. The client and replay apply the same rule to logged data. Speech picked up outside those checks is a documented limitation. | M | T |
| REQ-FUNC-128 | Publishing a huddle revalidates its text, questions, and citations against active policy versions, and stores a content hash and version IDs. If a cited policy is replaced later, the huddle is flagged for re-review. | M | T |
| REQ-FUNC-129 | Transcript submission and scoring are separate. Scoring failure leaves a saved attempt that can be retried one run at a time, without changing the transcript or duplicating feedback. | M | T |
| REQ-FUNC-130 | Each call has a server-issued session bound to the attempt, a stored route, and one valid end. Wall time and active simulation time are separate. Losing all speech paths pauses active time, so no penalty accrues during a hold. | M | T |
| REQ-FUNC-131 | Scoring output must contain exactly one result per key item. Review status passes down to dependent items, so unverified parents can't create counted child failures. | M | T |
| REQ-FUNC-132 | Policy answers, scoring feedback, and huddles carry a label: mock content, not clinically reviewed, not clinical guidance. | M | T |

---

## 5. Non-functional requirements

### 5.1 Performance and voice latency

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-NONFUNC-001 | Speech-to-text latency is under 500 ms median on Deepgram. | M | E |
| REQ-NONFUNC-002 | Clinical word error rate is under 5% on a seeded script set. This is a target to report honestly, not a claim until measured. | S | E |
| REQ-NONFUNC-003 | Dr. Patel's first words start in under 1.5 s median and never over 2.0 s in the test set. | M | E |
| REQ-NONFUNC-004 | State changes reach the UI within 1 second of the guard firing. | M | T |
| REQ-NONFUNC-005 | Hand-off scoring finishes in under 12.0 s median and never over 20.0 s in the test set. | M | E |
| REQ-NONFUNC-006 | Refused policy answers return in ≤ 0.45 s median. | M | E |
| REQ-NONFUNC-007 | Policy answers through Pass 2 return in ≤ 6.80 s median. | M | E |
| REQ-NONFUNC-008 | When fast track is built, fast-track answers return in ≤ 2.95 s median, and overall median is under 3.5 s. | D | E |
| REQ-NONFUNC-009 | `evaluateUnitWarning` runs for one unit in under 200 ms on seeded data. | S | T |
| REQ-NONFUNC-010 | The full back-test finishes in under 5 minutes on a laptop. | S | E |

### 5.2 RAG refusal thresholds

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-NONFUNC-011 | Out-of-scope refusal rate is 100% on the golden set. | M | E |
| REQ-NONFUNC-012 | Superseded-policy citations are 0 on the golden set. | M | E |
| REQ-NONFUNC-013 | Citation support is ≥ 98.0% on the golden set. | M | E |
| REQ-NONFUNC-014 | Invented-quote rejection is 100% on the golden set. | M | E |
| REQ-NONFUNC-015 | The system fails closed: a timeout, parse error, or verification error results in refusal or hold, never unverified text. | M | T |

### 5.3 Alert fatigue limits

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-NONFUNC-016 | At most one Alert banner per cue family per unit is visible at once. | M | T |
| REQ-NONFUNC-017 | Watch-level signals never create a banner or notification. | M | T |
| REQ-NONFUNC-018 | At most two distinct Alert banners display at once per unit; others go to a list. | M | T |
| REQ-NONFUNC-019 | Design targets: sensitivity ≥ 80%, PPV ≥ 60%, at most 1 false Alert per 26 control unit-weeks, lead time ≥ 1 week. Real results are reported even if missed. | M | E |
| REQ-NONFUNC-020 | A full Signal B outage produces zero Alerts in the back-test. | M | E |
| REQ-NONFUNC-021 | The audible critical alarm fires no earlier than t = 30 s of a call. | M | T |

### 5.4 Privacy and security

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-NONFUNC-022 | No real patient information is ingested, stored, sent, or used for training. All `patients` rows are synthetic. | M | I |
| REQ-NONFUNC-023 | The product isn't presented as decision support for real patients. | M | I |
| REQ-NONFUNC-024 | Service keys stay server-side. CI fails if secrets are in the browser bundle or repo. | M | T |
| REQ-NONFUNC-025 | Row-level security is enabled on 100% of tables. | M | T |
| REQ-NONFUNC-026 | User actions that call a model or voice service are limited to 60 per user per hour. One user action counts once, however many model calls it makes. Quota is reserved atomically before provider work. | M | T |
| REQ-NONFUNC-027 | Tester data excludes names and health information. | M | I |
| REQ-NONFUNC-028 | Logs exclude passwords, tokens, and API keys. | M | I |
| REQ-NONFUNC-029 | Model inputs are treated as untrusted. Instructions inside a transcript or policy text can't change prompts, scores, state, or thresholds. | M | T |
| REQ-NONFUNC-030 | The product has no feature for exporting individual learner performance to an employer system. | M | I |

### 5.5 Accessibility and usability

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-NONFUNC-031 | Core flows meet WCAG 2.1 AA for contrast, keyboard use, and labels. | S | I |
| REQ-NONFUNC-032 | State and alarm changes also appear as text and in live regions, never only through color or sound. | M | T |
| REQ-NONFUNC-033 | The app works on current desktop Chrome. Other browsers are best effort. | M | D |

### 5.6 Reliability, maintainability, cost, truthfulness

| ID | Requirement | Pri | Ver |
|---|---|---|---|
| REQ-NONFUNC-034 | Core end-to-end tests pass twice in a row before submission. | M | E |
| REQ-NONFUNC-035 | A failed speech service degrades to a fallback with no lost attempt. | M | T |
| REQ-NONFUNC-036 | All prompts are versioned files with YAML front matter. Model, SDK version, effort, and prompt version are recorded for each output in a defined metadata shape (SDD §7.5). Schema changes use Drizzle migrations. Model output is treated as non-deterministic. | M | I |
| REQ-NONFUNC-037 | Safety logic has unit tests covering each threshold's boundaries. | M | T |
| REQ-NONFUNC-038 | A full session costs at most $0.06 in model calls, measured from the audit log. Speech costs are tracked separately. | S | E |
| REQ-NONFUNC-039 | Hard spending caps are set on all API accounts. | M | I |
| REQ-NONFUNC-040 | A keep-alive ping runs every 48 hours through Dec 15, 2026, so the free database tier doesn't pause. | M | I |
| REQ-NONFUNC-041 | App copy never says clinically validated, licensed, nurse-led, hospital-tested, or similar. Outcome numbers carry a design target, modeled, or measured label. | M | I |
| REQ-NONFUNC-042 | A limitations page is in the app and in the submission package. | M | D |
| REQ-NONFUNC-043 | Spend controls: one admitted recording per user through a lease, across tabs and attempts, a 120-second active call ceiling closed by the client, a short token lifetime, and `MODEL_KILL_SWITCH`. This isn't a hard provider-side stream limit. | M | T |

---

## 6. Data requirements

### 6.1 Synthetic data rules

- Synthea v4.0.0 generates FHIR R4 JSON.
- `scripts/synthea-to-chart.ts` turns bundles plus a scenario overlay into `patients` and `chart_lines`.
- FHIR IDs, LOINC, and RxNorm codes remain on chart lines.
- Bed 12 details are overlays on the Synthea base.

### 6.2 Fixed Bed 12 facts

| Fact | Value |
|---|---|
| Unit | 4-West Med-Surg, Bed 12 |
| Line #8 | IV furosemide 40 mg |
| Line #9 | Morse Fall Risk Score 65, High |
| Line #11 | PVC ectopy on telemetry |
| Line #14 | K⁺ 3.1 mEq/L, repeat BMP pending, LOINC 2823-3, `Observation/obs-k-31` |
| BP at call start | 90/58 |
| Risk flag | Fall-risk precautions |
| Key size | 11 items |

Phase 6 defines the remaining chart lines. RxNorm codes must be selected there without guessing, and marked for checking if not confirmed.

### 6.3 Synthetic FHIR R4 resource shapes

Minimum fields. Identifiers below are for the seeded record.

**Patient**

```json
{
  "resourceType": "Patient",
  "id": "synthetic-bed12",
  "meta": { "tag": [{ "system": "https://shiftready.example/tags", "code": "synthetic" }] },
  "name": [{ "family": "Synthetic", "given": ["Bed12"] }],
  "gender": "unknown"
}
```

**Observation**

```json
{
  "resourceType": "Observation",
  "id": "obs-k-31",
  "status": "final",
  "category": [{ "coding": [{ "system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "laboratory" }] }],
  "code": { "coding": [{ "system": "http://loinc.org", "code": "2823-3", "display": "Potassium [Moles/volume] in Serum or Plasma" }] },
  "subject": { "reference": "Patient/synthetic-bed12" },
  "valueQuantity": { "value": 3.1, "unit": "mEq/L" }
}
```

**MedicationRequest**

```json
{
  "resourceType": "MedicationRequest",
  "id": "med-furosemide-iv",
  "status": "active",
  "intent": "order",
  "medicationCodeableConcept": { "text": "Furosemide 40 mg IV" },
  "subject": { "reference": "Patient/synthetic-bed12" }
}
```

Validation rules:
- Bundles must parse as FHIR R4 and contain Patient, Encounter, Observation, MedicationRequest, Condition, and AllergyIntolerance.
- Each patient must carry the `synthetic` tag.
- Seeding fails if the tag is missing.

### 6.4 Cue families

This resolves the 02a demo banner, which pairs a missed lab cue with delayed-escalation reports. Both belong to one family.

| Cue family | Scoring cues | Incident categories |
|---|---|---|
| `deterioration_recognition` | Pending labs, vital sign decline, escalation | `delayed_escalation`, `missed_lab_followup` |
| `handoff_completeness` | Hand-off content omissions | `handoff_omission` |
| `fall_safety` | Fall risk and reassessment | `fall` |
| `medication_safety` | Medication facts and safety | `medication_event` |

### 6.5 Incident report schema

```json
{
  "id": "uuid",
  "unit_id": "uuid",
  "occurred_at": "2026-10-19T03:15:00Z",
  "reported_at": "2026-10-19T09:00:00Z",
  "category": "delayed_escalation | missed_lab_followup | handoff_omission | fall | medication_event",
  "cue_family": "deterioration_recognition | handoff_completeness | fall_safety | medication_safety",
  "severity": "no_harm | minor | moderate | severe",
  "shift": "day | night",
  "is_synthetic": true,
  "generator_seed": 2026,
  "source": "seed | backtest"
}
```

`reported_at` lets the back-test report data latency. Weekly counting uses `reported_at`, since that's when a real system would know about it.

### 6.6 Data model additions

Manifest §7.4 lists 20 tables. Add:

| Table or change | Purpose |
|---|---|
| `incident_reports` | Signal B |
| `unit_warnings` | Saved warning evaluations, level, inputs, and thresholds |
| `backtest_runs` | Seed, config, metrics, report |
| `reviewer_signoffs` | Clinical sign-offs. Empty until a reviewer exists |
| `scoring_key_items.cue_family` | Connects scoring to warnings |
| `attempts.is_synthetic_seed` | Separates seeded attempts from tester attempts |
| `profiles.role` adds `clinical_reviewer` | Reviewer role |
| `profiles.notice_accepted_at` | Records notice acceptance |

Total: 29 tables, adding `scenario_secrets`, `action_reservations`, `incident_feed_status`, `voice_leases`, and `content_revisions`. SDD §12 holds the final columns.

### 6.7 Seed dataset for Nov 20

| Item | Count |
|---|---|
| Units | 2 (4-West Med-Surg, 3 North Telemetry) |
| Playable scenarios | 1 required (Bed 12) |
| Synthetic learners | 12 in 4-West |
| Policies | 5, with 6 version records |
| POL-SAFE-014 | v2.0 superseded; v3.0 approved, effective 2026-03-01 |
| Incident history | At least 9 weeks for 4-West |
| Demo evaluation date | Fixed through `DEMO_AS_OF` |

3 North Telemetry stays below `MIN_GROUP_SIZE` in the demo so suppression can be shown.

---

## 7. External interfaces

### 7.1 User interface

| Route | Users | Purpose |
|---|---|---|
| `/login`, `/notice` | All | Sign-in and notice |
| `/learn` | Learner | Scenario list |
| `/learn/scenarios/:id` | Learner | Chart and hand-off |
| `/learn/attempts/:id/call` | Learner | Escalation call |
| `/learn/attempts/:id/results` | Learner | Results |
| `/policy` | Learner, educator | Policy Q&A |
| `/educator` | Educator | Early warning dashboard |
| `/educator/alerts/:id` | Educator | Drill-down and huddle |
| `/educator/review` | Educator | Review queue (S) |
| `/limitations` | All | Limits and assumptions |

### 7.2 APIs

Keep the API surface in manifest §7.3, with these changes:

- `GET /api/educator/cohort-vulnerabilities` becomes `GET /api/educator/unit-warnings`.
- Add `GET /api/educator/unit-warnings/:id`.
- `/api/fhir/Patient/$everything` is deferred.
- `WS /api/voice/stream` is replaced by `POST /api/voice/token`.

### 7.3 Third-party services

| Service | Use | Data sent |
|---|---|---|
| Anthropic | Scoring, policy answers, huddle, Dr. Patel | Synthetic content and learner transcripts |
| Voyage AI | Embeddings | Policy text and questions |
| Deepgram | Speech-to-text | Learner audio stream |
| Supabase | Database and auth | App data |
| Vercel | Hosting | App traffic |

Phase 4 resolved Vercel's WebSocket limit by streaming directly from the browser with a short-lived token (SDD §6.6). Test this on day 1 of voice work.

---

## 8. Constraints and assumptions

1. Stack versions, model IDs, and SDK limits come from the manifest and must be confirmed during setup.
2. About 88 hours are available through Nov 20, confirmed by Sim as enough.
3. Submission format, time zone, and video requirements must be confirmed on the portal.
4. The nursing student may decline. The system doesn't depend on them.
5. No licensed reviewer is available, so clinical accuracy is unconfirmed.
6. Clinical content in this system is simulation content only.

---

## 9. Requirement counts

| Group | Must | Should | Could | Deferred | Total |
|---|---:|---:|---:|---:|---:|
| Functional | 119 | 7 | 1 | 4 | 131 |
| Non-functional | 37 | 5 | 0 | 1 | 43 |

---

## 10. Forward checks for Phases 4-8

- Phase 4: done in `04_SDD_and_Architecture.md`.
- Phase 5: use "engineering benchmark", leave reviewer sign-off blank, and use student scorecards as usability feedback only.
- Phase 6: write three scenarios; Bed 12 is the build priority. Mark all content as not clinically reviewed.
- Phase 7: every ticket cites requirement IDs. Constants in §3 are locked.
- Phase 8: trace every requirement here through design, ticket, and test.

---

## 11. Changes in v1.1

| Change | Reason |
|---|---|
| NEWS2 values became 7, 10, 3, 12 | The old 5, 7, 3, 9 didn't match the vitals in the same rows |
| REQ-FUNC-033 redefined | A missed cue has no quote, so the old formula would have hidden most missed-cue feedback from learners. The model API also has no logprob input to rely on |
| REQ-FUNC-049 changed | Vercel functions can't hold the voice WebSocket |
| REQ-FUNC-078 extended | An invented quote demoted to `missed` shouldn't count as a real cohort miss |
| REQ-FUNC-122 added | No document specified how Dr. Patel's voice is produced |
| REQ-FUNC-123 and 124 added | A browser-run machine needs a trusted result and can't expose scoring cues |
| REQ-FUNC-125 added | The 7-day window would otherwise empty the demo Alert during judging |
| Line #9 and repeat BMP added | Found in the project PDFs |

## 12. Changes in v1.3

Applied from the Phase 8 audit: REQ-FUNC-005, 035, 039, 040, 064, 098, and REQ-NONFUNC-026 changed; REQ-FUNC-126 added; five constants added. See `08_Traceability_Matrix_and_Audit.md`.

## 13. Changes in v1.4

Applied from the independent readiness review. See `09_Readiness_Resolution.md`.

## 14. Changes in v1.5

Applied from the second recheck. See `09_Readiness_Resolution.md` §7.

v1.6 and v1.7 apply the third and fourth rechecks. See `09_Readiness_Resolution.md` §8 and §9.
