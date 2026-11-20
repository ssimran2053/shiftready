# ShiftReady portal form answers (ticket S3)

Approved by Sim on Wed Nov 18, 2026, as fitted to the portal form (section 0), and again later that day with the scoring wording changed after hosted scoring was opened. **Section 2.2 and the deck row were changed later on Nov 18 for the educator review queue and approved by Sim that day; they are true of the live site only after that build is deployed.** **Sections 2.1 and 2.2 were changed again on Nov 18 for the educator huddle (E6) and the test count (1,332), on Sim's decision that E6 and the review queue go live. Sim approved that wording on Nov 18; it is true of the live site only after the build is deployed and checked.** Not submitted. Source: `submission/feature-status.md`, `docs/CHANGELOG.md`, `submission/backtest/MULTI_SEED.md`. The patient charts, seeded learner records and incident reports are synthetic. Clinical content is not clinically reviewed. **Demo account wording approved by Sim late on Nov 18 (sections 2.1 and 2.2, slide 11, the risks and data slides): summary 1,991 of 2,000, built 1,489 of 1,500, deck 663,783 bytes.** **Late Nov 18: the test count in section 2.2 was changed from 1,332 to 1,410 (measured that night; same length, so the character counts are unchanged) and the deck was rebuilt for it: 16 pages, 663,731 bytes, pages 3 and 7 changed. Approved by Sim late on Nov 18.** **Nov 19: three wording edits approved by Sim, with no change of fact: in section 2.1 "To try it, continue as a guest, or create a demo account to come back to your saved work." and "For each unit, the warning rule combines two kinds of signal:"; in section 2.2 "I'm a computer science student, working solo." Counts are now summary 1,992 of 2,000 and built 1,486 of 1,500. Deck slide 11 keeps the earlier guest sentence; the deck is unchanged.** **Nov 19, later: the test count in section 2.2 is 1,416, measured on `1132c40` on Nov 19 (same length, so the counts are unchanged). The deck was rebuilt for it and for slide 9: 16 pages, 663,888 bytes, pages 3, 7 and 9 changed. Approved by Sim on Nov 19.**

How to use: paste the text inside each fenced block exactly as it stands. The counts in section 1 are of that text only, with spaces and line breaks, and with no trailing line break. Every block is plain ASCII, so a count by characters, by UTF-16 units and by bytes is the same number.

## 0. The portal form, as read on Nov 18

Read from the "Project Submission" form on the Hack2skill portal in Sim's signed-in Chrome, Nov 18, 2026, about 5:09 PM Pacific. Nothing was typed into the form and nothing was submitted. Every field is marked required. The form has ten fields, in this order:

| # | Portal label | Type and limit | Answer |
|---|---|---|---|
| 1 | Challenges | One choice from a list | `[Population Health] Population and Workforce Health Early Warning` |
| 2 | Solution summary | Text, counter 0/2000 | Section 2.1 (1,992) |
| 3 | Solution stage | One choice: Idea, Concept validated, Prototype, Pilot-ready, Operating solution | `Prototype` |
| 4 | What has been built during the challenge? | Text, counter 0/1500 | Section 2.2 (1,486) |
| 5 | Technology type | Checkboxes: AI agent, Machine learning, Software application, Analytics, Wearable, Sensor, Connected device, Other hardware | `AI agent`, `Software application`, `Analytics` |
| 6 | Prototype / Deployment Link ("Required if an existing prototype is claimed.") | Text, counter 0/1024 | `https://shiftready-mauve.vercel.app` (35) |
| 7 | Upload your solution deck | PDF, up to 5 MB | `submission/ShiftReady-deck.pdf` (663,888 bytes) |
| 8 | Does any member of your team have a conflict of interest to declare? | Checkboxes, "Select all that apply" | Only the last box: `None. No member of our team has a conflict of interest to declare.` |
| 9 | Is your solution software-based, hardware-based, or both? | One choice: Software, Hardware, Both software and hardware, Other | `Software` |
| 10 | Share a link to a short demo video of your solution | Text, counter 0/1024. "viewable by anyone who has it", "under 3 minutes" | `https://youtu.be/uPHFjbYAt80` (28). Unlisted on YouTube; 2:53 |

**Not on the form:** project title, one-line description, success measures, country, age, role, affiliation, team name, team size, hardware. The texts for these in sections 2.3 and 3 are not needed for the portal.

