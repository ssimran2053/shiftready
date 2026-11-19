# ShiftReady portal form answers (ticket S3)

Draft for Sim's review, Wed Nov 18, 2026. Not submitted. Source: `submission/feature-status.md`, `docs/CHANGELOG.md`, `submission/backtest/MULTI_SEED.md`. The patient charts, seeded learner records and incident reports are synthetic. Clinical content is not clinically reviewed.

How to use: paste the text inside each fenced block exactly as it stands. The counts in section 1 are of that text only, with spaces and line breaks, and with no trailing line break. Every block is plain ASCII, so a count by characters, by UTF-16 units and by bytes is the same number.

## 1. Character counts

Counted by script on Nov 18 (section 5 gives the method).

| Field | Limit | Count | Room left |
|---|---:|---:|---:|
| Project summary | 2,000 | 1,990 | 10 |
| What was built during the challenge | 1,500 | 1,475 | 25 |
| Success measures (draft, section 2.3) | not known | 652 | n/a |
| Project title | not known | 61 | n/a |
| One-line description | not known | 137 | n/a |

## 2. Long text fields

### 2.1 Project summary (limit 2,000)

<!-- field:summary limit=2000 -->
```text
ShiftReady is a prototype early warning for hospital workforce readiness. It shows a unit nurse educator when many new nurses miss the same critical cue in practice, so the educator can decide what to review. The patient charts, seeded learner records and incident reports are synthetic. Clinical content is not clinically reviewed.

How it works. New nurses practice a typed patient hand-off on a synthetic chart (Bed 12). Per unit, the warning rule combines two signal types: practice misses on critical cues, and synthetic incident reports compared with an eight-week baseline. One signal alone is a quiet Watch. Two signals in the same cue family within 7 days raise an Alert. The dashboard explains each Alert: signals, weeks, baseline and threshold. Groups under 10 are not shown, and the views are not for employment, evaluation or disciplinary use.

On the live site today, the guest educator button shows a seeded Alert on synthetic unit 4-West with its evidence: about 75% of learners missed a critical cue, and 4 incident reports against a threshold of 2.875 (seeded synthetic data). The guest learner button opens the Bed 12 chart, then saves and locks a typed hand-off. AI scoring is paused on the public site.

Built: the warning rule, dashboard, back-test, chart, typed hand-off and guest access. Partial: hand-off scoring with a Claude model and the results page, with one live result from a local build (one local observation: 8 of 11 key items covered, 1 critical item missed) and the rest verified on test rows. Planned: voice escalation call and policy Q&A. Educators can review the evidence behind an Alert. Huddle drafting and approval are planned.

Synthetic back-test results (10-seed mean): sensitivity 33% (target at least 80%, missed); positive predictive value 25% (target at least 60%, missed); 0.07 false Alerts per 26 control unit-weeks (target at most 1, met). The generator and the rule share assumptions, so this tests the logic, not real-world prediction.
```

### 2.2 What was built during the challenge (limit 1,500)

<!-- field:built limit=1500 -->
```text
I am one computer science student, working solo. I built and tested ShiftReady with AI coding assistance and deployed the guest demo. All of the software was written in November 2026; the first commit is dated November 9, 2026. The concept and written specifications came first, in October and early November 2026.

Built and running: a Next.js and TypeScript web app on Vercel with a Postgres database on Supabase; the Unit Early Warning rule with small-group suppression; an educator dashboard with an Alert banner and an evidence page; a synthetic Bed 12 chart from a hand-built synthetic FHIR R4 bundle; a typed hand-off that is saved and locked; guest access with a notice, rate limits and a seven-day session; a seeded synthetic unit of 12 learners with incident reports; a back-test harness with a 10-seed summary; and 1,231 automated tests, all passing locally on November 18 (measured).

Partial: hand-off scoring with a Claude model, with quote checks, confidence tiers and dependency rules run by code, and a results page that shows counts, never a grade. One live scoring result exists, from a local build on November 18 (one local observation). Scoring is paused on the public site.

Planned, not built: voice escalation call, policy Q&A, more patients, and an educator review queue. Educators can review the evidence behind an Alert. Huddle drafting and approval are planned.

Not done: clinical review of the content. No real patient or hospital data was used.
```

### 2.3 Success measures (draft, limit not known)

Not placed yet. Use it if the portal has its own success-measure field. It does not fit the Project summary as it stands: swapping it for the summary's back-test paragraph would put the summary about 320 characters over 2,000.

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
| Deck | `submission/ShiftReady-deck.pdf` | Approved by Sim on Nov 18 (ticket S2): 16 pages, 661,177 bytes, limit 5 MB |
| Video link | to be added | Not recorded yet (ticket S4) |

## 4. For Sim to confirm before anything is final

| # | Field | Draft | What to confirm |
|---|---|---|---|
| 1 | Country | United States (Sim, Nov 18) | Recheck against the value the portal's country field offers |
| 2 | Age declaration | 24 years old (Sim, Nov 18) | Match the portal's exact wording when filling the field |
| 3 | Conflict of interest | "None." Confirmed (Sim, Nov 18) | No relationship with the organizers, partners or judges |
| 4 | "Built during the challenge" | Section 2.2 | The challenge's start date is not in the project records. The text gives dates and does not say "all within the challenge window". Check that against the portal's rule |
| 5 | Field list | Sections 2 and 3 | The portal's own field labels and limits were not seen. Send any field that is missing here, with its limit |
| 6 | Title and one-line limits | Section 1 | Limits not known; counts are given so they can be checked |
| 7 | Success measures | Section 2.3 | Whether the portal has this field, and its limit. The 56 of 67, 53 of 96 and 51 of 100 figures come from `submission/backtest/DIAGNOSTIC.md` (`pnpm tsx scripts/backtest/diagnose.ts`, rerun Nov 18); the three headline means are from `submission/backtest/MULTI_SEED.md` |

## 5. How the counts were made

A script read this file, took the text inside the fenced block that follows each `field:` marker, removed the final line break, and counted characters. It also checked that every block is plain ASCII. Line breaks count as one character each; if the portal counts a line break as two, add the number of line breaks given below.

| Field | Line breaks in the text |
|---|---:|
| Project summary | 8 (1,998 if each counts as two) |
| What was built during the challenge | 8 (1,483 if each counts as two) |
| Success measures (draft) | 4 (656 if each counts as two) |
