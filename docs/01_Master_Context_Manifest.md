> **Read this first.** This is the Phase 1 manifest, kept as written on Nov 3, 2026. Later artifacts override parts of it. Where they differ, use `01a_Manifest_Addendum_Gemini_and_Challenge06.md`, `03_SRS.md`, and `08_Traceability_Matrix_and_Audit.md`. In particular:
> - The Gemini links were read later, in Chrome. See `01a`.
> - **The clinical contact is a nursing student, not an FNP.** Every FNP reference below is superseded.
> - NEWS2 values, the chunk size, the voice proxy, and the "4 of 5" demo were changed later.
> - The closing instructions to reply NEXT are finished. Don't follow them.

# 01_Master_Context_Manifest.md — ShiftReady Phase 1 Master Context Manifest (as of Tuesday, November 3, 2026)

Phase 1 is done, but none of the 10 Gemini share links could be read. Their contents are NOT in this manifest. Please paste or upload them before Phase 2. These are the exact URLs that failed:

1. https://gemini.google.com/share/7ae597b0bfd4
2. https://gemini.google.com/share/9b70efde3b8c
3. https://gemini.google.com/share/2660319bf70a
4. https://gemini.google.com/share/c37e8831d149
5. https://gemini.google.com/share/e9b5d074b8ad
6. https://gemini.google.com/share/dfb016e2fcac
7. https://gemini.google.com/share/3e70e733b693
8. https://gemini.google.com/share/c424c40737be
9. https://gemini.google.com/share/615a2af66258
10. https://gemini.google.com/share/d158d3e8d227

All 10 were blocked before any content came back. Shared Gemini chats load through JavaScript, and this research environment couldn't reach them. No search engine had indexed them either. Nothing in this manifest guesses at what they contain.

I also couldn't see your claude.ai Project Knowledge files or earlier project chats, so "check all files in project context" could only cover Google Drive. If those files hold anything that isn't also in Drive, upload them along with the Gemini exports.

## TL;DR

- **Only one of the three targets is still open for 2026: the Future Health Digital Innovation Challenge.**
  - Registration closes **Tue Nov 10, 2026**, 7 days from today.
  - The working prototype is due **Fri Nov 20**, and awards are at GITEX **Dec 7–11**.
  - NurseHack4Health 2026 Pitch-A-Thon applications closed **Sept 21, 2026** (PASSED). The Nov 12 finals are watch-only.
  - The "Forward Nursing / Redesign Health" competition is almost certainly Inventacare's Break the Barrier, which **closed Nov 1, 2026** (PASSED). Redesign Spark Cohort 1 is also closed.
- **The product spec is mature, and the documents agree on the core architecture.**
  - Stack: Next.js 16, Supabase/pgvector, claude-sonnet-5-5 and claude-haiku-5-5, voyage-4 embeddings, Deepgram nova-3-medical, XState v5.
  - Data: 100% synthetic Synthea v4.0.0 FHIR R4 records.
  - Four pillars: adaptive deterioration voice call, NCJMM Layer 3 causal scoring, cohort vulnerability + huddle generator, and zero-hallucination policy Q&A with an Audit Chip.
  - The documents disagree on 30+ numbers; Section 8 resolves them into one canonical set.
- **Three inconsistencies carry the most risk downstream.**
  - The NH4H and Redesign deadlines in the strategy docs are out of date.
  - Several DoH Abu Dhabi clause numbers belong to the Responsible AI Standard, not the AI Clinician Framework.
  - A few statistics in the plain-language guides are wrong and must not be reused.

---

## 1. Source Inventory and Access Log

### 1.1 Google Drive files read in full (read-only; nothing modified)

| # | File title | Drive ID | Created / modified | Role |
|---|---|---|---|---|
| D1 | Clinical Simulation Feature Research | 1moVqkRMBDw-A0dYOm84-416LWlIEmfXDSu-wBvIXvRg | 2026-10-23 | Deep spec of all 4 features; demo choreography; original Nov 1 build plan |
| D1m | Clinical Simulation Feature Research (mirror) | 1O_cvRrsHrarWSgqYnllYWIPzFDLCgSM8gsJAE2i6iko | 2026-10-23 | Near-identical duplicate of D1; treated as the same source |
| D2 | ShiftReady — Engineering Specification (SRS, SDD, FR, NFR, User Stories & MVP) | 1sMAnInkMtREw6rXZyOYi9o2m7aS56laJKi-SDv9mv5Q | 2026-10-25 | **Canonical engineering baseline** |
| D3 | ShiftReady — Master Clinical AI Proposal & Multi-Competition Strategy | 1hcXbFkkuuoWT7FzkdFm9uxbNQ7EdEJzQ9XfugsnrkrI | 2026-10-25 | Proposal, evidence table, competition matrix, schedule |
| D4 | ShiftReady — Clinical AI Simulation & Workforce Readiness Proposal (2026–2027) | 1Ilcdr5bn6eNslMBGiS1vuJ4ze5X7QGW4GWUM0RABdco | 2026-10-25 | Alternate proposal; methodological-limits table; Dr. Patel scripts |
| D5 | ShiftReady Competition Strategy Research | 1Byx2vKAITD1AifAElLwkOmOJMSQpdYifoPj8vHDhd5M | 2026-10-24 / 2026-11-03 | Why the Nov 1 deadline was skipped; review of each competition; pitch timing |
| D6 | Shift Ready Proposal Audit & Hackathon Strategy Research | 1rl3xA4lYJIM_LyegdwDe8FTyRs_SrNBynegbBcUYzqM | 2026-10-24 / 2026-11-03 | Asset audit, clinical-role matrix, recruiting, 10-slide pitch, judge Q&A |
| D7 | ShiftReady Plain English and Medical Terminology Guide | 1e0PX7hQF_2L75gETnfe_xiR3ar0taHmf29LiE29z3cQ | 2026-10-25 | Lay explanations (contains misstatements; see §8) |
| D8 | ShiftReady Simple and Medical Explanation Guide | 1BAuueBCsZ2SX-vGUMhVMSHqTM8RPimo6983hnwDrFCs | 2026-10-25 | Lay explanations + dictionary (contains misstatements; see §8) |

### 1.2 Google Sites (only metadata was readable; the Drive connector does not expose page content)

| # | Site title | Drive ID | Status |
|---|---|---|---|
| S1 | ShiftReady Simulation Specification Interactive Dashboard (the site you named) | 1fB3HmvK2PTbqw1WtkjYYUjfVEGMpRZ63 | Created 2026-10-23. Page content not readable. D6 reports it came back empty (`content: {}`), so it is probably unpublished. |
| S2 | ShiftReady Simulation Specification Interactive Dashboard (second copy) | 1PaaChGF_5RiLdM75LKzeG5EY7cjzLs4y | Created 2026-10-24; content not readable |
| S3 | ShiftReady Strategy Hub | 1ZyGfe0RsLKzztWcpT4tcF2RbiEolfSNa | Created 2026-10-24; content not readable |

If S1–S3 hold anything that isn't in D1–D8, export it before Phase 2. Otherwise, treat them as empty presentation pages.

### 1.3 Files cited by the documents but not in Drive

D1 and D5 cite six PDFs that are not in Drive:
- "ShiftReady Project Refinement Strategy.pdf"
- "Break the Barrier — Proposal.pdf"
- "ShiftReady — Break the Barrier Pitch.pdf"
- "ShiftReady — Engineering Docs.pdf" (the original baseline MVP spec)
- "now what if you add features or tools that make i....pdf"
- "ShiftReady_4_Feature_Deep_Dive_Research.pdf"

We only know their content through D1/D5's summaries. They are probably exports of the Gemini chats or earlier chats.

### 1.4 Excluded search hits

Unrelated files were excluded (course notes, a textbook PDF, test plans, a cover letter). One is worth flagging: "EvidenTrial Exploratory Test Report.docx" may relate to the earlier "source-grounded AI learning platform for nursing students" that D3 says the founder built. Phase 2 should decide whether that code counts as pre-existing IP.

---

## 2. Team, Roles, Personas, and Clinical Partners

