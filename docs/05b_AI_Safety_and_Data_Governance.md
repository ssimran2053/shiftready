# 05b_AI_Safety_and_Data_Governance.md

ShiftReady AI safety and data governance specification, version 1.0, Tuesday, November 3, 2026.
Implements the current `03_SRS.md` and `04_SDD_and_Architecture.md`. No outside research was used.

Every control below is **Planned** until it runs on the deployed app. Before submission, retag each one Built, Partial, or Planned.

---

## 1. Safety principles

1. **Source or silence.** If an answer can't be verified, the system says so.
2. **Code decides, models describe.** Models don't set vitals, routes, tiers, or warning levels.
3. **Fail closed.** Errors end in refusal or hold, never in unverified text.
4. **A person approves.** Huddles and held items need an educator.
5. **Synthetic by default.** No real patient information belongs in this system.
6. **Claims match evidence.** Numbers carry a label: design target, modeled, or measured.

---

## 2. RAG specification

### 2.1 Models

| Function | Setting |
|---|---|
| Embedding | Voyage `voyage-4`, 1024 dimensions |
| Answer and support check | `claude-sonnet-5-5`, no sampling parameters; effort is pinned (SDD §7.5) |
| Vector store | pgvector with exact cosine scan |
| Full-text | Postgres `to_tsvector('english')`, `ts_rank_cd` |

All IDs are confirmed on day 1 and pinned. Changing a model or embedding requires a full re-index and a re-run of the benchmark.

### 2.2 Chunking

| Rule | Value |
|---|---|
| Split | Markdown headers |
| Size | One chunk per leaf section, up to 500 tokens |
| Large sections | Split at paragraph breaks, keeping the same `section_path` |
| Header-only sections | Join their first child |
| Overlap | None, so character spans stay exact |
| Stored | `section_path`, `text`, `char_start`, `char_end` |
| Offsets | Refer to `policy_versions.source_md`, so `source_md.slice(char_start, char_end) === text` |

Import fails if that equality fails for any chunk.

### 2.3 Scoring formulas

**Cosine similarity**

```text
cos(a, b) = (a · b) / (‖a‖ ‖b‖)
```

**Fast track is off for this build.** Cosine similarity plus matching numbers isn't entailment: "Give IV potassium by IV push" can look close to a source saying never to do that. Pass 2 isn't proof either. Any later use needs an extractive mechanism and adversarial tests.

**Reciprocal rank fusion, with k = 60**

```text
RRF(d) = 1/(60 + r_vec(d)) + 1/(60 + r_fts(d))
```

The full-text term is 0 if the chunk has no full-text match. Rank 1 in both lists gives 1/61 + 1/61 = 0.0328.

RRF only orders chunks. It's never used as a safety threshold.

### 2.4 Two different cosine checks

| Check | Compares | Threshold | Result |
|---|---|---|---|
| Silence gate | Question to the best eligible chunk | < 0.72 | `not_covered`, no Claude call |
| Fast track (deferred, not built) | Answer sentence to its cited chunk | ≥ 0.88, plus numbers verbatim | Not used |

| Sentence result | Route |
|---|---|
| No citation | Unsupported |
| Cited sentence | Pass 2 |
| Pass 2 `supported` | Supported, `sonnet_nli_pass2` |
| Pass 2 `partial` or `unsupported` | Withheld |

### 2.5 Numeric rule

Doses, rates, percentages, intervals, and lab values are extracted by a regular expression. Each must appear in the cited chunk with the same number and unit after normalization. "q2h" and "every 2 hours" count as the same interval through a fixed alias table. A sentence with one failure can't use the fast track.

### 2.6 Calibration

0.72 and 0.88 are locked design values, and haven't been tested on real embeddings of this policy set.

| Check on the golden set | Requirement |
|---|---|
| Out-of-scope refusal | 100% |
| Superseded citations | 0 |
| Citation support | ≥ 98.0% |
| Answerable questions wrongly refused | Report this number |

