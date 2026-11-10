# 06b_Pitch_and_Demo_Script.md

ShiftReady pitch deck blueprint and demo scripts for Future Health Challenge 06, version 1.0, Tuesday, November 3, 2026.
No outside research was used.

---

## 1. Rules for these materials

| Rule | Detail |
|---|---|
| Lead story | Workforce early warning, then training |
| Measured results | Show only real numbers, labeled measured |
| Fill-ins | `[RESULT: ...]` means insert the real number from the final run. If it doesn't exist, cut the line |
| Feature status | Show only what runs. Mark anything else Planned |
| Synthetic label | Visible in each app shot |
| Replay | If `DEMO_MODE` footage is used, keep the "Replay" label on screen |
| Team | Say "software engineering student" and "nursing student". Never imply a license |
| Partners | Don't use Future Health, hospital, or vendor logos as endorsements |
| Student name and school | Use only with written permission |

This video changes the manifest's segment order, because Challenge 06 needs the early warning first.

---

## 2. Slide-by-slide deck

### Slide 1: Title
- **Headline:** ShiftReady: an early warning for hospital workforce readiness
- **Visual:** Alert banner over the 4-West dashboard, labeled synthetic
- **Say:** "We help nurse educators see a readiness gap before it reaches a patient."
- **Criterion:** Health impact

### Slide 2: The problem
- **Headline:** The warning signs sit in separate places
- **Visual:** Training records and incident logs as two unconnected streams
- **Evidence:** 9.0% of 1,222 new nurses scored acceptable on a readiness assessment. 22.7% of newly hired RNs left within a year. 51.5% of 105 surveyed staff hesitate to call Rapid Response.
- **Say:** "Each signal looks small alone. Together, they're a warning."
- **Criterion:** Health impact

### Slide 3: Why it matters
- **Headline:** Late escalation costs lives and nurses
- **Evidence:** Delayed rapid-response calls had aOR 1.79 for death in the MERIT analysis. Each bedside RN departure costs an average of $60,090.
- **Visual:** Bed 12 trend: falling pressure, potassium 3.1, new PVCs
- **Criterion:** Health impact

### Slide 4: The solution
- **Headline:** Sense, diagnose, warn, act
- **Visual:** Loop diagram: practice → diagnosis → Unit Early Warning → approved huddle
- **Say:** "Practice creates a signal. An educator turns it into action."
- **Criterion:** Working solution

### Slide 5: Early warning
- **Headline:** Two signals, one explainable alert
- **Visual:** Drill-down with cue-miss trend, incident baseline, and thresholds
- **Rules shown:** One signal is a quiet Watch. Two signals in the same family make an Alert.
- **Criterion:** Technical depth, Challenge 06 items 1-3

### Slide 6: Practice engine
- **Headline:** The patient responds to what the nurse says
- **Visual:** Call screen in hesitation next to NCJMM diagnostic card
- **Say:** "Code owns the vitals. The model can't change them."
- **Criterion:** Technical depth

### Slide 7: Safety
- **Headline:** Source or silence
- **Visual:** Audit Chip beside the refusal shield
- **Points:** Superseded policies are filtered out. Unsupported text is withheld. Failures end in no answer.
- **Context:** ECRI ranks misuse of AI chatbots as its top health technology hazard for 2026.
- **Criterion:** Responsible AI

### Slide 8: Proof
- **Headline:** Tested on simulated scenarios
- **Table:** `[RESULT: sensitivity]`, `[RESULT: PPV]`, `[RESULT: false alarms per 26 control weeks]`, `[RESULT: median lead time]`, `[RESULT: Signal B outage behavior]`
- **Required footnote:** "Synthetic back-test. The generator and alert rule share assumptions, so this tests the logic, not real-world prediction."
- **Criterion:** Working solution, Challenge 06 item 5

### Slide 9: Privacy and limits
- **Headline:** What we built in, and what we haven't proven
- **Left:** Group suppression, role-based access, no disciplinary use, synthetic data
- **Right:** Not clinically reviewed. No hospital testing. Fairness not measured. Licensed review is next.
- **Criterion:** Responsible AI, Challenge 06 item 4

### Slide 10: Path to pilot
- **Headline:** From prototype to first pilot
- **Visual:** Usability → licensed clinical review → nursing program evaluation → paid unit pilot
- **Modeled value:** "One avoided RN departure is worth an average of $60,090. Our pricing assumption of up to $50,000 per unit a year is untested."
- **Team:** Simranpal Singh, software engineering student, plus a nursing student co-designer, if confirmed
- **Ask:** "Introductions to nursing educators and clinicians who can review this work."
- **Criterion:** Commercial viability, scalability

---

## 3. Three-minute video script

The script runs about 300 words, or roughly 100 words per minute, which leaves room for app audio and pauses. Record the app first, then fit narration to it.

