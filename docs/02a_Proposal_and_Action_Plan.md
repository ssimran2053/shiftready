# 02a_Proposal_and_Action_Plan.md

ShiftReady proposal and plan of action, prepared Tuesday, November 3, 2026.
Sources: `01_Master_Context_Manifest.md`, `01a_Manifest_Addendum_Gemini_and_Challenge06.md`, and Sim's Nov 3 answers. No outside research was used.

**Primary target:** Future Health Digital Innovation Challenge 2026, Challenge 06: Population and Workforce Health Early Warning.
**Deadlines:** register by Tue Nov 10; submit by Fri Nov 20.

---

## Part 0. Baseline facts and decisions

### 0.1 Where things stand today

| Item | Status |
|---|---|
| Code | None. Nothing is built |
| Team | Simranpal Singh (Technical Lead). A nursing student at Samuel Merritt University is invited, not confirmed |
| Licensed clinical reviewer | None. Role stays unfilled |
| Hack2skill registration | Not done |
| Pilot data | None |
| Clinical review of any content | None |

### 0.2 Honesty rules for every submission document

1. Before submission, every feature is tagged **Built**, **Partial**, or **Planned**, based on what actually runs on the deployed URL. Section 1 below is written in the future tense until then.
2. Every outcome number is labeled **design target**, **modeled estimate**, or **measured**. Nothing is measured yet.
3. Never write "nurse-led", "RN", "FNP", "clinically validated", "licensed", or "hospital pilot" about this project.
4. All cohort, incident, and patient data is labeled synthetic.
5. Student feedback is called usability feedback, not validation.
6. The student's school is named only with the student's permission, and never in a way that suggests the school endorses the project.

### 0.3 Changes to the manifest made by this phase

| ID | Change | Why |
|---|---|---|
| CH-01 | Add **Signal B: synthetic incident reports** at unit level | Challenge 06 requires at least two different signal types. Sim approved this on Nov 3 |
| CH-02 | The cohort banner becomes a two-tier **Unit Early Warning**: Watch and Alert | Challenge 06 asks for early warning calibrated to avoid alert fatigue |
| CH-03 | Add small-group suppression. Demo cohort changes from "4 of 5" to **12 synthetic learners, 75% missed** | "4 of 5" is a small cell. New demo CVI = 0.75 × 2.0 = 1.50, still above 1.20 |
| CH-04 | Add a stated limit: no individual employment or disciplinary use | Challenge 06 requirement 4 |
| CH-05 | Add a **back-test harness** for the alert | Challenge 06 requirement 5 |
| CH-06 | Replace AI-vs-FNP agreement (kappa) with an **engineering benchmark** against a written answer key. Kappa stays planned for when a licensed reviewer exists | No licensed reviewer |
| CH-07 | The Nov 20 build has **one playable patient, Bed 12**. Hyperkalemia and sepsis are written in Phase 6 but only built if time remains | Zero code and 17 days |
| CH-08 | Cosine fast track is **deferred**. All sentences use Pass 2, so policy answers may run slower | Cosine similarity isn't entailment |
| CH-09 | SMART on FHIR adapter and weekly digest are **deferred** past Nov 20. The huddle generator stays | Neither is needed for Challenge 06 |
| CH-10 | Pilot gates in manifest §7.2 stay as future targets, not Nov 20 claims | No pilot will have run |

Phase 3 must treat CH-01 to CH-10 as requirements input.

---

## Part 1. Competition proposal (draft for Future Health)

### 1.1 Title and summary

**ShiftReady: an early warning system for hospital workforce readiness.**

ShiftReady helps nurse educators spot a unit-wide readiness gap before it shows up as patient harm. New nurses practice hand-offs and deterioration calls on synthetic patients. ShiftReady then combines where they struggle with unit incident signals, explains why an alert fired, and proposes a short pre-shift huddle that an educator must approve.

All patients, learners, and incidents in this prototype are synthetic.