### 2.1 Founding team (D2/D3/D4)

- **Simranpal Singh**: Founder, Technical Lead and Lead AI Systems Architect.
  - Education: B.S. Computer Science candidate, CSU Sacramento; A.S. Information Science and AS-T Computer Science, Solano Community College (Phi Theta Kappa).
  - Stack: Next.js, TypeScript, React, Node.js, PostgreSQL/pgvector.
  - Drive owner: ssimran2053@gmail.com. Also plays the system **admin** persona.
- **Clinical Co-Lead (no source records a name)**: Family Nurse Practitioner (FNP), Samuel Merritt University alumnus, licensed as both RN and APRN/FNP.
  - Serves as Clinical Co-Designer and nurse-led Principal Investigator.
  - Validates the NCJMM Layer 3 rubrics, SBAR accuracy, and Dr. Patel's order sets and read-back rubrics.
  - Audits the 20 golden transcripts and co-presents the 40-second clinical intro.

### 2.2 Personas (sources reconciled with the Phase 3 plan)

| Phase 3 label | Source persona | Description | System role |
|---|---|---|---|
| BSN Student | A variant of Maya (D6: students "serve as the voice of Maya") | Undergraduate BSN student preparing for the Next-Gen NCLEX; one of the 15–20 pilot students | `learner` |
| New-Grad RN (main demo learner) | **Maya**, Week 3 of orientation, Unit 4-West Med-Surg | Hand-off, escalation call, read-back, policy Q&A | `learner` |
| Nurse Educator | **Dana**, Nursing Professional Development Specialist / Unit Educator, 4-West | Review queue, overrides, approvals, cohort banner, huddle publishing | `educator` |
| Clinical Reviewer | SMU FNP Clinical Co-Lead | Signs off scenarios, scoring keys, golden transcripts, order sets; blinded rater for the agreement (kappa) check | New `clinical_reviewer` role (Phase 3 to define) |
| Admin/Developer | **Simranpal Singh** | Data loading, seeding, evaluation, audit_log access via service role | `admin` |
| Simulated clinician (AI) | **Dr. Patel**, night hospitalist covering 4-West | claude-haiku-5-5 persona; plays the physician who receives the call | AI actor |

### 2.3 Northern California outreach targets (none confirmed as partners)

- **CSU Sacramento School of Nursing** (Folsom Hall, 6000 J Street): Prof. Bridget Parsh, Ed.D., RN, MSN, CNS (parshb@csus.edu). She chairs the Undergraduate Committee, sits on the NCLEX Review Task Force, and co-advises SNSA/CNSA.
- **UC Davis Betty Irene Moore School of Nursing** (2570 48th St.):
  - Jennifer J. Edwards, MS, RN, CHSE (Director, Clinical Simulation)
  - Amy A. Nichols, Ed.D., RN, CNS, CHSE, ANEF (Associate Dean for Academics)
  - Shana Ruggenberg (MEPN Director)
  - Charleen Singh, Ph.D., FNP-BC (DNP-FNP Director)
  - Lori Kennedy, Ph.D., RN, ACNP-BC
  - Heather M. Young, Ph.D., RN, FAAN
- **California Nursing Students' Association (CNSA)** (1721 Eastern Ave, Suite 19, Sacramento; info@cnsa.org; 916-382-8541). The documents say the 2026 Annual Convention is **Friday, November 6, 2026**. I did not re-check this date.
- **Recruiting pitch ("90%-Built Asset Advantage"):** the clinician gives 3–5 hours (audit the rubric, co-present). In return they get co-founder or PI status, co-authorship, and grant eligibility.
- **Who counts as clinical lead (D6):**
  - A licensed RN satisfies NH4H's nurse-led rule.
  - A Nursing Professional Development educator is the strongest choice and a likely executive sponsor.
  - An NP/APRN satisfies nurse-led and fits the receiving-physician role.
  - A BSN/ADN student only counts with a licensed RN lead for grants.
  - An MD/DO can only be a team member, not the lead.
  - Don't use a Medical Assistant to validate acute RN content.

---

## 3. The Four Core ShiftReady Pillars (Canonical Specification)

### 3.0 Rules that apply across the whole system

