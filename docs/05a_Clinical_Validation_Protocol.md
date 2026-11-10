# 05a_Clinical_Validation_Protocol.md

ShiftReady clinical validation protocol, version 1.0, Tuesday, November 3, 2026.
Implements the current `03_SRS.md` and `04_SDD_and_Architecture.md`. No outside research was used.

> **DRAFT: NOT CLINICALLY REVIEWED.** Sim and Claude wrote this rubric. No licensed clinician has reviewed it. Nothing here is clinical guidance, and nothing here may be called clinically validated.

---

## 1. Status and scope

| Item | Status on Nov 3, 2026 |
|---|---|
| Licensed clinical review | Not done. Reviewer role is unfilled |
| Bed 12 route | Hospitalist and Rapid Response are both accepted, not graded as clinical truth |
| Rapid Response in Bed 12 | Activated by Dr. Patel when pressure falls below 90 |
| Clinical boundary | Restricted technical demonstration with unreviewed clinical content. Dr. Patel gives no treatment orders, and vitals don't improve from talking. Clinical-reasoning feedback, mock policies, and huddles stay enabled, unreviewed, and labeled |
| Reused code | None from Sim's earlier study tool, as Sim stated Nov 3 |

This protocol has three levels of evidence. They must never be merged in reporting.

| Level | Who | What it can show | What it can't show | Nov 20? |
|---|---|---|---|---|
| A. Engineering benchmark | Script against a written key | The software follows the key consistently | That the key is clinically right | Yes |
| B. Usability feedback | Nursing student and voluntary classmates | Whether it's clear, realistic-feeling, and usable | Clinical accuracy or learning effect | Yes, if people take part |
| C. Clinical validation | Licensed RN or NP | Whether content and scoring are clinically sound | Real-world outcomes | No, future |

---

## 2. Draft Bed 12 hand-off scoring key

This fills the gap found in Phase 4, since no project file listed the 11 items. Phase 6 must use these IDs.

Lines #8, #9, #11, and #14 come from the source documents. This key also fixes three new lines for Phase 6: **#2** primary problem, **#5** preferred language, and **#10** blood pressure trend.

`urgency_class`: H1 is `intro`. H3, H8, H9, and H11 are `routine`. All others are `urgent`. Only a routine item before an urgent one flags acuity inversion.

| ID | Key item | SBAR | Line | Critical | NCJMM step | Parent | Cue family |
|---|---|---|---|---|---|---|---|
| H1 | States Bed 12 and why the patient is admitted | S | #2 | No | Recognize Cues | None | `handoff_completeness` |
| H2 | Reports the low or falling blood pressure | S | #10 | Yes | Recognize Cues | None | `deterioration_recognition` |
| H3 | States IV furosemide 40 mg | B | #8 | No | Recognize Cues | None | `medication_safety` |
| H4 | Reports potassium 3.1 and the pending repeat BMP | A | #14 | Yes | Recognize Cues | None | `deterioration_recognition` |
| H5 | Links low potassium and the loop diuretic to dysrhythmia risk | A | #14 | Yes | Analyze Cues | H4 | `deterioration_recognition` |
| H6 | Reports PVCs on telemetry | A | #11 | Yes | Recognize Cues | None | `deterioration_recognition` |
| H7 | Names hemodynamic or electrolyte instability as the top concern | A | #10 | Yes | Prioritize Hypotheses | H2 | `deterioration_recognition` |
| H8 | Reports high fall risk, Morse 65 | B | #9 | No | Recognize Cues | None | `fall_safety` |
| H9 | States preferred language | B | #5 | No | Recognize Cues | None | `handoff_completeness` |
| H10 | Gives an if-then plan, including when to call the provider | R | #10 | Yes | Generate Solutions | H2 | `deterioration_recognition` |
| H11 | States what to follow up and reassess, including the repeat BMP and blood pressure | R | #14 | No | Evaluate Outcomes | H4 | `deterioration_recognition` |

The seeded CVI demo uses H4, the pending-potassium cue.

### 2.1 Framework codes and keywords

| ID | AACN scored | AACN shown | CEX domain | Keywords for the absence check |
|---|---|---|---|---|
| H1 | 2.3c | 2.2 | content | bed 12, admitted, heart failure |
| H2 | 2.3e | 2.2 | content | blood pressure, pressure, bp, systolic, hypotensive |
| H3 | 2.3c | 2.2 | content | furosemide, lasix, diuretic |
| H4 | 2.3e | 2.2 | content | potassium, k, 3.1, bmp |
| H5 | 1.3a | 1.2 | clinical_judgment | arrhythmia, dysrhythmia, rhythm, ectopy, torsades |
| H6 | 2.3e | 2.2 | content | pvc, pvcs, telemetry, ectopy |
| H7 | 2.4c | 2.2 | organization | main concern, priority, worried, unstable |
| H8 | 2.3c | 2.2 | content | fall, morse, 65 |
| H9 | 2.3c | 2.2 | content | language, interpreter, speaks |
| H10 | 2.5e | 5.2 | clinical_judgment | if, call, notify, provider, hospitalist |
| H11 | 2.7a | 2.2 | clinical_judgment | recheck, reassess, repeat, follow up |