### 1.2 The problem

Risks to patients and to the nursing workforce usually show up in separate places. A practice gap sits in a training record. A delayed escalation sits in an incident log. Reviewed separately and after the fact, the pattern stays hidden.

| Evidence | Figure | Source note |
|---|---|---|
| New nurses scoring acceptable on a readiness assessment | 9.0% of 1,222 (PBDS) | Kavanagh & Sharpnack, OJIN 2021 |
| Newly hired RNs leaving within a year | 22.7% | NSI 2026; includes new grads and transfers |
| Cost of each bedside RN who leaves | $60,090 | NSI 2026 |
| Hospital cost of each 1% change in RN turnover | $295,000 a year | NSI 2026 |
| Staff who hesitate to call Rapid Response | 51.5% of 105 surveyed | SHM Converge 2026 |
| Delayed rapid-response calls, odds of death | aOR 1.79 (95% CI 1.43-2.27) | MERIT post-hoc analysis, 3,135 calls |
| Nurses who learned of a policy change after it took effect, at least once | 90% of 1,000 US hospital nurses | Firstup, January 2026 |
| Preceptors naming care-plus-precepting balance as their biggest challenge | 49% of 137 | Florence Nightingale Foundation 2025, mostly NHS England |
| ECRI's top health technology hazard for 2026 | Misuse of AI chatbots | ECRI Executive Brief |

### 1.3 Who it serves

- **Primary user:** the unit nurse educator (Dana), who needs one trustworthy signal, not more alerts.
- **Learners:** new nurses and senior nursing students (Maya).
- **Later buyer:** hospital nursing education and quality leaders.

### 1.4 The solution

ShiftReady is a closed loop with four parts.

1. **Sense in practice.** A learner gives a hand-off on Bed 12, then takes an escalation call with Dr. Patel, an AI-voiced simulated physician. Vitals worsen if critical cues go unspoken. A deterministic state machine controls all vitals, so the model can't invent them.
2. **Diagnose.** Each attempt is scored against the six NCJMM Layer 3 steps. If a learner never recognized a cue, dependent items are marked blocked rather than penalized twice. Every finding links to a transcript quote and a chart line.
3. **Warn.** Signal A (simulation misses) and Signal B (synthetic incident reports) are compared against baseline for each cue family.
4. **Act.** Dana sees why an alert fired, then edits and approves a 45-second huddle script and two practice questions. Nothing is published without her approval.

Policy Q&A supports all four. Each verified sentence shows an Audit Chip with policy version and source. If the approved policies don't cover a question, ShiftReady refuses and generates no text.

### 1.5 How the early warning works (proposed for Phase 3)

**Signal A: simulation.** CVI = (learners who missed the cue / active learners) × criticality weight over 7 days. Weight is 2.0 for life-threatening cues. A signal fires above 1.20.

**Signal B: synthetic incident reports.** Reports carry unit, week, category, severity, and cue family, with no learner identity. Categories: delayed escalation, missed lab follow-up, hand-off omission, fall, medication event. A signal fires when the weekly count for a cue family exceeds its trailing 8-week mean by 2 standard deviations.

| Level | Rule | Educator sees |
|---|---|---|
| None | Neither signal | Nothing |
| Watch | One signal | Quiet dashboard entry, no banner |
| Alert | Both signals in the same cue family within 7 days | Banner with contributing signals, time window, and evidence |
| Limited data | One signal's input is missing | Capped at Watch, with a visible "incident feed missing" note |

**Privacy rules:**
- Cohort views suppress any group with fewer than 10 active learners.
- Percentages display rounded to the nearest 5%.
- Educators see cue-level patterns in the early warning view, never a ranking of individuals.
- The screen states: "Not for employment, evaluation, or disciplinary use."

**Demo banner:** "Unit Alert (4-West Med-Surg, synthetic data): about 75% of new nurses missed the potassium and pending-lab cue this week, and delayed-escalation reports are above baseline. [Review evidence and draft huddle]"