The manifest's gates don't catch over-refusal, so the last row must be reported. If either threshold needs to change, Sim records the old value, new value, reason, and benchmark results, then updates tests. It can't be changed to pass one question. Any change that lowers refusal needs the full gate re-run.

---

## 3. Deterministic refusal and answer UI states

The state comes only from code. Model text can't choose or change it.

| State | Trigger | Icon and color | Exact text | Model text shown |
|---|---|---|---|---|
| `answered` | All sentences supported | Green check on chips | Answer with Audit Chips | Verified only |
| `held_for_review` | Some supported, some withheld | Amber note | "Part of this answer was withheld for educator review." | Verified only |
| `not_covered` | Gate, NOT_COVERED, or nothing supported | Crimson shield | "Unverified by Policy — Answer Refused: Your hospital's approved policies for [Unit Name] do not cover this question." | None |
| `unavailable` | Provider error or timeout | Grey shield | "No Answer Given: ShiftReady couldn't verify an answer right now. Try again, or check your unit's policy directly." | None |
| `rate_limited` | Over 60 requests an hour | Grey notice | "You've reached the practice limit for this hour. Try again later." | None |

`unavailable` keeps refusal behavior, but doesn't claim the policies are silent when the system simply failed.

**Rules for all states:**
- Text and icon always appear together, never color alone.
- Screen readers receive the state through a live region.
- `not_covered` and `unavailable` show no partial answer.
- Each state is written to `audit_log`.

---

## 4. Policy metadata schema

### 4.1 Front matter

```yaml
---
policy_id: POL-SAFE-014
slug: high-fall-risk-assessment
title: High Fall-Risk Assessment & Post-Fall Protocol
version: "3.0"
effective_date: 2026-03-01
status: approved
units: ["4-West Med-Surg"]
supersedes: "2.0"
is_mock: true
---
```

### 4.2 Field rules

| Field | Rule |
|---|---|
| `policy_id` | `POL-` + domain + number, unique |
| `version` | `major.minor` text |
| `effective_date` | ISO date, not after the approval date in this prototype |
| `status` | `draft`, `approved`, `retired` |
| `units` | Resolves to known units |
| `supersedes` | Must exist if present |
| `is_mock` | Must be `true` for this prototype |

Import fails on any violation.

**Version rule.** Approving a version supersedes the current one in the same transaction. Retrieval needs `status = 'approved'`, `superseded_by IS NULL`, and a unit match. Approval rejects a future effective date, since a future policy would otherwise replace the current one too early.

### 4.3 Audit Chip fields

| Display | Source | Example (illustrative) |
|---|---|---|
| Policy title and ID | `policies` | High Fall-Risk Assessment & Post-Fall Protocol (POL-SAFE-014) |
| Version and status | `policy_versions` | v3.0, APPROVED, Superseded_By: NULL |
| Effective date and scope | `policy_versions` | Effective 2026-03-01, 4-West Med-Surg |
| Chunk and span | `policy_chunks` | chk_8a41f92c, §3.2 Reassessment Intervals, chars 840-1,295 |
| Similarity and rank | Runtime | 0.942, RRF 0.0328, Rank #1 |
| Method | Runtime | `sonnet_nli_pass2` |
| Model and prompt | Audit row | claude-sonnet-5-5, policy-answer.v1 |
| Audit ID | `audit_log.id` | Row ID |

The chip opens the exact passage. It must never show a value that didn't come from these sources.

---

## 5. Scoring, call, and warning guardrails

| Area | Locked rule | Source |
|---|---|---|
| Fuzzy quotes | 0.86, or 0.90 with numbers, and numeric tokens must match | SDD §7.2 |
| Confidence | 0.50, 0.30, 0.20 weights; certainty 1.0, 0.7, 0.4 | SDD §7.3 |
| Tiers | ≥ 0.92 auto, 0.70 to < 0.92 sample, < 0.70 priority | REQ-FUNC-066 |
| Call timing | 15 s, 30 s, 45 s floor | SRS §3 |
| Patel numbers | Numbers outside the scenario's allowed set are blocked | SDD §6.5 |
| CVI | Weight 2.0; fires above 1.20; at least 10 active learners | REQ-FUNC-076, 079 |
| Signal B | Count ≥ 2 and > mean + 2 × max(SD, 1) | REQ-FUNC-080 |
| Display | Suppress under 10; round to 5% | REQ-FUNC-087, 088 |