- **Deterministic core, AI shell.** XState v5 and TypeScript own all safety-critical logic: route correctness, vital signs, policy version filtering, and quote checking. The LLMs only parse language, role-play, and summarize from approved sources.
- **Source or silence.** No LLM gets context that isn't grounded in an approved source. If an answer can't be verified, the system refuses (`not_covered` or `held_for_review`).
- **Attempt first.** No scoring key, hint, or feedback appears in the page or API response until `status = 'submitted'`.
- **Educators stay in charge.** Only approved policies, scenarios, and keys are active. Huddles start as `draft`.
- **Permanent record.** Prompts are versioned (`/prompts/*.md`, YAML front matter, temperature 0.0). Every model or embedding call writes a row to an append-only `audit_log`.
- **Flagship scenario.** Unit **4-West Med-Surg**, **Bed 12**:
  - Patient is on **IV furosemide 40 mg** (Chart Line #8).
  - **K⁺ = 3.1 mEq/L** (Line #14, LOINC 2823-3, `Observation/obs-k-31`).
  - BP 90/58, with fall-risk precautions.

### 3.1 Pillar (a): Dynamic Patient Deterioration Voice Call

**Why it matters clinically.** This pillar trains the "afferent limb" of rapid response: the bedside nurse noticing deterioration and calling for help. Afferent Limb Failure (ALF) means the patient met calling criteria but nobody called in time. Evidence carried in the sources:
- MERIT post-hoc analysis (n = 3,135 calls, 23 hospitals): delayed calls raised the odds of unplanned ICU admission (aOR 1.56, 95% CI 1.23–2.04) and of death (aOR 1.79, 95% CI 1.43–2.27).
- Boniatti et al. (n = 1,148): 30-day mortality was 61.8% with delayed calls vs 41.9% with timely ones.
- Radeschi et al. (n = 1,725): delays over 1 hour raised mortality from 8.0% to 15.0%.
- Trinkle & Flabouris (n = 443): ALF occurred in 22.8% of adverse events.
- Shearer et al.: 43.47% of rapid-response activations were missed. In 51.8% of those, the nurse believed the situation was "under control in the ward".
- SHM Converge 2026: 51.5% of 105 staff surveyed said they hesitate to call the Rapid Response Team.

The physiology: low potassium plus low blood pressure and a stress-hormone surge drives premature beats (PVCs), then bigeminy, then polymorphic ventricular tachycardia. Under the NEWS2/MEWS early-warning scores, systolic BP below 90 earns the maximum 3 points on its own.

**State machine (`lib/escalation-machine.ts`, XState 5.19.x).**
- The vitals vector V(t) = [SBP, DBP, HR, SpO₂, RR, NEWS2]ᵀ is re-evaluated every Δt = 0.5 s.
- The critical cues the nurse must say are C_crit = {c_K+, c_SBP, c_rec}: the potassium value, the blood pressure drop, and an explicit recommendation.
- D(t) = |C_crit| − Σ Φ(T(t), c_i) counts how many cues are still unspoken. Φ is a guard that checks the live transcript for each cue.
- Update rule: V(t+Δt) = V(t) + [α_base + β_delay·I(t ≥ 15 ∧ (D > 0 ∨ Δt_silence ≥ 4.5)) + γ_crit·I(t ≥ 30 ∧ D > 0)]·Δt.

**Canonical state table** (conflicts resolved in §8):

| State | Trigger | BP (mmHg) | HR / rhythm | RR | SpO₂ | NEWS2 | Screen / sound | What Dr. Patel says |
|---|---|---|---|---|---|---|---|---|
| CALL_CONNECTED_BASELINE | 0 ≤ t < 15 s | 90/58 (88/54 at 10 s) | 108, sinus tachycardia | 22 | 94% | 5 | Amber; 440 Hz beep | "Dr. Patel on call for 4-West, go ahead with your SBAR." |
| HESITATION_DECOMPENSATING | t ≥ 15 s and (cues still missing or silence ≥ 4.5 s) | 84/50 | 122, multifocal PVCs | 26 | 92% | 7 | Flashing amber→red | "Hold on—telemetry is alarming on 4-West… what are the current vitals and critical labs right now?" |
| STABILIZING_VERIFIED | Potassium and BP cues both spoken before 30 s | 92/56 → 96/62 | 98, sinus | 18 | 96% | 3 | Green; alarms silenced | Orders 40 mEq IV KCl per 4-West protocol, 500 mL LR bolus, stat 12-lead ECG; "Read back orders." |
| CRITICAL_ALARM_STATE | t ≥ 30 s and cues still missing | 74/42 → 68/38 by 45 s | 136, unstable VT | 30 | 89% | 9 | Crimson; IEC 60601-1-8 880 Hz alarm | "Patient is in unstable VTach with BP 74/42! Activating Code/RRT to Bed 12—crash cart and stat K⁺ protocol ready!" |

The move to STABILIZING needs only the potassium and BP cues. The recommendation cue is scored after the call. The 880 Hz alarm is held back until 30 s of confirmed decline across several vital signs, so the simulation itself doesn't cause alarm fatigue.

**Route selection.** The nurse picks one of three routes: Notify On-Call Hospitalist, Activate Rapid Response Team, or Continue Routine Monitoring. `lib/rules.ts` checks the choice against `escalation_rules` using fixed rules only, with no LLM call. It returns the cited `policy_chunk_id` (`POST /api/attempts/:id/decision`).

**Read-back.** The nurse's read-back of the orders is scored against the `escalation_call` key (`sbar_section = 'READBACK'`) via `POST /api/attempts/:id/call/end`.

**Voice pipeline.**
- Primary speech-to-text: Deepgram **nova-3-medical** through a WebSocket proxy at `WS /api/voice/stream`.
  - Audio is captured with AudioWorklet as 16 kHz linear PCM, with `interim_results=true` and `endpointing=300`.
  - Recognition is boosted with keywords pulled from the scenario's `chart_lines`: potassium, 3.1, mEq/L, furosemide, systolic, dysrhythmia, bolus, Patel.
- Fallbacks: the browser Web Speech API, plus a transcript the nurse can edit or type.
- Number normalization ("three point one" → "3.1") runs on live transcripts, so a transcription slip can't trigger the 30-second penalty.
- Targets: under 500 ms median latency and under 5% word error rate on clinical terms (about 4.5%). Chrome Web Speech sits above 18% error and around 1,200 ms.
- `DEMO_MODE=true` replays recorded audio and LLM responses. It is a fallback only.

**Requirements:**
- FR-ES-1 to FR-ES-5.
- NFR-PERF-2: speech-to-text targets above.
- NFR-PERF-3: Dr. Patel's first words within 1.5 s median, never over 2.0 s.
- NFR-ACC-1: amber 440 Hz and crimson 880 Hz alarms, with screen-reader live regions.
- NFR-REL-1: all Playwright tests pass with `DEMO_MODE=true`.
- NFR-SEC-2: at most 60 LLM or voice requests per user per hour.

### 3.2 Pillar (b): Next-Gen NCLEX (NCJMM Layer 3) Cognitive Scoring

**Three frameworks are mapped on every attempt.**
1. **NCSBN Clinical Judgment Measurement Model (NCJMM)**, the scoring basis of the Next-Gen NCLEX since April 2023.
   - Layer 3 has six steps: (1) Recognize Cues, (2) Analyze Cues, (3) Prioritize Hypotheses, (4) Generate Solutions, (5) Take Action, (6) Evaluate Outcomes.
   - It is a measurement model, not a teaching model (Dickison, Haerling & Lasater, 2020). Tanner's model and the nursing process (ADPIE) remain the teaching frameworks.
2. **Handoff CEX** (Horwitz et al., 2013): six domains, each scored 1–9. Nurses with 5 years' experience or less averaged 6.9, versus 7.9 for more than 5 years.
3. **AACN Essentials (2021)**, Domains 1, 2 and 5. These matter for accreditation: CCNE Standard III, ANCC PTAP, and Joint Commission HR.11.04.01.

**Mapping table:**

| NCJMM step | Tanner | AACN (scored code → displayed code) | Handoff CEX | What failure looks like |
|---|---|---|---|---|
| 1 Recognize Cues | Noticing | 2.3c/2.3e → 2.2 | Content | **Missed cue**: potassium (Line #14), fall risk, or preferred language left out |
| 2 Analyze Cues | Interpreting | 1.3a/1.3b → 1.2 | Clinical Judgment | **Unlinked cue**: potassium stated without connecting it to furosemide and arrhythmia risk |
| 3 Prioritize Hypotheses | Interpreting (ranking) | 2.4c/2.5c → 2.2 | Organization/Efficiency | **Acuity inversion**: routine items reported before critical ones |
| 4 Generate Solutions | Responding | 2.5e/5.2c → 5.2 | Clinical Judgment | **Passive reporting**: no if-then plan, or wrong escalation route |
| 5 Take Action | Responding | 2.2/2.6b → 2.2 | Communication & Professionalism | **Vague execution**: unclear language, no read-back, hesitation |
| 6 Evaluate Outcomes | Reflecting | 2.7a/2.7b → 2.2 | Clinical Judgment | **No reassessment** after the fluid bolus |

**Scoring engine (`lib/scoring.ts`, `prompts/handoff-score.v2.md`, claude-sonnet-5-5, strict Zod/JSON output).**
- **Verdicts.** Each scored item gets covered, partial, missed, or blocked_by_unrecognized_cue. It also gets a word-for-word quote from the transcript, a one-line reason, and a confidence score C_item from 0 to 1.
- **Cause-and-effect scoring.** If the parent cue (`parent_cue_item_id`) is missed, the dependent item becomes `blocked_by_unrecognized_cue`, so the nurse isn't penalized twice. Line #14 is then highlighted red. If the parent cue was said but the follow-on analysis was missed, an amber badge reads "Cue Recognized, Analysis Omitted (NCJMM Step 2)".
- **Acuity inversion.** Each item's position in the transcript is τ_pos(c_i) = char_index(e_i)/|T|. If a routine item (critical = false) appears before a critical one, `acuity_inversion_flagged = true`.
- **Two-step quote check.** This catches quotes the model invented.
  - Step 1 normalizes numbers and wording, then looks for an exact match.
  - Step 2 slides a window across the transcript (w ∈ [0.8|S₁|, 1.2|S₁|]) and accepts a fuzzy Levenshtein match at or above τ_fuzzy: 0.86 by default, 0.90 for numbers.
  - If both fail, the item becomes `missed` with `needs_review = true`.
- **Confidence score.** C_item = 0.50·Similarity + 0.30·Keyword_Coverage + 0.20·Model_Logprob_Proxy.
- **Display (FR-HO-8).**
  - Show plain counts ("9 of 11 Key Facts Covered | 1 Critical Analysis Gap"), never pass/fail.
  - Show at most 3 Handoff CEX comments, and only the top two diagnostic cards up front.
  - Clicking a feedback card jumps to its chart line, and the reverse (FR-HO-6).

**Requirements:** FR-HO-1 to FR-HO-8. NFR-PERF-4: scoring under 12.0 s median, never over 20.0 s.

### 3.3 Pillar (c): Nurse Educator Cohort Vulnerability & Huddle Generator

**Why it matters.**
- 49% of 137 preceptors say balancing patient care with precepting is their biggest challenge (Florence Nightingale Foundation 2025, mostly NHS England).
- Units take on 10–15 new grads per cohort.
- Joint Commission HR.11.04.01 requires a competency check at orientation and at least every three years (effective January 2026).
- Nursing I-PASS raised how often hand-offs mentioned illness severity from 37% to 67% without making them longer.
- Resident I-PASS cut medical errors by 23% and preventable adverse events by 30% (Starmer et al., NEJM 2014).
- Vizient/AACN residency programs keep 89% of new nurses for a year, versus 76.2% nationally.

**Confidence-based review sorting (FR-ED-1):**

| Tier | Rule | Expected share | What happens |
|---|---|---|---|
| auto_approved | C_item ≥ 0.92 and the quote check passed | ~78% | Shown to the learner; approval logged for CCNE/PTAP |
| standard_sample | 0.70 ≤ C_item < 0.92 (includes `partial`) | ~15% | Goes into a spot-check queue |
| priority_review | C_item < 0.70, failed quote check, or a policy answer held for review | ~7% | Hidden from the learner; top of Dana's queue |

The sources claim this cuts manual grading by 75–80%. That is a design target, not a measured result.

**Cohort Vulnerability Index (`lib/educator.ts`).**
- Formula: CVI_u,k = (learners who missed / active learners) × w_critical, over the last 7 days.
- w_critical = 2.0 for life-threatening cues. The banner fires when CVI > 1.20, which means more than 60% of the cohort missed it.
- Demo case: 4 of 5 missed, so CVI = 1.60.
- Banner text: "Unit Alert (4-West Med-Surg): 4 out of 5 new grads (80%) missed pending lab results (K+ 3.1 mEq/L — NCJMM Recognize/Analyze Cues) during shift hand-offs this week. [Click to Generate 2-Minute Pre-Shift Huddle Quiz]".
- False alarms are suppressed in three stacked stages: FPR_final = FPR_raw × (1 − T_levenshtein) × (1 − C_confidence_gate) × (1 − D_cohort_clustering).

**Huddle generator (FR-ED-5).**
- Endpoint: `POST /api/educator/huddle-generate` with `{unitId, vulnerableStep, missedKeyItemId}`, which calls `prompts/huddle-generator.v1.md` (claude-sonnet-5-5).
- It may only use the chart lines that were missed and approved policy text.
- Output:
  - A **45-second script** for the charge nurse at the 07:00/19:00 shift change, citing the policy's title, version, and effective date.
  - **Two multiple-choice practice questions**: Q1 on recognizing and analyzing cues, Q2 on choosing and acting on the right response.
- Saved in `preceptor_weekly_digests` as `draft` until Dana clicks **Approve & Publish to Unit**.
- Target: under 2 minutes from spotting the problem to a published quiz (D3).

**Requirements:** FR-ED-1 to FR-ED-5; US-10, US-11, US-14, US-15.

### 3.4 Pillar (d): Live Policy Citation & Zero-Hallucination Audit Chip

**Why it matters.**
- **ECRI Top 10 Hazards for 2026:** ECRI's Executive Brief (released January 2026) ranks "1. The Misuse of AI Chatbots in Healthcare". ECRI CEO Marcus Schabacker, MD, PhD: "the algorithms cannot replace the expertise, education, and experience of medical professionals."
- **Wolters Kluwer survey (Feb 8–13, 2024):** 100 US hospital physicians were surveyed online. 91% said they "need to know the GenAI sourced materials were created by doctors and medical experts before using it in clinical decisions". This is a 2024 survey with only 100 respondents.
- **Firstup State of Nursing Communication Report (press release Jan 8, 2026):** 1,000 US hospital nurses were surveyed Sept–Nov 2025. It found "Nine in 10 (90%) of nurses have learned about new policies or procedures only after they took effect at least once," and 46% said it had happened several times or more.
- **Policy volume:** health systems hold 3,000+ policies (Yale New Haven), 4,000+ (Duke), and 8,000+ (Emory).
- **Three failure modes this pillar targets:**
  - The model answering from general knowledge instead of policy.
  - Citing an outdated policy version.
  - Citations that look right but don't support the sentence.

**Four-stage pipeline (`lib/retrieval.ts`, `POST /api/policy/ask`).**
1. **Version and unit filtering in SQL.**
   - Filter: `status = 'approved' AND superseded_by IS NULL AND unit_ids @> ARRAY[user.unit_id]`.
   - Approving v3.0 marks v2.0 as superseded in the same step.
2. **Hybrid search.**
   - Full-text search (`ts_rank_cd`, GIN index) and voyage-4 1024-dimension similarity search (pgvector HNSW) are combined with reciprocal rank fusion (k = 60): RRF(d) = 1/(60 + r_fts) + 1/(60 + r_vec).
   - The top 6 chunks go forward.
3. **Three-zone verification.**
   - **Zone A, silence gate.** If the best chunk's cosine similarity is below 0.72, stop before calling Claude. Result is `not_covered`, about 0.45 s median, with no generated text.
   - **Pass 1.** `prompts/policy-answer.v1.md` uses native document blocks with `citations: {enabled: true}`. It can return NOT_COVERED.
   - **Zone C, fast track.** A sentence is marked `supported` (`cosine_fast_track`) if:
     - its similarity to the cited chunk is ≥ 0.88, and
     - every dose and time interval in it appears word for word in the chunk.
     
     This covers about 60% of sentences, at 2.40–2.95 s median.
   - **Zone B, deep check.** Sentences scoring 0.72–0.88 go to Pass 2, `prompts/support-check.v1.md`, which returns structured JSON (about 6.80 s median, about 40% of sentences). Any `unsupported` sentence is removed and held (`held_for_review`).
   - Why Pass 2 exists: according to the sources, @anthropic-ai/sdk 1.0.0 won't accept native citations and structured output in the same request. Running both passes on everything took 6.5–12.0 s (8.40 s median).
4. **Audit Chip (`components/CitationChip.tsx`).** Each verified sentence gets a chip showing:
   - Policy title and slug ("High Fall-Risk Assessment & Post-Fall Protocol (POL-SAFE-014)")
   - Version and status ("v3.0 (Status: APPROVED | Superseded_By: NULL)")
   - Effective date and unit ("Effective: 2026-03-01 | Scope: 4 West Med-Surg")
   - Chunk ID and character range ("chk_8a41f92c (§3.2 Reassessment Intervals, chars 840–1,295)")
   - Similarity and rank scores ("0.942 | 0.0328 (Rank #1)")
   - Verification method
   - Model, prompt version, and audit_log ID

**Refusal screen.** A crimson shield reads "Unverified by Policy — Answer Refused: Your hospital's approved policies for [Unit Name] do not cover this question." No model-written text is shown.

**Chunking.** Policies are split on Markdown headers into chunks of about 300–500 tokens, with `section_path`, `char_start`, and `char_end`.

**Requirements:** FR-PQ-1 to FR-PQ-4; NFR-PERF-1 (canonical value in §7.2); US-8, US-9, US-12, US-13.

---

## 4. Target Competition Matrix (checked against official sources, as of Nov 3, 2026)

### 4.1 Summary matrix

| | Future Health Digital Innovation Challenge 2026 | NurseHack4Health (NH4H) 2026 Pitch-A-Thon | "Forward Nursing / Redesign Health" = Inventacare Break the Barrier → Redesign Spark |
|---|---|---|---|
| Organizer | Future Health – A Global Initiative by Abu Dhabi, run on Hack2skill; co-created with Microsoft, Inception, MBZUAI | SONSIEL, Johnson & Johnson, Microsoft; funded by the J&J Foundation | Inventacare with Redesign Health |
| **Status today** | **OPEN**; registration closes in 7 days | **CLOSED to new entries** (Sept 21, 2026) | **CLOSED** (Nov 1, 2026); Spark Cohort 1 also closed |
| Key dates | Registration 15 Oct–**10 Nov**; prototypes **20 Nov**; judging 20–30 Nov; GITEX **7–11 Dec 2026** | Applications May 1–**Sept 21** (passed); finalists picked Oct 9 (passed); finalist accelerator; **live virtual Pitch-A-Thon Nov 12** (watch only) | Aug 1–**Nov 1, 2026** (passed); finalists announced **Dec 1, 2026**; Spark entry Q1 2027 |
| Prize / funding | USD 105,000 (50k / 35k / 20k), plus a readiness assessment and a "potential pathway beyond the Challenge" | Official page: up to $400,000 total (the J&J page says $435K). Track 1 up to $225K, Track 2 up to $175K, Track 3 up to $35K | $8,000 cash ($5k / $2k / $1k) plus Spark (5 weeks, pitch to the Investment Committee, possible $1M+) |
| Who can enter | Individuals or teams of up to 5, from any country; lead and prize winners must be 18+; existing products allowed; any technology | **Teams must be nurse-led.** Tracks 1/2: a 501(c)(3) or equivalent (or a fiscal sponsor), all from one organization, with an executive sponsor, no vendors. Track 3: a US-registered startup founded by a nurse, with a bank account and under $50K raised | US or Canada (not Quebec), age 13+; individual or team; no background needed; no venture or strategic funding beyond seed. Spark itself targets people with under 5 years of tech experience |
| Clinical co-lead / student rules | None; mixed-discipline teams "encouraged" | A licensed nurse must lead. Students only under a licensed nurse lead (per D6; not on the official page) | None |
| Judging criteria | (1) Health impact and clinical relevance; (2) Technical depth and architecture; (3) Working solution and demo quality; (4) Responsible AI, safety and data governance; (5) Scalability and readiness to deploy; (6) Commercial viability and path to a pilot. No weights published | Criteria not published. Must-haves: grant spent on implementation, a sustainability plan, an executive sponsor (Tracks 1/2), and attending one info session | 100 points total; only "Barrier Statement – 10 points" could be found |
| IP | You keep your IP, but the Organiser gets a **right of first refusal**. Before you sell or exclusively license to anyone else, you must offer the Organiser the same terms, and it has 30 days to accept. How long this right lasts could not be confirmed | NH4H, J&J, Microsoft and SONSIEL "DOES NOT acquire any IP". Don't submit confidential information. The separate weekend hackathons ask you to post ideas on GitHub as open source | Could not be found |
| What you submit | A working prototype plus technical documentation, assumptions, and limitations; the top 3 present at GITEX | Application and pitch deck | One-page barrier statement plus an AI solution |

### 4.2 Which Future Health challenge statement fits

There are ten challenge statements across Fertility, Population Health, and Wellbeing. Only Challenge 01 loaded in full. Public repositories from other entrants confirm that **Challenge 06 is "Population and Workforce Health Early Warning"**. That is the best fit for the Cohort Vulnerability Index.

I couldn't retrieve the full text of Challenge 06 or the Wellbeing statements, so Phase 2 must not quote them. The official tagline is "From signals to solutions". Live sessions run every Thursday and are recorded.

### 4.3 Related opportunities (not among the three targets)

- **Future Health × MIT Solve Impact Challenge, 2nd edition.** Expressions of interest opened Oct 20–21, 2026, but only to receive updates. The theme, rules, and dates haven't been announced. The 1st edition gave out $300K: ThinkMD won $200K, and VectorCam and Huna won $50K each.
- D5 also lists Hack2skill's Build with AI tracks, UC Berkeley Big Ideas, Hollomon, and the NYU Entrepreneurs Challenge. **I did not re-check these; treat them as leads only.**

### 4.4 Entering several competitions, and existing IP

- Future Health accepts existing solutions, so the current ShiftReady codebase can enter. The right of first refusal does limit selling or exclusively licensing it for some period after the challenge.
- The NH4H Pitch-A-Thon takes no IP. NH4H weekend hackathons are open source by design, so only a non-core piece should ever go there.
- D5 records a decision to skip the Nov 1 Break the Barrier deadline. If nothing was submitted, there is no route into Spark in 2026.

---

## 5. Synthetic FHIR Sandbox Specification

### 5.1 How the synthetic records are built

- **Synthea v4.0.0** (Temurin JDK 21) runs offline and produces **FHIR R4 JSON** bundles: Patient, Encounter, Observation, MedicationRequest, Condition, AllergyIntolerance. Codes are LOINC and RxNorm.
- `scripts/synthea-to-chart.ts` turns each bundle, plus the scenario details layered on top, into:
  - a `patients` row (`fhir_bundle_json`, `chart_json`), and
  - **numbered `chart_lines` #1–#20** (`line_no`, section, label, value, `fhir_resource_ref`, `loinc_code`, `is_abnormal`).
- The chart shows (FR-HO-1): demographics, problems, scheduled and as-needed meds, allergies, vital-sign trends, resulted and pending labs, Morse Fall Scale, code status, and preferred language.
- Key lines:
  - **Line #8 = IV Furosemide 40 mg.**
  - **Line #14 = K⁺ 3.1 mEq/L [Pending → Resulted], LOINC 2823-3, `Observation/obs-k-31`.**
  - Badge format: "FHIR R4 Observation/obs-k-31 | LOINC 2823-3".

### 5.2 SMART on FHIR adapter (SHOULD tier)

- `lib/fhir-adapter.ts` reads `Patient/$everything` bundles.
- It publishes `.well-known/smart-configuration` with the scopes `openid`, `fhirUser`, `launch/patient`, and `patient/*.rs`.
- Endpoint: `GET /api/fhir/Patient/$everything?id=synthea_id`.
- Candidate test sandboxes: Medplum, SMART Health IT, HAPI FHIR, Epic Playground.
- **Rule:** the demo never depends on a live FHIR call. Bundles are cached when the database is seeded.

### 5.3 Seeded dataset (canonical)

- **3 scenarios** (see §8):
  - Bed 12, low potassium on a loop diuretic (from the sources).
  - A high-potassium scenario and a sepsis lab-trend scenario. Both are written in Phase 6; the sources have no data for them.
- **5 mock hospital policies.** POL-SAFE-014 (High Fall-Risk Assessment & Post-Fall Protocol) ships as **v2.0 (superseded) and v3.0 (approved, effective 2026-03-01)**, so there are 6 version records in total.
  - The v2.0 → v3.0 change: reassess every 2 hours instead of every 4.
  - Other topics the sources imply: critical lab value reporting, IV potassium replacement, rapid response/escalation, and reassessment after a fluid bolus.
- Units: "4 West Med-Surg" (main) and "3 North Telemetry" (example).
- Test sets:
  - `eval/golden-questions.json`: 30 questions. 15 are answerable, 10 are out of scope, and 5 target what changed from v2.0 to v3.0.
  - `eval/golden-transcripts.json`: 20 SBAR hand-offs audited by the FNP. They have planted Step 1/2/3 errors and traps for invented quotes.

---

## 6. Compliance Constraints and Governance

### 6.1 Non-negotiable constraints

| ID | Constraint | How it's enforced |
|---|---|---|
| NFR-PRIV-1 | No real patient health information is ever taken in, stored, sent, or used for training | 100% Synthea data; a "SYNTHETIC TRAINING PATIENT — NOT REAL PHI" banner on every screen |
| NFR-SAFE-1 | Never presented as decision support for real patients | Disclaimer; no bedside mode; educator approval step |
| NFR-SEC-1 | All service keys stay on the server | No secrets in the browser bundle (checked by a CI secret scan); row-level security on 100% of tables |
| NFR-SEC-2 | Rate limiting | At most 60 LLM or voice requests per user per hour |
| FR-AUTH-2 | Role-based access via Supabase row-level security | Learners see only their own attempts; educators see only their own unit |
| FR-LOG-1 | Append-only `audit_log` (only the server's service role can insert) | actor_id, flow, model, prompt_version, input_ref, retrieved_chunk_ids[], policy_version_ids[], verification_method, output_json, tokens, latency_ms, created_at |
| NFR-MAINT-1 | Versioned prompts; Drizzle migrations | Every output logs prompt_version, key_version, policy_version_id |
| WON'T | No writing back to an EHR, no real patient data, no autonomous bedside advice | Keeps the product outside HIPAA business-associate territory |
| NFR-COST-1 | Cost per session | At most $0.06 per full session; about $0.03 per Sonnet hand-off call at $2/$10 per 1M tokens (as recorded; not verified) |
| Synthetic data attestation | A Phase 5 deliverable | Based on NFR-PRIV-1 plus the Synthea origin of every `patients` row |

### 6.2 Regulatory alignment (as recorded, with corrections)

- **DoH Abu Dhabi.**
  - The clause numbers used in D3/D4/D5 come from DoH's **Responsible AI Standard**, not the AI Clinician Framework:
    - §3.1.1.1/§3.1.1.3: co-design
    - §3.1.1.2/§3.1.7.2: human in the loop
    - §3.1.2.1/§3.1.3.1: robustness
    - §3.1.4.4/§3.2.1.3: no training on production data
    - §3.1.6.1–§3.1.6.3: explainability
    - §3.2.1.2: audit logs and role-based access
  - The **AI Clinician Framework** (published Oct 21, 2026 at the Abu Dhabi Future Health Summit) covers research into AI systems that would do work normally requiring a licensed clinician.
  - So: describe ShiftReady as *consistent with the principles* of the AI Clinician Framework, and *mapped clause by clause* to the Responsible AI Standard (C-21).
- **US:** Joint Commission HR.11.04.01; CMS PSI 04 Failure-to-Rescue in the Hospital IQR program for FY2027; CCNE Standard III; ANCC PTAP; NCSBN NCJMM; ECRI's 2026 #1 hazard.
- **Later production path (after the pilot):**
  - Business associate agreements with Vercel, Supabase, Anthropic, and Deepgram.
  - SAML 2.0/Okta and Epic OAuth2 single sign-on.
  - Customer-managed encryption keys.
  - The sources claim "zero-retention API endpoints", but this hasn't been confirmed.
- **Evidence rules (from NH4H's Public Impact Intelligence, adopted project-wide):** "Evidence before publication", "Plans ≠ outcomes", "Unknown stays unknown". The seeded 4-West cohort data is always labeled as a synthetic benchmark.

---

## 7. Technical Baseline: Stack, Thresholds, APIs, Schema

### 7.1 Pinned stack (D2 §7; versions as recorded, not independently checked)

| Layer | Choice | Version |
|---|---|---|
| Runtime / package manager | Node.js LTS / pnpm | Node 24.x / pnpm 12.x |
| Framework | Next.js App Router + React | 16.4 / 19.3 (Vercel, `maxDuration = 300 s`) |
| Language / validation | TypeScript + Zod | TS 6.0.3 / Zod 3.24+ |
| State machine | XState | 5.19.x |
| UI | Tailwind CSS + shadcn/ui | Tailwind 4.3; WCAG 2.1 AA |
| Database / vectors / auth | Supabase PostgreSQL + pgvector | @supabase/supabase-js 2.118; HNSW 1024-d |
| ORM | Drizzle ORM + drizzle-kit | 0.45.x |
| LLMs | Anthropic Claude | @anthropic-ai/sdk 1.0.0; claude-sonnet-5-5 (scoring, policy answers, huddle), claude-haiku-5-5 (Dr. Patel) |
| Embeddings | Voyage AI | voyageai 0.4; voyage-4, 1024 dims |
| Speech-to-text | Deepgram | @deepgram/sdk 3.x; nova-3-medical |
| Synthetic data | Synthea | v4.0.0 (Temurin JDK 21) |
| Testing | Vitest + Playwright | Vitest 5.0 / Playwright 1.64 |

### 7.2 Canonical thresholds and targets

| Parameter | Canonical value |
|---|---|
| How often cues are checked | Every 500 ms |
| Hesitation trigger / silence trigger | t = 15 s / 4.5 s of silence |
| Critical trigger | t = 30 s (BP falls to 68/38 by 45 s) |
| Fuzzy quote match threshold | 0.86 default; 0.90 for numbers |
| Confidence tiers | ≥ 0.92 auto; 0.70–0.92 spot-check; < 0.70 priority review |
| Cohort banner trigger | CVI > 1.20 (w_critical 2.0; 7-day window; 30-day snapshots also kept) |
| Rank fusion | k = 60; top 6 chunks |
| Silence gate / fast track | similarity < 0.72 / similarity ≥ 0.88 plus every number matched |
| Policy answer speed (NFR-PERF-1) | Fast track ≤ 2.95 s; Pass 2 ≤ 6.80 s; refusal ≤ 0.45 s; overall < 3.5 s (all medians) |
| Speech-to-text (NFR-PERF-2) | < 500 ms median; < 5% clinical word error rate |
| Dr. Patel first words (NFR-PERF-3) | < 1.5 s median; never over 2.0 s |
| Hand-off scoring (NFR-PERF-4) | < 12.0 s median; never over 20.0 s |
| Test-set gates | Citation support ≥ 98.0%; out-of-scope refusal 100%; outdated-policy exclusion 100%; invented-quote rejection 100%; AI-vs-FNP agreement (Cohen's κ) ≥ 0.80 |
| Pilot gates | κ ≥ 0.80; < 5% real quotes wrongly rejected; ≥ 30-point gain in reporting critical cues; 75–80% less educator time; < 2 min to a published huddle |

### 7.3 API surface (D2 §6.3)

- `GET /api/scenarios?type=`
- `WS /api/voice/stream`
- `POST /api/attempts`
- `POST /api/attempts/:id/submit`
- `POST /api/attempts/:id/decision`
- `POST /api/attempts/:id/call` (server-sent events: Dr. Patel's reply, XState state, and V(t))
- `POST /api/attempts/:id/call/end`
- `POST /api/policy/ask`
- `GET /api/educator/dashboard?unitId=`
- `GET /api/educator/cohort-vulnerabilities`
- `POST /api/educator/reviews`
- `POST /api/educator/approve`
- `POST /api/educator/huddle-generate`
- `GET /api/fhir/Patient/$everything`
- `/api/health` (keep-alive ping)

### 7.4 Data model (D2 §6.1)

D2 says "18 tables" but lists 20 names (C-17):

`units`, `profiles`, `policies`, `policy_versions`, `policy_chunks`, `patients`, `chart_lines`, `scenarios`, `competency_frameworks`, `scoring_keys`, `scoring_key_items`, `escalation_rules`, `attempts`, `feedback`, `feedback_items`, `educator_reviews`, `learner_skill_snapshots`, `preceptor_weekly_digests`, `qa_answers`, `audit_log`

Key enums:
- `feedback_items.verdict`: covered | partial | missed | blocked_by_unrecognized_cue
- `triage_tier`: auto_approved | standard_sample | priority_review
- `qa_answers.status`: answered | not_covered | held_for_review
- `qa_answers.verification_method`: silence_gate | cosine_fast_track | sonnet_nli_pass2
- `preceptor_weekly_digests.status`: draft | approved_published
- `scoring_key_items.sbar_section`: S | B | A | R | READBACK

### 7.5 Repository, prompts, operations

- **App routes:** `app/(learner)`, `app/(educator)`, `app/api`.
- **Components:** ChartView, VoiceRecorder, VitalsTicker, FeedbackList, CitationChip, CohortVulnerabilityBanner.
- **`lib/`:** ai/{claude, voyage, deepgram}.ts, escalation-machine, scoring, retrieval, rules, educator, fhir-adapter, audit.
- **Other folders:** `content/`, `db/`, `scripts/` (synthea-to-chart, import-policies, seed, eval), `eval/`, `tests/`.
- **Prompts:** handoff-score.v2, oncall-persona.v1, policy-answer.v1, support-check.v1, huddle-generator.v1.
- **Operations:** a GitHub Actions job pings `/api/health` every 48 hours (Oct 25–Dec 15, 2026). This stops the Supabase free tier from pausing after 7 idle days. A local Docker/OrbStack snapshot is the backup.

### 7.6 Demo and pitch formats

- **3-minute portal video:**
  - 0:00–0:40 opening (co-lead)
  - 0:40–1:15 Flow 1
  - 1:15–1:50 Flow 2
  - 1:50–2:15 Flow 3
  - 2:15–2:35 Flow 4
  - 2:35–3:00 compliance/ROI
- **7-minute finals pitch plus 3 minutes of Q&A**, same order: 0:00–1:15; 1:15–2:45; 2:45–4:15; 4:15–5:15; 5:15–6:10; 6:10–7:00.
- D6's 10-slide outline carries forward, along with its three prepared judge answers: why not Epic or EHR training sandboxes, who is liable for hallucinations, and whether this adds to educators' inboxes.

### 7.7 Competitive landscape

**Tools already used in live care:**
- Epic: 1M+ AI nursing notes at UNC Health by June 2026.
- Oracle Health Clinical AI Agent: US release, September 2026.
- Ambience Nursing Suite: Cleveland Clinic pilot, April–June 2026.
- HCA + Google Cloud Nurse Handoff:
  - Google's blog says "Nurses testing the Nurse Handoff tool at one HCA Healthcare facility have rated it as 86% factual and 90% helpful."
  - Becker's Hospital Review (Sept 29, 2026) reports it was "in beta at eight hospitals in July" and expanded "to 15 additional Florida hospitals in September." The release "did not provide results measuring its effect on handoff time or patient outcomes."
- TigerConnect CareConduit.
- Duke, Emory, and Yale policy chatbots.
- Bodyswaps, HealthStream, and PowerDMS.

ShiftReady's niche is practice before the real thing, with no patient data.

**Market figures in the sources:**
- 6,100 US acute care hospitals.
- 38,000+ residents a year in 700+ Vizient/AACN hospitals.
- 167,083 ACGME residents.

**ROI anchors, from the 2026 NSI National Health Care Retention & RN Staffing Report (calendar-2025 data, 527 hospitals, 262,405 RNs):**
- "the average cost of turnover for a bedside RN is $60,090." That is the cost of each RN who leaves, not a value per nurse retained.
- "Each percent change in RN turnover will cost/save the average hospital an additional $295,000/yr."

---

## 8. Resolved Contradictions Register

| ID | Contradiction | Sources in conflict | Resolution | Reasoning |
|---|---|---|---|---|
| C-01 | NH4H: "attend Nov 12; enter in 2027" vs. a live 2026 entry | D3/D5 vs official NH4H page | **2026 entry CLOSED** (Sept 21). Nov 12 is watch-only; 2027 dates not announced | Official page; date has passed |
| C-02 | NH4H spending window: 2027 vs "Jan–Dec 31, 2026" | D5/D6 vs official 2026 page | **Unconfirmed.** The official text looks copied over from last year | Money can't be spent before the Nov 12, 2026 award |
| C-03 | NH4H total $400K vs $435K; accelerator start Oct 11/12/14, end Nov 6/9 | Official page vs J&J page vs D3/D5/D6 | Quote **"up to $400,000"** and the official Oct 14–Nov 9; note J&J's $435K | The program's own page wins |
| C-05 | "Forward Nursing / Redesign Health" closes December 2026 | D3/D5/D6 vs Inventacare, Redesign Spark, subagent findings | **Same competition as Break the Barrier; CLOSED Nov 1, 2026**; finalists Dec 1. "Forward Nursing" is a section heading in the RN Forward newsletter | Identical $1M+ / 5-week Spark description; no competition closing in December was found |
| C-06 | Break the Barrier target | D1/D6 (Nov 1 build) vs D5 (skip) | **Skipped**, per the later D5 | Newer and explicit |
| C-07 | Future Health deadline Nov 15 vs Nov 10 + Nov 20 | D6 and press vs Hack2skill, D3/D4/D5 | **Nov 10 registration is binding; prototype Nov 20.** Nov 15 doesn't apply | The official page lists only Nov 10 and Nov 20 |
| C-08 | Redesign "open to anyone" vs Spark "under 5 years tech experience" | D5 vs Spark page | Both true, at different stages | Different programs |
| C-09 | "Solo developer" vs "FNP co-lead on board" | D6 (Oct 24) vs D2/D3/D4 (Oct 25) | **FNP co-lead is on the team.** Name, license check, and written agreement are **not recorded** | Newer documents win |
| C-10 | Policy answer speed target: < 8.0 s vs < 3.0 s vs tiered | D1/D5/D6 vs D3/D4 vs D2 | **D2's tiered targets** (§7.2) | 8.0 s belonged to the abandoned two-pass MVP |
| C-11 | Speech-to-text: Web Speech baseline vs Deepgram required | D1 vs D2/D5 | **Deepgram required**; Web Speech or typing as fallback | The pivot removed the 10-day shortcut |
| C-12 | Fast track and weekly digest: later / "won't do" vs required | D1 and original MVP vs D2/D6 | **Both required** in the merged build | Latest spec |
| C-14 | State-table numbers: baseline NEWS2 4–5 vs 5; critical HR 132–138 / 136 / 138 and SpO₂ 88–91% / 89%; stabilized HR 98 / 98–102 / 100 | D3/D4 vs D2/D8 | **NEWS2 5; critical HR 136, SpO₂ 89%; stabilized HR 98** | D2's exact values |
| C-17 | "18 tables" vs 20 listed | D2 §5.1 vs D2 §6.1 | **20 tables**; Phase 4 fixes the label | The list itself is authoritative |
| C-18 | Schema names (`users` / `attempt_items` / `fts_vector` / `claude_nli_pass2`) vs D2 (`profiles` / `feedback_items` / `tsv` / `sonnet_nli_pass2`) | D4 vs D2 | **D2's schema and names** | D2 is the design document |
| C-20 | Handoff CEX 6th domain: "Humanistic Qualities/Professionalism" vs "Patient-Focused Attitude" | D1 vs D2/D3 | **"Professionalism (Humanistic Qualities / Patient-Focused Attitude)"**, stored as `professionalism` | Same idea |
| C-21 | DoH clauses credited to the AI Clinician Framework | D3/D4/D5 vs DoH sources | **Map clauses to the Responsible AI Standard; cite the Framework for principles only** | DoH-affiliated judges would notice the misattribution |
| C-22 | The 82% CEX variance breakdown; CEX journal (J Hosp Med vs BMJ Qual Saf); Boniatti journal (Crit Care Med vs Intensive Care Med) | D1 vs D4; D3 vs D4 | **Leave the breakdown out of judge materials; cite author and year without the journal** | Can't be settled without an outside lookup |
| C-25 | 22.7% described as a new-grad rate vs all newly hired RNs | D1/D8 vs D3/D4 | **2026 NSI report (527 hospitals, 262,405 RNs): "22.7% of all newly hired RNs left within a year," with first-year turnover making up 29.0% of all RN departures.** "Newly hired" includes both new grads and transfers | NSI's own wording |
| C-26 | 9%: "feel fully confident" / Lasater rubric vs 9.0% of 1,222 scoring acceptable on PBDS | D7/D8 vs D3/D4 | **9.0% of 1,222 new grads scored acceptable on PBDS (Kavanagh & Sharpnack, OJIN 2021)** | The guides get both the measure and the tool wrong |
| C-27 | "ALF occurs in over 51.5% of episodes" | D8 vs all others | **51.5% is the share of surveyed staff who hesitate; the ALF rate is 22.8% (Trinkle)** | D8 mixes up two statistics |
| C-28 | "$308,000 per malpractice claim" | D8 only | **Set aside; do not use** | No source given |
| C-29 | Firstup 90% figure: what it means and when | D4 body vs D4 table / D3 | **Firstup State of Nursing Communication Report (released Jan 8, 2026; fieldwork Sept–Nov 2025): 90% had learned of a policy change after it took effect at least once; 46% several times or more** | Original press release wording |
| C-30 | Seeded patients: 2 vs 3 | D2 vs Phase 6 plan | **3 scenarios** (Bed 12, high potassium, sepsis) | Your plan wins; Bed 12 stays as the flagship |
| C-31 | Policies: 6 vs "five to six" vs 5 | D2 vs D1 vs Phase 6 plan | **5 policies; 6 version records** | Fits every source |
| C-32 | Low-potassium flagship vs "hyperkalemia/sepsis" in your plan | D1–D8 vs your plan | Low potassium stays the flagship; the others are added | Different scenarios, not a conflict |
| C-33 | Maya/Dana/admin vs BSN Student / Nurse Educator / Clinical Reviewer | D2 vs Phase 3 plan | Mapping in §2.2; add a `clinical_reviewer` role | Covers both |
| C-34 | AACN domain codes vs sub-competencies | D2/D3 vs D1 | Score at sub-competency level; display the domain | Detail vs readability |
| C-35 | Silence gate: rank fusion + similarity vs similarity < 0.72 | D1 vs D2 | **Best-chunk similarity < 0.72**; rank fusion only for ordering | D2's version is simpler and testable |
| C-36 | Huddle: "two 75-second questions" vs "2 multiple-choice questions" inside a "2-minute huddle" | D1 vs D2 | **45 s script + 2 questions; huddle ≤ 2 min.** The 75 s is the learner's answering time, not huddle time | Otherwise the math doesn't work (45 + 150 > 120 s) |
| C-37 | Route label "On-Call Clinician" vs "On-Call Hospitalist" | D3 vs D2 | **"Notify On-Call Hospitalist"** | D2 wins |
| C-38 | Google Site has content vs is an empty draft | Your reference vs D6 and the metadata-only access | **Assume no unique content** until exported | Nothing could be read |

---

## 9. Phase 1 Gaps (things Phases 2–8 cannot make up)

1. Contents of all 10 Gemini share links (listed at the top).
2. Your claude.ai Project Knowledge files and earlier project chats.
3. Page content of Google Sites S1–S3.
4. The original "ShiftReady — Engineering Docs.pdf" and the other PDFs in §1.3.
5. The Clinical Co-Lead's name, license number and state, and a signed collaboration/IP agreement.
6. Whether a Hack2skill registration and team roster already exist, and which challenge statement was picked.
7. Whether anything was submitted to Break the Barrier before Nov 1.
8. Full text of Future Health Challenge 06 and the Wellbeing statements; Hack2skill's FAQ answers on data, IP, and submissions; how long the right of first refusal lasts.
9. Pricing and licensing model, royalty terms, and pilot sites. Phase 2 will have to build these from scratch and label them as proposals.
10. Clinical content for the high-potassium and sepsis scenarios.
11. Whether the model IDs, SDK 1.0.0's restriction on combining citations with structured output, and the pinned library versions are current. They are recorded as decisions but not checked externally.

---

## 10. Recommendations (for Phase 2 to act on)

1. **Register on Hack2skill for Future Health before Tue Nov 10, 2026.**
   - The lead must be 18+. Add the FNP co-lead.
   - Choose Challenge 06 unless the full Wellbeing text turns out to fit better.
   - This is the only live target; the prototype is due **Fri Nov 20**.
2. **Treat NH4H as a 2027 opportunity.**
   - Watch the Nov 12 Pitch-A-Thon.
   - Then either set up a Track 3 entity (US-registered, led by the FNP, under $50K raised, with a bank account) or partner with a 501(c)(3) nursing school or health system for Track 1.
   - Expect a window around May–September 2027. That is a guess based on the 2026 timeline, not confirmed.
3. **Remove "Forward Nursing / Redesign Health (Dec 2026)" from the active plan.**
   - Watch the Dec 1 finalist announcement, which only matters if something was submitted.
   - Watch Redesign Spark for a Cohort 2 call.
4. **Before accepting the Future Health terms, decide whether you can live with the right of first refusal** on selling or exclusively licensing the product, given your hospital licensing plans. Keep the core engine proprietary and out of open-source weekend hackathons.
5. **Downstream, use only the canonical values in §3, §7.2, and §8.** Never reuse the statistics set aside in C-26 to C-28.
6. **Label every outcome figure as a design target until the 15–20-student pilot measures it.** That includes 78% auto-approval, 75–80% time savings, the 60% fast-track share, and 4.5% word error rate.

---

## Caveats

- Statistics, model names, SDK behavior, and library versions are copied as they appear in the workspace documents. This phase only checked the competition facts, which DoH document the clauses belong to, the Redesign/Inventacare status, and a few evidence figures externally. The figures checked were NSI, ECRI, Wolters Kluwer, Firstup, and HCA/Google.
- Several official pages only partly loaded (Hack2skill's terms and FAQ, Inventacare). Facts taken from search snippets of those pages are marked as such above.
- The CNSA convention date (Nov 6, 2026), the Sacramento faculty roles, and the contact details come from the workspace documents and were not re-checked.

---

**I've stopped after Phase 1 and haven't started Phase 2.** To continue:
1. Paste or upload the contents of the 10 Gemini links listed at the top, plus any claude.ai Project Knowledge files or Google Site content that isn't in Drive.
2. Toggle **"Research OFF"**.
3. Reply **"NEXT"** to begin Phase 2.

---

## Sources

- [github](https://github.com/ArhamAzad2004/health-early-warning/issues/17)
- [ecri](https://assets.ecri.org/PDF/ECRI_Top_10_Health_Technology_Hazards_for_2026_Executive_Brief.pdf)
- [fiercehealthcare](https://www.fiercehealthcare.com/health-tech/ecri-flags-misuse-ai-chatbots-top-health-tech-hazard-2026)
- [wolterskluwer](https://www.wolterskluwer.com/en/news/gen-ai-clincian-survey-press-release)
- [firstup](https://firstup.io/press-releases/communication-failures-put-nurse-retention-patient-care-at-risk-new-survey-finds/)
- [prnewswire](https://www.prnewswire.com/news-releases/communication-failures-put-nurse-retention-patient-care-at-risk-new-survey-finds-302656105.html)
- [hack2skill](https://hack2skill.com/event/futurehealthchallenge/)
- [nursehack4health](https://nursehack4health.org/pat2026)
- [inventacare](https://www.inventacare.com/)
- [linkedin](https://www.linkedin.com/in/samuel-velazquez-ocello/)
- [redesignhealth](https://spark.redesignhealth.com/)
- [jnj](https://nursing.jnj.com/innovate-with-us/nurse-innovation-hackathons)
- [primeprogressng](https://primeprogressng.com/opportunities/https-apply-nursehack4health-org/)
- [cornell](https://gradcareers.cornell.edu/opportunities/break-the-barrier-to-healthcare-solutions-using-ai/)
- [hack2skill](https://hack2skill.com/event/futurehealthchallenge/tnc)
- [github](https://github.com/minasami/meds-signals)
- [medianet](https://newshub.medianet.com.au/2026/10/inaugural-future-health-impact-challenge-documentary-released-as-expressions-of-interest-open-for-second-challenge/177547/)
- [financialcontent](https://www.financialcontent.com/article/bizwire-2026-10-20-inaugural-future-health-impact-challenge-documentary-released-as-expressions-of-interest-open-for-second-challenge)
- [glamtainment](https://glamtainment.com/inaugural-future-health-impact-challenge-documentary-released-as-expressions-of-interest-open-for-second-challenge/)
- [healthtechdigital](https://healthtechdigital.com/future-health-challenge-awards-usd-300000-to-early-detection-and-population-health-sensing-tools-on-sidelines-of-world-health-assembly/)
- [aol](https://www.aol.com/articles/future-health-challenge-awards-usd-114500000.html)
- [newswire](https://www.newswire.co.kr/newsRead.php?no=1045235)
- [botucatuonline](https://botucatuonline.com/339176-future-health-lanca-desafio-mundial-para-impulsionar-a-inovacao-em-saude-direcionada-a-aplicacao-pratica)
- [doh](https://www.doh.gov.ae/-/media/Feature/Resources/Standards/2025/Responsible-AI-Standard-V1.ashx)
- [emirates247](https://www.emirates247.com/uae/doh-publishes-ai-clinician-framework-to-guide-responsible-research-into-ai-clinician-systems/6960)
- [doh](https://www.doh.gov.ae/en/research/landing-page)
- [tradearabia](https://tradearabia.com/News/488291/DoH-publishes-AI-Clinician-Framework)
- [blog](https://blog.google/innovation-and-ai/infrastructure-and-cloud/google-cloud/hca-healthcare-nurse-handoff-app/)
- [hcahealthcaretoday](https://hcahealthcaretoday.com/2026/07/21/hca-healthcares-strategic-approach-to-scaling-artificial-intelligence/)
- [beckershospitalreview](https://www.beckershospitalreview.com/healthcare-information-technology/innovation/hca-expands-ai-nurse-handoff-tool-to-15-more-hospitals/)
- [nsinursingsolutions](https://www.nsinursingsolutions.com/documents/library/nsi_national_health_care_retention_report.pdf)
- [nursehack4health](https://apply.nursehack4health.org/)
- [beehiiv](https://rnforward.beehiiv.com/p/epic-vs-everyone)