**Open conflict for Phase 3:** the existing review queue shows individual attempts to educators. That's normal training oversight, but Phase 3 must keep it clearly separate from the early warning view and from any employment use.

### 1.6 Back-test plan (Challenge 06 requirement 5)

1. Generate 20 synthetic unit timelines of 26 weeks each, for 520 unit-weeks.
2. Inject a rising readiness problem into 10 timelines, followed by a simulated severe event. Leave the other 10 as controls.
3. Hide the ground truth from the alert logic and replay week by week.
4. Repeat with 10% and 30% of inputs removed, plus a full outage of Signal B.
5. Report these from a reproducible script:

| Measure | Design target |
|---|---|
| Sensitivity | At least 80% of injected problems detected |
| Positive predictive value | At least 60% |
| False alarms | At most 1 Alert per 26 control unit-weeks |
| Lead time | At least 1 week before the simulated severe event |
| Data latency | Stated for each input |
| Missing data | No false Alert caused by an outage |

These targets are proposed, and the real results get reported even if they miss. **Stated limitation:** the generator and the alert rule share assumptions, so this tests whether the logic works, not whether it predicts real hospital events.

### 1.7 Technical approach

- **Principle:** deterministic core, AI shell. XState and TypeScript own vitals, route checks, version filters, and quote checks.
- **Stack:** Next.js 16, TypeScript, Supabase PostgreSQL with pgvector, Drizzle, XState 5, Tailwind and shadcn/ui, Vercel.
- **AI:** claude-sonnet-5-5 for scoring, policy answers, and huddles. claude-haiku-5-5 for Dr. Patel. voyage-4 embeddings. Deepgram nova-3-medical for speech.
- **Data:** Synthea v4.0.0 FHIR R4 bundles flattened into numbered chart lines.
- **Refusal:** best chunk similarity below 0.72 returns `not_covered` before any model call. Unsupported sentences are removed and held.
- **Traceability:** versioned prompts and an append-only audit log for each model call.

Model IDs, SDK behavior, and library versions come from the manifest and must be confirmed on day 1 of the build.

### 1.8 Responsible AI and safety

- No real patient data, and a synthetic banner on each screen.
- Training use only, with no bedside mode and no EHR write-back.
- Educator approval before any huddle is published.
- Row-level security on all tables, and server-side keys only.
- Maps clause by clause to the DoH **Responsible AI Standard**. Describe it as consistent with the principles of the **AI Clinician Framework**, not as compliant with it.

**Limitations to state in the submission:**
- Clinical content hasn't been reviewed by a licensed clinician.
- This is a restricted technical demonstration with unreviewed clinical content. Dr. Patel gives no treatment orders, and routes aren't graded as clinical truth.
- The 15-second and 30-second deterioration timing is a teaching device, not a realistic model of human physiology.
- Synthetic data can't show real-world effect or fairness across groups.
- The product hasn't been tested in a hospital.
- Speech recognition may perform differently across accents. This hasn't been measured.

### 1.9 Value and path to pilot

- **Modeled value:** at $60,090 per departure, one avoided departure would exceed a $50,000 annual unit license. There's no evidence yet that ShiftReady reduces turnover.
- **Why adoption could be easier:** training tools on synthetic charts avoid patient-data access. Hospitals would still review learner data, security, and contracts.
- **Pilot path:** usability testing, then licensed clinical review, then a nursing school or residency evaluation, then a paid unit pilot. Details are in `02b_Competition_and_IP_Brief.md`.

### 1.10 Judging criteria map

Published weights don't exist, so all six criteria get equal attention.