Changes follow §2.6.

---

## 6. Hazard register

| ID | Hazard | Harm | Control | Test | Remaining risk |
|---|---|---|---|---|---|
| HZ-01 | Invented policy content | Learner absorbs a wrong rule | Gate, citations, support check | Golden questions | Subtle meaning errors |
| HZ-02 | Outdated policy cited | Wrong practice | SQL filter, transactional approval | Golden questions, database test | None known in prototype |
| HZ-03 | Unsupported citation | False trust | Sentence-level checks | Golden questions | Model misjudges support |
| HZ-04 | Invented hand-off quote | Unfair credit | Quote verification | Trap transcripts | Fuzzy match edge cases |
| HZ-05 | Wrong missed-cue feedback | Lost trust | Absence check, review tier | Benchmark | Paraphrases |
| HZ-06 | Wrong clinical content | Learner absorbs unsafe teaching | Banner, limitations, reviewer block | Inspection | **High until licensed review** |
| HZ-07 | Patel gives improper advice | Same as HZ-06 | Scenario-only prompt, number check | Adversarial turns | Non-numeric wrong statements |
| HZ-08 | Transfer to real care | Patient risk | Training-only labels, no bedside mode | Inspection | Users may ignore labels |
| HZ-09 | Learner distress | Stress or shame | No pass or fail, mute, debrief, stop rules | Usability item 6 | Individual reactions |
| HZ-10 | Speech errors for some accents | Unfair feedback | Editable transcript, typed path | Fallback counts | **Fairness not measured** |
| HZ-11 | Alert fatigue | Ignored warnings | Two signals, cooldown, banner cap | Back-test | Tuned on synthetic data |
| HZ-12 | Individual singled out | Discipline or shame | Aggregates, suppression, notice | Database and UI tests | Small real units later |
| HZ-13 | Real patient data entered | Privacy breach | Notice, warnings, deletion | Inspection | Can't be fully prevented |
| HZ-14 | Prompt injection | Manipulated output | Delimited input, schemas, code-owned decisions | Adversarial cases | Odd wording in free text |
| HZ-15 | Overclaiming | Misleads judges or buyers | Claim labels, review of copy | Inspection | Human error |

---

## 7. Human oversight

| Decision | Who decides |
|---|---|
| Route correctness | Rule table from approved content |
| Item shown to learner | Tier logic; educator resolves priority items |
| Huddle publication | Educator only |
| Policy approval | Educator |
| Clinical accuracy | Licensed reviewer only, currently nobody |

The review queue is training oversight. It must not feed employment, evaluation, or disciplinary decisions.

---

## 8. Data governance

### 8.1 Data inventory

| Data | Real or synthetic | Stored in | Sent to | Retention |
|---|---|---|---|---|
| Patient charts | Synthetic | Postgres | Anthropic | Project life |
| Mock policies | Written for the prototype | Postgres | Anthropic, Voyage | Project life |
| Demo learners and attempts | Synthetic | Postgres | None | Project life |
| Incident reports | Synthetic | Postgres | None | Project life |
| Tester account | Pseudonymous | Supabase Auth, Postgres | None | Deleted by Jan 31, 2027 |
| Tester transcript | Real words, no names expected | Postgres | Anthropic | Deleted by Jan 31, 2027 |
| Tester audio | Real voice | Not stored by ShiftReady | Deepgram | Provider terms apply |
| Policy questions | Real words | Postgres | Anthropic, Voyage | Deleted by Jan 31, 2027 |
| Audit log | Mixed | Postgres | None | Tester rows removed by Jan 31, 2027 |