**Window and deadline.** The form shows "Starting Date 15/10/2026 02:30:00 AM(IST)" and "Ending Date 20/11/2026 10:29:00 AM(IST)". Its countdown read 01d 17h 19m at 5:09 PM Pacific on Nov 18, which ends at about 10:28 AM Pacific on Nov 20. So the times are shown in the browser's local time under an "IST" label, and the deadline in the project records (Fri Nov 20, 10:29 AM Pacific) holds.

**Not seen:** how the portal counts a line break (the two text boxes have no `maxlength`; the counter is the page's own). Both texts fit either way (section 5). The form also has a deck template link and an "AI Evaluation Score Feedback" rating below Submit; neither is a submission field.

## 1. Character counts

Counted by script on Nov 18, again late on Nov 18 after the demo account wording, and again on Nov 19 after three wording edits (section 5 gives the method). Limits for the first two rows are the portal's own counters (section 0).

| Field | Limit | Count | Room left |
|---|---:|---:|---:|
| Solution summary | 2,000 | 1,992 | 8 |
| What has been built during the challenge? | 1,500 | 1,486 | 14 |
| Prototype / Deployment Link | 1,024 | 35 | 989 |
| Success measures (section 2.3, not on the form) | none | 652 | n/a |
| Project title (not on the form) | none | 61 | n/a |
| One-line description (not on the form) | none | 137 | n/a |

## 2. Long text fields

### 2.1 Project summary (limit 2,000)

<!-- field:summary limit=2000 -->
```text
ShiftReady is a prototype early warning for hospital workforce readiness. It shows a unit nurse educator when many new nurses miss the same critical cue in practice, so the educator can decide what to review. The patient charts, seeded learner records and incident reports are synthetic. Clinical content is not clinically reviewed.

How it works. New nurses practice a typed patient hand-off on a synthetic chart (Bed 12). For each unit, the warning rule combines two kinds of signal: practice misses on critical cues, and synthetic incident reports compared with an eight-week baseline. One signal alone is a quiet Watch. Two signals in the same cue family within 7 days raise an Alert. The dashboard explains each Alert: signals, weeks, baseline and threshold. Groups under 10 are not shown, and the views are not for employment, evaluation or disciplinary use.

To try it, continue as a guest, or create a demo account to come back to your saved work. On the live site today, the guest educator button shows a seeded Alert on synthetic unit 4-West with its evidence: about 75% of learners missed a critical cue, and 4 incident reports against a threshold of 2.875 (seeded synthetic data). The guest learner button opens the Bed 12 chart, saves and locks a typed hand-off, and a Claude model scores it within a small daily budget.

Built: the warning rule, dashboard, back-test, chart, typed hand-off and guest access. Partial: hand-off scoring with a Claude model and the results page, with two measured live results (one local, one on the live site: 6 of 11 key items covered, 2 held) and the rest verified on test rows. Planned: voice escalation call and policy Q&A.

Synthetic back-test results (10-seed mean): sensitivity 33% (target at least 80%, missed); positive predictive value 25% (target at least 60%, missed); 0.07 false Alerts per 26 control unit-weeks (target at most 1, met). The generator and the rule share assumptions, so this tests the logic, not real-world prediction.
```

### 2.2 What was built during the challenge (limit 1,500)

<!-- field:built limit=1500 -->
```text
I'm a computer science student, working solo. I built and tested ShiftReady with AI coding assistance and deployed the guest demo. All of the software was written in November 2026; the first commit is dated November 9, 2026. The concept and written specifications came first, in October and early November 2026.

Built: a Next.js and TypeScript web app on Vercel with a Postgres database on Supabase; the Unit Early Warning rule with small-group suppression; an educator dashboard with an Alert banner and an evidence page; a synthetic Bed 12 chart from a hand-built synthetic FHIR R4 bundle; a typed hand-off that is saved and locked; guest access and demo accounts, with a notice and rate limits; a seeded synthetic unit of 12 learners with incident reports; a back-test harness with a 10-seed summary; and 1,416 automated tests, all passing locally on November 19 (measured).

Partial: hand-off scoring with a Claude model, with quote checks, confidence tiers and dependency rules run by code, and a results page that shows counts, never a grade. Two live scoring results exist, from November 18 (two observations: one local, one on the public site). Guest scoring has a daily budget. The educator review queue covers seeded synthetic items only. An educator can draft a huddle with a Claude model, then edit and approve it (private for guests).

Planned: voice call, policy Q&A and more patients.

Not done: clinical review of the content. No real patient or hospital data was used.
```

### 2.3 Success measures (draft, limit not known)

Not used: the portal form has no success-measure field (section 0). It does not fit the Project summary as it stands: swapping it for the summary's back-test paragraph would put the summary about 320 characters over 2,000.

<!-- field:success -->
```text
Across 10 synthetic seeds, mean sensitivity was 33% (target at least 80%, missed), mean positive predictive value was 25% (target at least 60%, missed), and false Alerts averaged 0.07 per 26 control unit-weeks (target at most 1, met).

Why it missed: in 56 of 67 missed units, at most one of the two required signals crossed its threshold before the event. Of 96 false Alert episodes, 53 were first Alerts for the correct problem that arrived in the event week or later. The rule flagged the correct family by the event week in 51 of 100 affected units.

The generator and the rule share assumptions, so this tests the logic, not real-world prediction.
```

## 3. Short fields

<!-- field:title -->
```text
ShiftReady: an early warning for hospital workforce readiness
```

<!-- field:oneline -->
```text
A prototype that shows a nurse educator when many new nurses miss the same critical cue in practice. Patient and unit data are synthetic.
```

| Field | Answer | State |
|---|---|---|
| Team name | ShiftReady | From the registration |
| Team size | 1 (solo) | From the registration |
| Challenge | 06, Population and Workforce Health Early Warning | From the registration |
| Stage | Prototype | Ticket S3 |
| Technology | AI agent; Software application; Analytics | Ticket S3 |
| Solution type | Software | Ticket S3 |
| Hardware | None | No device, sensor or wearable is used |
| Role | Computer science student | Sim, Nov 18 |
| Affiliation | Independent | Sim, Nov 18 |
| Live URL | `https://shiftready-mauve.vercel.app` | Checked on Nov 18 |
| Login | None needed. Use "Continue as Guest" for the learner or the educator | Checked on Nov 18 |
| Deck | `submission/ShiftReady-deck.pdf` | Rebuilt again on Nov 18 for the educator huddle and the test count: 16 pages, 662,633 bytes, limit 5 MB. Sim approved the wording on Nov 18; pages 3, 4, 7, 9, 11 and 15 changed and Sim approved them on Nov 18. The PDF approved before this is in git at `96c1a79` |
| Video link | `https://youtu.be/uPHFjbYAt80` | Unlisted on YouTube, uploaded by Sim on Nov 19; 2:53.1 by file, shown as 2:54 by YouTube; under 3 minutes |

## 4. Confirmations

Sim approved the answers as drafted on Nov 18, after the three open rows below (3, 4, 8) were put to Sim. Sim ticks the conflict box in person at submission.

| # | Field | Draft | What to confirm |
|---|---|---|---|
| 1 | Country | United States (Sim, Nov 18) | Closed: the form has no country field (section 0). The deck carries it |
| 2 | Age declaration | 24 years old (Sim, Nov 18) | Closed: the form has no age field. The deck carries it |
| 3 | Conflict of interest | "None." Confirmed (Sim, Nov 18) | Approved as drafted (Sim, Nov 18), after the form's five specific conflicts were listed to Sim. Sim ticks the "None" box in person at submission |
| 4 | "Built during the challenge" | Section 2.2 | Approved as drafted (Sim, Nov 18). The portal's window is Oct 15 to Nov 20, 2026; the first commit (Nov 9) is inside it. The text keeps "in October and early November 2026" for the concept and specifications and makes no claim about the window |
| 5 | Field list | Section 0 | Closed: read from the portal on Nov 18 |
| 6 | Title and one-line limits | Section 1 | Closed: not on the form |
| 7 | Success measures | Section 2.3 | Closed: not on the form. The 56 of 67, 53 of 96 and 51 of 100 figures come from `submission/backtest/DIAGNOSTIC.md` (`pnpm tsx scripts/backtest/diagnose.ts`, rerun Nov 18); the three headline means are from `submission/backtest/MULTI_SEED.md` |
| 8 | Prototype link | `https://shiftready-mauve.vercel.app` | Approved as drafted (Sim, Nov 18): the bare address; the guest instructions are on deck slide 11 |

## 5. How the counts were made

A script read this file, took the text inside the fenced block that follows each `field:` marker, removed the final line break, and counted characters. It also checked that every block is plain ASCII. Line breaks count as one character each; if the portal counts a line break as two, add the number of line breaks given below.

| Field | Line breaks in the text |
|---|---:|
| Project summary | 8 (2,000 if each counts as two) |
| What was built during the challenge | 8 (1,494 if each counts as two) |
| Success measures (draft) | 4 (656 if each counts as two) |