| Criterion | ShiftReady's answer | Proof to show on Nov 20 | Biggest risk |
|---|---|---|---|
| Health impact and clinical relevance | Catches readiness gaps tied to failure to rescue | Evidence table, Bed 12 story | No licensed review |
| Technical depth and architecture | Deterministic state machine, causal scoring, refusal pipeline | Architecture doc, test results | Unfinished features |
| Working solution and demo quality | Full loop runs on a live URL | Deployed app and video | 17-day build |
| Responsible AI, safety, data governance | Refusal, approvals, audit log, suppression | Refusal demo, governance doc | Overclaiming |
| Scalability and deployment readiness | Synthetic charts, scripted policy import, FHIR structure | Stated architecture and limits | No hospital evidence |
| Commercial viability and path to pilot | Unit licensing and staged pilot | Pilot path, modeled ROI | Pricing is unproven |

### 1.11 Challenge 06 map

| Requirement | Planned response |
|---|---|
| 1. Two signal types | Simulation attempts plus synthetic incident reports |
| 2. Explainable detection | Alert drill-down showing signals, unit, and weeks |
| 3. Actionable decision support | Draft huddle, responsible role (unit educator), evidence and assumptions |
| 4. Privacy-preserving views | Aggregates, suppression under 10, role-based access, no disciplinary use |
| 5. Operational validation | Back-test in 1.6 |
| 6. Health and resilience impact | Modeled link to fewer delayed escalations and less turnover, labeled unproven |

**Location data:** ShiftReady uses unit-level location only. Environmental data is out of scope.

---

## Part 2. Plan of action

### 2.1 Capacity assumption

Assumes about 88 focused hours: 13 weekdays at 4 hours, 4 weekend days at 9 hours. Sim should adjust this for class and work load. Agentic coding from Phase 7 onward is what makes this scope plausible, not guaranteed.

### 2.2 Scope

| Tier | Items |
|---|---|
| **Must** | Auth and roles; Bed 12 chart; hand-off attempt with scoring; escalation call with state machine; policy Q&A with refusal and Audit Chip; synthetic incident generator; Watch and Alert logic; educator dashboard; huddle generator with approval; back-test script; audit log; minimal educator review; deployed URL |
| **Should** | Repeat-back scoring; hyperkalemia or sepsis scenario, as restricted demonstrations |
| **Could** | Third scenario; `DEMO_MODE` polish; extra policy content |
| **Deferred** | Cosine fast track; SMART on FHIR; weekly digest; SSO; EHR integration; real policy upload |

### 2.3 Track A: software sprints

| Dates | Sprint | Output | Exit check |
|---|---|---|---|
| Nov 3-5 | Documents and setup | Phases 3-7 done; accounts and API keys; repo; confirm model IDs and SDK limits | `CLAUDE.md` and tickets ready |
| Nov 5-7 | Foundation | Next.js, Supabase, schema, auth, roles, deployed shell | Login works on the live URL |
| Nov 7-9 | Chart and scoring | Bed 12 chart, typed hand-off, scoring engine, quote check | A seeded transcript scores correctly |
| Nov 9-11 | Policy Q&A | Chunking, hybrid search, refusal gate, Pass 1 and 2, Audit Chip | Out-of-scope question refused; v2.0 never cited |
| Nov 11-13 | Early warning | Signal B, Watch and Alert, suppression, dashboard, huddle approval | Demo Alert reproduces from seed |
| Nov 13-16 | Voice escalation | State machine with tests, Deepgram stream, Dr. Patel, number normalization | Call completes by voice |
| Nov 16-17 | Back-test | Timeline generator, replay script, results table | Report reproduces from one command |
| Nov 17-18 | Hardening | End-to-end tests, rate limits, secret scan, bug fixes | Full loop passes twice |
| Nov 18-19 | Package | Video, technical doc, assumptions, limitations | Package complete |
| Nov 20 | Submit, early | Upload with hours to spare; re-test the live URL | Confirmation saved |

Submission time and time zone aren't in the sources. Confirm them on the portal at registration, and assume it could close earlier than Nov 20 Pacific time.