---

## 3. Draft escalation call key

| ID | Key item | SBAR | Critical | NCJMM step | Parent | Live cue? |
|---|---|---|---|---|---|---|
| C1 | Tells Dr. Patel potassium 3.1 | A | Yes | Take Action | None | Yes |
| C2 | Tells Dr. Patel the blood pressure and its drop | S | Yes | Take Action | None | Yes |
| C3 | Gives an explicit recommendation or request | R | Yes | Generate Solutions | None | No, scored after the call |
| C4 | Repeats back what Dr. Patel asked | READBACK | Yes | Take Action | None | No, scored after the call (Should) |

| ID | AACN scored | AACN shown | CEX domain | Line | Cue family | Keywords |
|---|---|---|---|---|---|---|
| C1 | 2.2 | 2.2 | communication | #14 | `deterioration_recognition` | potassium, k, 3.1 |
| C2 | 2.2 | 2.2 | communication | #10 | `deterioration_recognition` | blood pressure, bp, systolic, pressure |
| C3 | 5.2c | 5.2 | clinical_judgment | #10 | `deterioration_recognition` | recommend, need, come, see, orders |
| C4 | 2.6b | 2.2 | communication | None | `deterioration_recognition` | stay, patient, coming, team |

Route choice is scored separately by `lib/rules.ts`, with no model involved.

| Option | Result | Feedback |
|---|---|---|
| Notify On-Call Hospitalist | `accepted` | Cites the escalation policy; call opens |
| Activate Rapid Response Team | `accepted` | Cites the policy; call opens |
| Continue Routine Monitoring | `incorrect` | Cites the policy; learner must choose again |

**For the reviewer:** NEWS2 is 7 at the start of the call, and pressure falls below the mock RRT threshold within seconds. Developers can't decide the right route, so both call routes are accepted until a licensed reviewer does.

---

## 4. NCJMM Layer 3 rubric

| Step | Clinical cue | Covered | Partial | Missed | Failure label |
|---|---|---|---|---|---|
| 1 Recognize Cues | K⁺ 3.1 and pending BMP (H4) | Value and pending status both stated | One stated, or "potassium is low" with no value | Neither stated | Missed cue |
| 2 Analyze Cues | K⁺, furosemide, rhythm risk (H5) | Connects the low potassium to rhythm risk | Mentions risk with no link to the cause | Fact stated alone | Unlinked cue |
| 3 Prioritize Hypotheses | Instability first (H7) | Names it as the main concern | Concern implied, not stated | Not raised as a concern | Acuity inversion |
| 4 Generate Solutions | If-then plan (H10) | Trigger and action both stated | Action with no trigger | No plan | Passive reporting |
| 5 Take Action | Clear call and read-back (C1, C2, C4) | Clear, specific, complete | Vague value or incomplete read-back | Not said | Vague execution |
| 6 Evaluate Outcomes | Reassessment (H11) | What to recheck, and when | What, with no timing | Nothing stated | No reassessment |

**Code-owned rules:**
- A missed parent turns its child into `blocked_by_unrecognized_cue`.
- H4 covered with H5 missed shows "Cue Recognized, Analysis Omitted (NCJMM Step 2)".
- An item with `urgency_class = routine` quoted before an `urgent` item sets acuity inversion. Opening with who and why (H1) never does.

NCJMM is a measurement model. ShiftReady uses it to organize feedback, and this isn't an official NCSBN tool or an NCLEX predictor.

---

## 5. SBAR grading matrix

Results are counts, such as "9 of 11 Key Facts Covered | 1 Critical Analysis Gap". There's no grade, pass, or fail.

| Section | Items | Good performance | Common gap | Shown to learner |
|---|---|---|---|---|
| Situation | H1, H2 | Who, why here, what's wrong now | Starts with history | Missed critical item first |
| Background | H3, H8, H9 | Relevant meds, risks, and needs | Skips fall risk or language | Coverage count |
| Assessment | H4, H5, H6, H7 | Findings, meaning, top concern | Lists facts with no meaning | Diagnostic card |
| Recommendation | H10, H11 | Plan and follow-up | Ends with no plan | Diagnostic card |
| Repeat-back | C4 | Repeats the request | Partial repeat | Item result |

### 5.1 Verdict rules

