# 01a_Manifest_Addendum_Gemini_and_Challenge06.md

Addendum to `01_Master_Context_Manifest.md`, as of Tuesday, November 3, 2026.
Where the two files disagree, this addendum wins. Phases 2-8 should treat both files together as the manifest.

---

## A1. Answers recorded from Sim (Nov 3)

| Item | Status |
|---|---|
| Clinical co-lead name, license, agreement | Deferred for now |
| Hack2skill registration | Not registered yet. Closes Tue Nov 10, 2026 |
| Break the Barrier submission | Nothing submitted. The Spark route through this competition is closed for 2026 |

---

## A2. Gemini coverage

All 10 links opened in Chrome. They are not 10 separate chats. They are branches of three conversations, so many of them share the same turns.

| Link | Branch | Contents | Coverage |
|---|---|---|---|
| d158d3e8d227 | Feature research | Fit check against Ambience, Duke, TigerConnect; first 4-feature spec | Read in full |
| 615a2af66258 | Feature research | 4-feature research report (same source as D1) | Turn list only; report treated as D1 |
| 3e70e733b693 | Audit | Teammate roles, mock scoring, Oct 24 audit and deep-dive plan | Read, except turns 9, 11, 12 |
| c424c40737be | Audit | Same as 3e70 up to turn 11 | Covered by 3e70 |
| 7ae597b0bfd4 | Audit report | Proposal audit (same source as D6) | First 50,000 of 55,724 characters read |
| 9b70efde3b8c | Strategy | Longest branch, 22 turns | Turns 3, 6-8, 10-17 and 21 read in full; turns 0-1 read in part |
| 2660319bf70a | Strategy | Same 22 turns as 9b70 | Turns 2, 4, 18, 19, 20 read here |
| c37e8831d149, e9b5d074b8ad, dfb016e2fcac | Strategy | Shorter copies of the same branch | Covered by 9b70 |

Not read in full:
- The remaining ~5,700 characters of 7ae5, which is the end of the pitch and judge Q&A content that D6 already carries.
- The remainder of the 67,543-character report in strategy turn 1, which is D5.
- 3e70 turn 9, which appears to be the same report as 7ae5 (matched by length and topic, not compared word for word).
- 3e70 turns 11 and 12, which restate turn 10 with added content.
- Interactive pages Gemini generated, such as Strategy Hub code. Only their summaries were visible.

---

## A3. Corrections to the manifest

### C-39: The clinical contact is a nursing student, not an FNP (supersedes §2.1, C-09)

In the last turn of the strategy branch, Sim said the person he knows is a nursing student at SMU, not a licensed RN. Earlier turns and D2, D3, D4 say "SMU FNP Clinical Co-Lead". The later statement wins.

**Rules for all later phases:**
- Team: Simranpal Singh (Technical Lead) and a Student Co-Lead / Co-Designer, a nursing student at Samuel Merritt University. Name pending.
- Never write "FNP", "RN", "licensed", "nurse-led", or "validated by a licensed clinician" about the current team.
- Never present D2, D3, D4 or the Gemini "SMU FNP" wording as fact. That includes the Final Strategy Report's "Verified (SMU FNP Lead)" status.
- The `clinical_reviewer` role stays in the product, but it is **unfilled**. Any sign-off block is blank until a licensed reviewer exists.
- The kappa ≥ 0.80 agreement gate and the 20 golden transcripts require a licensed reviewer, so they are **planned, not achieved**. Student review counts as usability and realism feedback only.

**Effect on competitions:**
- Future Health: eligible. No license rule.
- NH4H weekend hackathons: open to nursing students.
- NH4H Pitch-A-Thon tracks: not eligible without a licensed nurse lead.

**Also:** the nursing student cannot safely confirm orders, doses, or thresholds. A licensed RN or NP should review those before any claim of clinical accuracy is made.

### C-40: The "six design requirements" belong to Challenge 01, not ShiftReady's challenge

Gemini's list ("earlier, explainable risk identification", "culturally trusted", "lower-friction assessment", "safe triage and referral", "privacy by design", "demonstrable value") is taken from **Challenge 01, Male Reproductive Health**. It does not apply. Use §A4 below.

### C-41: IP terms