### 2.4 Track B: synthetic data assembly

| Dates | Task | Output |
|---|---|---|
| Nov 5-6 | Run Synthea, create Bed 12 overlay | Bundle and 20 numbered chart lines |
| Nov 6-7 | Seed unit, cohort, and policies | 12 synthetic learners, 5 policies, 6 version records |
| Nov 8-9 | Write benchmark sets | 30 policy questions; 20 hand-off transcripts with planted errors |
| Nov 13-14 | Build incident schema and seed data | Unit incident history with a Bed 12 cue-family trend |
| Nov 16 | Generate back-test timelines | 20 timelines, 520 unit-weeks |

The 20 transcripts are written without licensed review. Report them as an engineering benchmark.

### 2.5 Track C: nursing student review

| Date | Milestone | Student time | Result |
|---|---|---|---|
| By Nov 8 | Explain the project and role; ask them to join; agree terms in writing | 45 min | Yes or no, with a one-page agreement |
| By Nov 9 | Create a Hack2skill account | 10 min | Ready for roster |
| Nov 10 or earlier | Register and add the student | 10 min | Team locked |
| Nov 12-13 | Read Bed 12 chart and hand-off for realism | 45 min | Language notes |
| Nov 15-16 | Try the working loop | 45 min | Usability notes |
| Nov 15-17 | Optional: 5-10 classmates try it, voluntary and anonymous | 2 hrs coordinating | Usability counts only |
| Nov 17-18 | Record a 30-40 second student-perspective intro | 30 min | Video clip |

**If the student declines:** register solo. Future Health allows it. The video opens with Sim, and the plan otherwise holds.

**The student's review covers:** whether it feels realistic, understandable, and useful to a learner.
**It doesn't cover:** whether orders, doses, thresholds, or scoring are clinically correct. That stays in the limitations section.

**Testing guardrails:**
- Use synthetic content only.
- Collect no names or health information.
- Make participation voluntary.
- Don't test during clinical shifts.
- Don't run it as a school study or publish results without first asking the relevant IRB.

**Optional, not a dependency:** the CNSA convention on Fri Nov 6 could surface a licensed reviewer later, but this plan doesn't rely on it.

### 2.6 Risk gates

| Date | Check | If failed |
|---|---|---|
| Sat Nov 7 | Is the deployed shell live? | Cut all Should items immediately |
| Tue Nov 10 | Registered? | This one can't slip. Register solo if needed |
| Wed Nov 11 | Policy refusal works? | Fix before starting voice |
| Fri Nov 13 | Alert reproduces? | Stop all other work until it does, since this is the core of Challenge 06 |
| Sun Nov 15 | Voice call works end to end? | Switch to browser speech or typed fallback, and say so in the limitations |
| Tue Nov 17 | Feature freeze | Only bug fixes after this |

Recorded `DEMO_MODE` fallback must be labeled as replay if it appears in the video.

### 2.7 Budget

Estimated out-of-pocket cost is $50-100 for API usage, assuming free tiers for hosting and database. Set spending caps on all API accounts, and check current pricing during setup.

### 2.8 After Nov 20

| When | Action |
|---|---|
| Nov 20-30 | Judging. Keep the live URL and API keys working |
| Dec 7-11 | GITEX, if selected. Check travel and funding rules early |
| Dec 2026-Feb 2027 | Recruit a licensed RN or NP reviewer. Run kappa and clinical review |
| Early 2027 | Formal evaluation with a nursing program, with IRB guidance as needed |
| 2027 | Consider NH4H if a licensed nurse lead joins. Watch for Redesign Spark and MIT Solve updates |

### 2.9 This week's checklist

1. Finish Phases 3-7.
2. Read the Future Health terms in full, especially the right of first refusal.
3. Talk to the nursing student.
4. Create API and hosting accounts, with spending caps.
5. Confirm required submission formats on the portal.
6. Register before Nov 10. Don't leave it for the last day.