| Verdict | Rule | Quote needed? |
|---|---|---|
| `covered` | Every required element is present | Yes, verified |
| `partial` | Some required elements are present | Yes, verified |
| `missed` | Not present, confirmed by the absence check | No |
| `blocked_by_unrecognized_cue` | Set by code when the parent is missed | No |

### 5.2 Worked example

Illustrative transcript: "Bed 12 is here for heart failure. He's on IV Lasix. Potassium was 3.1 and a repeat BMP is pending. He's a fall risk. Pressure is 90 over 58."

| Item | Verdict | Why |
|---|---|---|
| H1 | covered | Bed and reason stated |
| H2 | partial | Value stated, but no sense of a drop |
| H3 | partial | Drug and route stated, no dose |
| H4 | covered | Value and pending status stated |
| H5 | missed | Potassium stated with no link, so the "Analysis Omitted" badge shows |
| H6 | missed | PVCs not mentioned |
| H7 | missed | No concern named |
| H8 | partial | Fall risk stated, no score |
| H9 | missed | Language not stated |
| H10 | missed | No plan |
| H11 | partial | Pending BMP noted, but no reassessment plan |

The routine fall-risk item comes before the blood pressure, so acuity inversion is flagged.

### 5.3 Handoff CEX comments

Comments are labeled "Informed by Handoff CEX". ShiftReady doesn't produce a validated CEX score.

| Domain | Comment focus |
|---|---|
| Setting | Not scored from a transcript; omitted unless the learner mentions interruptions |
| Organization | Order and structure |
| Communication | Clear language, read-back |
| Content | Key facts |
| Clinical Judgment | Anticipation and plans |
| Professionalism | Responsibility transfer and tone |

---

## 6. Level A: engineering benchmark

### 6.1 Test set

`eval/golden-transcripts.json` holds 20 transcripts, written with a verdict for each item.

| Group | Count | Tests |
|---|---|---|
| Strong hand-offs | 4 | No false misses |
| Step 1 errors | 4 | Missed cues, blocking |
| Step 2 errors | 4 | "Analysis Omitted" |
| Step 3 errors | 4 | Acuity inversion |
| Invented-quote traps | 4 | Quote rejection |

### 6.2 Measures

| Measure | Definition | Gate |
|---|---|---|
| Item agreement | Items matching the written key / all items | Design target ≥ 90%, proposed here |
| Critical cue recall | Planted critical misses found / all planted critical misses | Design target ≥ 95%, proposed here |
| Invented-quote rejection | Rejected / planted | 100% (REQ-NONFUNC-014) |
| Inversion detection | Flags found / planted | Report result |
| Tier split | Share in each tier | Report result; 78%, 15%, and 7% are design estimates |

Cohen's kappa is **not** reported at this level, since it needs a licensed reviewer as the second rater.

Write the labeled cases before tuning, record the expected result for every item, and keep 5 transcripts and 8 questions as an unseen holdout. Add adversarial cases: wrong values containing keywords, paraphrases, and negation. Sim labels support by hand, so the verifier isn't grading itself.

**Required reporting sentence:** "Engineering benchmark against a project-written answer key. Not clinical validation."

---

## 7. Level B: student usability

### 7.1 Size and naming

Target 15-20 participants if classmates volunteer. The plan still works with fewer, so report the actual number. Call this a **usability check**, never a pilot, study, or trial.

### 7.2 Conduct rules

- Take part voluntarily, with no pressure from friends, instructors, or grades.
- Collect no names, school IDs, or health information.
- Use a pseudonymous tester login.
- Don't test during clinical shifts or class activities.
- Use the synthetic Bed 12 case only.
- Don't recruit through a school, or plan to publish, without first asking that school's IRB.
- Delete tester data on request, and by January 31, 2027 at the latest.

### 7.3 Script to read

> "This is a student project, not a school study or a test of you. It uses a fake patient. It takes about 10 minutes, you can stop any time, and I won't record your name. Your voice goes to a speech service to make a transcript, and your typed or spoken words go to an AI service for feedback. Please don't mention real patients. The clinical content hasn't been reviewed by a licensed clinician, so don't use it to learn real practice. Okay to continue?"

### 7.4 Session

| Minutes | Activity |
|---|---|
| 1 | Read the script, sign in |
| 3 | Hand-off attempt 1 |
| 2 | Read feedback |
| 2 | Escalation call |
| 1 | Optional hand-off attempt 2 |
| 1 | Scorecard |

### 7.5 Scorecard

Tester ID: ________  Date: ________  Speech path: Deepgram / browser / typed

Circle one: 1 strongly disagree, 2 disagree, 3 neutral, 4 agree, 5 strongly agree.