Gemini said you keep 100% with zero strings attached. Keep the manifest's reading of the Future Health terms: IP stays with the team, but the Organiser has a right of first refusal on a sale or exclusive license. Winning does not conflict with other competitions, but it may affect a later sale. Have a lawyer read the terms if a sale becomes real.

### C-42: Numbers from Gemini not to reuse

| Claim | Problem | Rule |
|---|---|---|
| "$840,000 in non-dilutive capital" | Doesn't add up, and most of those programs are closed or undecided | Do not use |
| "$5.19M" for "a 500-bed enterprise hospital system" | Conflicts with "typical / average hospital" elsewhere | Use "average hospital" only, and only after checking against NSI |
| 45 new grads → $613,920 loss | 45 × 0.227 × $60,090 = about $613,800 | Recalculate. The 35% retention boost is an assumption, so label it |
| "Clinical simulation is $3.25-4.44B; hospitals are 45.1% of buyers" | No source given | Do not use without a source |
| Hospital pricing ($25-50K per unit a year; $10-25K for a 90-day pilot), founder salary ($100-140K), per-seat royalties | Gemini estimates | Phase 2 may use them only as labeled assumptions |
| "33% to 89%", "92% agreement", "38% to 86%", "92.0% vs 48.5%" | Invented examples | Never present as results |
| "87.7% alarm reduction" (T 0.30, C 0.78, D 0.20) | Arithmetic is right; inputs are illustrative | Label as a modeled estimate |
| "Deploy in 24 hours", "no BAA ever" | Overstated. A pilot still involves learner data, security review, and a contract | Say "designed to avoid patient-data review" |

### C-43: IRB and testing

Gemini said informal testing needs no IRB. Reasonable for private product feedback, but not guaranteed. Before publishing results or advertising a study, or if testing runs through a school, ask that school's IRB. Keep tests anonymous and voluntary, and don't claim a formal pilot.

### C-44: MIT Solve theme

Gemini names the second Impact Challenge theme as "Building Anticipatory Health Systems". The manifest found no announced theme. Treat it as unconfirmed.

### C-45: Thresholds in Gemini vs. the manifest

The manifest's canonical values stand. Discard these older versions: refusal at cosine < 0.62; auto-approve at ≥ 0.90; CVI ≥ 0.50 unweighted; baseline NEWS2 4; BP 84/52 or 82/48; policy latency < 3.2 s. Note that CVI > 1.20 with weight 2.0 equals the same 60% miss rate; `partial` handling must be defined in Phase 3.

---

## A4. Future Health Challenge 06 (official text read from Hack2skill, Nov 3)

**Title:** Population and Workforce Health Early Warning (Population Health focus area).

**Question:** How to combine population, environmental, service and workplace signals to identify emerging health risks earlier and support timely, targeted preventive action.

| # | Requirement (paraphrased) | ShiftReady today | Gap to close |
|---|---|---|---|
| 1 | Combine at least two materially different signal types | Only simulation attempt data | **Major gap.** Add a second synthetic signal, such as incident reports, sickness absence, or staffing/shift data |
| 2 | Explainable anomaly detection: show the signals, places and time periods behind each alert | CVI compares against a fixed threshold | Add a baseline and a drill-down showing what drove the alert |
| 3 | Recommend a proportionate action, name the responsible role, show evidence and assumptions | Huddle generator with Dana's approval | Strong fit. Show role and assumptions explicitly |
| 4 | Aggregated views, small-cell suppression, role-based access, clear limits against employment or disciplinary use | Role-based access exists | **Gap.** "4 of 5 new grads" is a small cell. Set a minimum group size and add a no-disciplinary-use rule |
| 5 | Back-test on historical or simulated scenarios; report lead time, sensitivity, PPV, false alarms, data latency, and behavior with missing inputs | Eval gates cover scoring and RAG only | **Major gap.** Build a simulated back-test for the alert itself |
| 6 | Show impact: earlier intervention, fewer severe incidents, less sickness absence, better policy evidence | Turnover and failure-to-rescue story | Reframe around workforce and safety impact |

**Fit:** partial. Pillar (c) is the core entry; pillars (a), (b), (d) produce the signal and safety story. The submission must lead with early warning, not with nurse training.