| Time | Speaker | Narration | On screen |
|---|---|---|---|
| 0:00-0:30 | Student Co-Lead | "As a nursing student, I've learned that exams and real clinical moments are very different. When a patient starts to slip, you have to notice, connect the clues, and speak up fast. And when many new nurses struggle with the same thing, nobody may see that pattern until it reaches a patient." | Student on camera, or Sim if the student declines |
| 0:30-1:00 | Sim | "ShiftReady is an early warning for that gap. All data here is synthetic. On 4-West, about 75% of new nurses missed the potassium and pending-lab cue in practice this week, and delayed-escalation reports are above baseline. One signal stays quiet. Two signals together raise this alert, and Dana can see exactly why." | `/educator`, banner, drill-down with signals, weeks, and thresholds |
| 1:00-1:25 | Sim | "That first signal comes from practice. Maya gives a hand-off on Bed 12. She says the potassium is 3.1, but doesn't connect it to heart rhythm risk. ShiftReady shows the exact gap and links it to the chart." | Chart, hand-off, "Cue Recognized, Analysis Omitted", Line #14 highlight |
| 1:25-1:55 | Sim, app audio | "Next, the pressure drops, and she calls Dr. Patel. If she hesitates, the patient worsens. Code controls these vitals, not the AI." Learner: "Bed 12, potassium 3.1, pressure 84 over 50." "She gets the critical facts out, and help is on the way." | Call screen: hesitation, alarm colors, spoken cues, "Help on the way" |
| 1:55-2:15 | Sim | "Policy answers follow one rule: source or silence. This answer cites version 3.0, never the old policy. When policies don't cover a question, ShiftReady refuses and writes nothing." | Audit Chip open; refusal shield |
| 2:15-2:35 | Sim | "Back to Dana. ShiftReady drafts a 45-second huddle from approved policy. Nothing reaches the unit until she approves it. The early warning shows only group patterns, and it's not for employment or discipline." | Huddle editor, Approve & Publish, notice |
| 2:35-3:00 | Sim | "We tested the alert on simulated timelines: `[RESULT: sensitivity]` of injected problems found, with `[RESULT: false alarms]` false alarms in control timelines. That tests the logic, not real-world prediction. The content hasn't been clinically reviewed yet, and that's our next step. ShiftReady helps hospitals sense risk earlier, and act before it reaches the bedside." | Back-test table with footnote, then limitations, then title |

**Captions:** required, matching the narration.

**Recording notes:**
- Use the seeded data at `DEMO_AS_OF`.
- Record the call live if possible.
- Keep a backup take.
- Don't speed up footage in a way that changes the timing the app claims.

---

## 4. Seven-minute finals pitch

Use the slides with a live demo. Keep a recorded backup, and label it if used.

| Time | Slides | Content |
|---|---|---|
| 0:00-1:00 | 1-3 | Problem, why separate signals fail |
| 1:00-2:30 | 4-5 | Live dashboard, Alert, and drill-down |
| 2:30-4:00 | 6 | Live hand-off and call |
| 4:00-4:45 | 7 | Audit Chip and refusal |
| 4:45-5:30 | 5 | Huddle draft and approval |
| 5:30-6:15 | 8-9 | Back-test and limits |
| 6:15-7:00 | 10 | Pilot path and ask |

---

## 5. Judge Q&A

| Question | Answer |
|---|---|
| Why not use EHR training environments? | "They help learners practice using software. ShiftReady focuses on spoken clinical judgment, then connects practice gaps to a unit-level signal." |
| Who's liable if the AI is wrong? | "In this prototype, no bedside use is allowed. Claims come from approved text or are refused. Before any pilot, a contract and licensed review would define responsibility." |
| Isn't this more work for educators? | "The design aims to send one reviewed alert instead of many individual flags. Time savings are a design target, not measured yet." |
| How do you avoid alert fatigue? | "One signal stays quiet. Alerts need two signals, with a cooldown and a banner limit. Our back-test reports false alarms." |
| Is your data real? | "No. Patients, learners, and incidents are synthetic. That's a limit on what we can claim." |
| Has a clinician validated this? | "No. A nursing student gives usability feedback, and licensed review is our next step." |
| Could managers use this against nurses? | "The warning view uses group data, hides groups under 10, and states it isn't for discipline. Any pilot contract would say the same." |
| Why would a hospital buy this? | "The likely buyer is nursing education or quality. We'd have to prove value in a pilot first. Pricing is an untested assumption." |
| How is this different from Epic or Ambience? | "They support live care. Ambience is autopilot for the shift. ShiftReady is the flight simulator, with no patient records involved." |
| Is synthetic back-testing meaningful? | "It shows the logic behaves as designed, including with missing data. It can't show real-world accuracy." |
| Does it work across accents? | "We haven't measured that. Learners can edit transcripts or type." |

---

## 6. Submission package

| Item | Source | Done |
|---|---|---|
| Live URL and judge logins | Deployment | ☐ |
| 3-minute video with captions | §3 | ☐ |
| Slide deck | §2 | ☐ |
| Technical Documentation, Architecture Assumptions, and Clinical Boundary Limitations | `04`, `05b` | ☐ |
| Back-test report | `pnpm backtest` | ☐ |
| Synthetic data attestation | `05b` §10 | ☐ |
| Pre-existing IP declaration | `02b` §4.2 | ☐ |
| All `[RESULT]` fields replaced or cut | Final run | ☐ |

Check the portal's required formats and limits when you register.