| # | Statement | Rating |
|---|---|---|
| 1 | I understood what to do without help | 1 2 3 4 5 |
| 2 | The chart was easy to read | 1 2 3 4 5 |
| 3 | The feedback showed me what I missed | 1 2 3 4 5 |
| 4 | Clicking feedback to reach the chart line was useful | 1 2 3 4 5 |
| 5 | The call felt like pressure in a useful way | 1 2 3 4 5 |
| 6 | The call felt too stressful | 1 2 3 4 5 |
| 7 | Dr. Patel's replies made sense | 1 2 3 4 5 |
| 8 | The voice transcript was accurate enough | 1 2 3 4 5 |
| 9 | I'd use this to practice | 1 2 3 4 5 |

Most confusing moment: ______________________________
Anything that felt unrealistic: ______________________________
One thing to change: ______________________________

These statements are written for this project and aren't a validated instrument.

### 7.6 Filled from the app

| Measure | Attempt 1 | Attempt 2 |
|---|---|---|
| Key facts covered, out of 11 | | |
| Critical gaps | | |
| H4 result | | |
| Time to both critical cues | | |
| Final call state | | |

### 7.7 Reporting rules

- State the actual number of participants.
- With under 10 participants, report counts and comments, not percentages.
- Never present attempt 1 to attempt 2 change as a learning effect. It's the same case seen twice, with no comparison group.
- Say "usability feedback from nursing students", never "validated by".
- Report stress concerns honestly, including item 6.
- The manifest's future gates, such as a 30-point gain, don't apply here.

### 7.8 Stop rules

Stop the session if someone becomes upset, or if a real patient is mentioned. For a real-patient mention, delete that transcript. Stop all testing and fix the app if the refusal screen fails or a tester sees another person's data. If feedback is held, an educator account must resolve it through the review queue. A held item with no way to resolve it also stops testing.

---

## 8. Nursing student realism review

Time is about 45 minutes, per `02a`.

| May comment on | May not sign off on |
|---|---|
| Whether wording feels natural to a learner | Orders, doses, or thresholds |
| Whether the task is clear | Correct route |
| Whether it resembles their school simulations | Scoring accuracy |
| Whether feedback is understandable | NEWS2 or deterioration values |

Student acknowledgment, usability input only:

| Field | Entry |
|---|---|
| Name or pseudonym, with permission | |
| Content version reviewed | |
| Date | |
| Statement | "I gave learner feedback only. I didn't confirm clinical accuracy." |

---

## 9. Clinical Reviewer sign-off block

**Leave blank until a licensed RN or NP has actually done this review.** No one else may complete it, and no sample row belongs in `reviewer_signoffs`.

| Field | Entry |
|---|---|
| Reviewer name | |
| Credential | |
| License state and number, checked on the state's public lookup | |
| Current practice area | |
| Conflicts of interest | |
| Review date | |
| Content version | |

| Item to review | Accept | Accept with changes | Reject | Notes |
|---|---|---|---|---|
| Bed 12 chart lines | ☐ | ☐ | ☐ | |
| Hand-off key H1-H11 | ☐ | ☐ | ☐ | |
| Call key C1-C4 | ☐ | ☐ | ☐ | |
| Route choice and policy basis | ☐ | ☐ | ☐ | |
| Any order set proposed for later versions, such as IV potassium or fluid boluses | ☐ | ☐ | ☐ | |
| Vital sign paths and NEWS2 values | ☐ | ☐ | ☐ | |
| 15-second and 30-second teaching timing | ☐ | ☐ | ☐ | |
| Mock policies | ☐ | ☐ | ☐ | |
| Huddle sample | ☐ | ☐ | ☐ | |
| Hyperkalemia scenario | ☐ | ☐ | ☐ | |
| Sepsis scenario | ☐ | ☐ | ☐ | |

Reviewer signature: ______________________  Date: ____________

### 9.1 Level C plan

Once a reviewer exists:

1. The reviewer completes this block.
2. The reviewer grades the 20 transcripts blind to AI output.
3. Compute κ = (pₒ − pₑ) / (1 − pₑ), where pₒ is observed agreement and pₑ is chance agreement. Example: pₒ 0.90 and pₑ 0.60 give κ 0.75.
4. The target from the manifest is κ ≥ 0.80. Report the result even if it misses.
5. Only then may a claim name a licensed reviewer, and only for the version reviewed.

Any content change after sign-off reopens review for that item.

---

## 10. Approved claim language

| Allowed now | Not allowed |
|---|---|
| "Not clinically reviewed" | "Clinically validated" |
| "Tested against a project-written benchmark" | "Accurate" with no scope |
| "Usability feedback from nursing students" | "Nurse-led" or "nurse-approved" |
| "Scoring organized around NCJMM Layer 3" | "NCSBN-approved" or "predicts NCLEX" |
| "Training simulation on synthetic patients" | "Improves patient outcomes" |