**Other statements checked:** 09 Sustaining Healthy Behaviors is a poor fit. 10 Earlier, Safer Mental Wellbeing Support could not be opened, so its full text is unread. Population Health statements 04, 05, 07, 08 were seen by title only.

---

## A5. Facts from the chats that the manifest lacks

**Future Health**
- 2026 theme: "To Sense is to Predict". Frame ShiftReady as training nurses to sense signals earlier.
- Partners named in the chats: Mediclinic Middle East (Strategic), Burjeel Holdings (Associate), plus M42, PureHealth, Mubadala Bio, Institute for Healthier Living Abu Dhabi. Cited as co-creators: MBZUAI, Inception, Microsoft.
- Per the chats, not re-verified: one team per person, rosters lock at registration close, team members must stay active on event channels and checkpoints, and prizes are paid within 60 days less tax. Post-competition incubation terms are unpublished, so ask in writing before accepting.
- Bridge for Billions incubation program with Future Health: about 50 ventures, announced Oct 21, 2026.

**Decisions made in the chats**
- Skip Inventacare and merge the pre- and post-submission roadmaps into one build.
- Target a 3-minute video, using the old 90-second flow as its core.
- Open with a clinical problem intro. It must now be spoken as a student's perspective, not an NP's.
- Re-title Section 8 of the spec to "Technical Documentation, Architecture Assumptions, and Clinical Boundary Limitations".
- Remove Nov 1, Oct 31 and "Section 2/8" references. Restore the blanked MERIT OR values and equations in the Google Doc.
- Add a metrics strip to `/educator`.
- Sim told Gemini not to touch the Google Site. The Strategy Hub page is Gemini-generated.
- Competitive line: "Ambience is autopilot for the shift; ShiftReady is the flight simulator."

**Seed content (from the Engineering Docs, per the chats)**
- 2 patients in the original spec: Bed 12 plus one unnamed supporting patient. Manifest C-30 raises this to 3.
- 1 hand-off and 1 escalation scenario, both on Bed 12.
- 11-item Bed 12 scoring key, and about 30-50 policy chunks.
- Policy topics: Electrolyte Replacement/Hypokalemia, Rapid Response/Escalation, Fall-Risk Reassessment, IV Fluid Bolus, SBAR Hand-Off Standard, Telemetry Monitoring.
- Chart Line #11 is PVC ectopy on telemetry.
- Future scenario ideas: sepsis, post-op hemorrhage, respiratory failure.

**Real vs. synthetic in a hospital pilot:** patient charts stay synthetic. Hospital policies and cohort analytics become real. Scope that as learner data needing privacy controls.

**Commercial and legal ideas (Phase 2 input, not legal advice)**
- No company needed to enter Future Health. Form an LLC or C-corp when money or NH4H Track 3 requires it.
- A simple written prize-split or role agreement between teammates is worth having before Nov 10.
- Acquisition structure: upfront cash, revenue share or earn-out, and milestone bonuses. Protections to seek: gross revenue basis, audit rights, and minimum sales or reversion clauses.
- Possible acquirers named: Elsevier, Wolters Kluwer, Laerdal.
- Competing simulation tools named: Laerdal SimMan, Gaumard HAL, Shadow Health, vSim, UbiSim.

---

## A6. High-potassium and sepsis scenario content

These scenarios do not exist in any Drive document or Gemini chat. Only the hypokalemia Bed 12 case is written.

They will be drafted in Phase 6 from general clinical knowledge, using synthetic data, and marked "Draft: not clinically reviewed". A licensed RN or NP should review them before they're shown as clinically accurate.

---

## A7. Open before Phase 2

1. Does any working ShiftReady code exist today? The chats describe both a "90%-built" product and "only a proposal and slides". The plan differs a lot with 17 days to the Nov 20 deadline.
2. Which second signal should Challenge 06 use?
3. Will a licensed reviewer be recruited? If not, Phases 2 and 5 must plan around an unfilled role.

### Dates
- Fri Nov 6: CNSA convention, reported in the chats and not re-checked. Also a chance to find a licensed reviewer.
- Tue Nov 10: Hack2skill registration closes.
- Thu Nov 12: NH4H Pitch-A-Thon, watch only.
- Fri Nov 20: prototype and documentation due.