The append-only trigger blocks normal edits. **Tester erasure.** Deleting a transcript alone isn't enough, because its content also sits in feedback and audit output. An admin migration, recorded with its date, removes in this order for tester IDs: `educator_reviews`, `feedback_items`, `feedback`, `attempts`, `qa_answers`, `action_reservations`, `audit_log` rows for those actors, then `profiles` and auth users. It disables the audit trigger only inside that transaction. Synthetic rows stay.

Check each provider's retention and training terms during setup. Don't claim "zero retention" unless a provider's terms confirm it for this account.

### 8.2 Access

| Role | Access |
|---|---|
| Learner | Own attempts and answers |
| Educator | Own unit |
| Clinical reviewer | Content review only |
| Admin | Service access for operations |
| Providers | Only what each call needs |

### 8.3 If something goes wrong

1. Disable the affected route or revoke the key.
2. Delete any real personal or patient data found.
3. Record what happened, when, and the fix.
4. Tell affected testers.
5. Don't resume until the cause is fixed.

---

## 9. DoH Abu Dhabi mapping

Clause numbers are from the DoH **Responsible AI Standard**. ShiftReady may be described as consistent with the principles of the **AI Clinician Framework**, not compliant with it.

| Clause | Topic | ShiftReady control | Status today |
|---|---|---|---|
| §3.1.1.1, §3.1.1.3 | Co-design, workflow | Student usability input | **Gap:** no clinician co-design |
| §3.1.1.2, §3.1.7.2 | Human oversight, escalation | Educator gates, rule tables | Planned |
| §3.1.2.1, §3.1.3.1 | Robustness, benchmarks | State machine, benchmark, back-test | Planned; no clinical benchmark |
| §3.1.4.4, §3.2.1.3 | No production data training, task mapping | Synthetic data, data inventory | Planned |
| §3.1.6.1-§3.1.6.3 | Explainability | Audit Chip, drill-down | Planned |
| §3.2.1.2 | Audit logs, role-based access | `audit_log`, RLS | Planned |

Show the gap honestly in the submission.

---

## 10. 100% Synthetic FHIR Data Attestation

**Scope.** This covers patient records in ShiftReady. It doesn't cover learner accounts, tester words, or voice. Sim signs it only after every check passes on the submitted build.

### 10.1 Checks

| # | Check | Pass |
|---|---|---|
| 1 | `select count(*) from patients where not is_synthetic` | 0 |
| 2 | All `fhir_bundle_json` Patient resources carry the `synthetic` tag | All |
| 3 | Each `patients` row maps to a Synthea file or hand-built synthetic bundle recorded in the seed log | All |
| 4 | `select count(*) from incident_reports where not is_synthetic` | 0 |
| 5 | All policy versions have `is_mock: true` in `source_md` | All |
| 6 | No EHR, FHIR server, or hospital connection in the build | None found |
| 7 | Banner test passes on all patient screens | Pass |

### 10.2 Statement

> I attest that, as of the date below, all patient records in ShiftReady build ________ are synthetic. They were generated with Synthea or written by hand for this prototype, with scenario details added by the project. No real patient record, protected health information, or hospital data was used to build, seed, test, or train this prototype.
>
> This attestation covers patient records only. Voluntary testers' accounts, transcripts, and voice streams are separate, and are handled under the data inventory. Testers were told not to mention real patients, but the system can't guarantee detection of real information typed or spoken.

Name: Simranpal Singh  Signature: ______________________  Date: ____________

---

## 11. Pre-submission safety checklist

| # | Item | Done |
|---|---|---|
| 1 | Benchmark run, and results labeled | ☐ |
| 2 | Refusal states tested on the live URL | ☐ |
| 3 | Back-test report attached, with its limitation statement | ☐ |
| 4 | Limitations page live | ☐ |
| 5 | Each feature tagged Built, Partial, or Planned | ☐ |
| 6 | Claims checked against `05a` §10 | ☐ |
| 7 | Attestation checks passed and signed | ☐ |
| 8 | Reviewer block blank unless really done | ☐ |
| 9 | Provider data terms reviewed | ☐ |
| 10 | Spending caps set | ☐ |
