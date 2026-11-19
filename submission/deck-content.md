# ShiftReady deck content (ticket S2)

Wording approved by Sim for a review copy on Nov 18, 2026. `build-deck.py` fills a copy of the template from this text; the outputs are `ShiftReady-deck.pptx` and `ShiftReady-deck.pdf`. The `[CONFIRM]` items were answered by Sim on Nov 18 (last section). REQ-NONFUNC-022, 027, 041, 042. Source: `submission/feature-status.md`, `docs/CHANGELOG.md`, `submission/backtest/MULTI_SEED.md`, `docs/02a`, `02b`, `05b`, `06b`.

The Hack2skill template has 16 slides with fixed headings. Its headings are kept as they are. Each section below gives the text that goes under one heading. Slide 16 has no text field and stays as the template has it.

**Labels used on every slide.** "Synthetic back-test result" for the 10-seed means. "One local observation" and "one hosted observation" for the two live scoring results. "Target" for design targets. "Seeded synthetic data" for the 4-West figures. "Published figure" for outside statistics. "Planned" for anything not built.

**Sim's confirmations (Nov 18):** recorded in the last section, with what is still open.

---

## Slide 1: title slide

- **Team Name:** ShiftReady
- **Team Size:** 1
- **Problem Statement:** Challenge 06: Population and Workforce Health Early Warning
- Subtitle, if the layout has room: ShiftReady: an early warning for hospital workforce readiness. Prototype. The patient charts, seeded learner records and incident reports are synthetic.

## Slide 2: Team members

| S.No | Name | Country | Role | Organization | Age confirmation |
|---|---|---|---|---|---|
| 1 | Simranpal Singh | United States | Computer science student; sole developer | Independent | 24 |

Rows 2 to 5 stay empty. Solo team.

## Slide 3: Team Capability Summary (maximum 1,000 characters)

<!-- field:capability limit=1000 -->
```text
ShiftReady is a solo project by a computer science student. I built and tested ShiftReady with AI coding assistance and deployed the guest demo. The work, all from November 2026, covers a Next.js and TypeScript web app, a Postgres database, an explainable early warning rule, a back-test harness, a scoring pipeline that pairs a Claude model with checks run by code, and guest access for judges. The repository has 1,416 automated tests, all passing locally on November 19 (measured).

I am not a clinician, and no clinician has reviewed the content. Clinical content is labeled "Not clinically reviewed". The patient charts, seeded learner records and incident reports are synthetic. The first step on the path to a pilot is review by qualified nursing educators and clinicians.
```

Count: 779 of 1,000 characters, with spaces and line breaks (script; plain ASCII; 2 line breaks).

## Slide 4: Architecture or workflow diagram

One diagram with three bands. Each box carries its status tag.

**Band 1, the early warning loop (Built):**

1. Signal A: practice misses on critical cues. In the demo this comes from seeded synthetic practice attempts on unit 4-West.
2. Signal B: synthetic incident reports, this week against an eight-week baseline.
3. Unit Early Warning rule `uew-1.0`: plain code with locked thresholds. One signal is Watch. Two signals in the same cue family within 7 days are an Alert. Groups under 10 are not shown.
4. Educator dashboard and evidence page: signals, weeks, baseline, threshold, recommended action, responsible role.
5. Huddle (Partial): An educator can draft a huddle from an Alert with a Claude model, then edit and approve it.

**Band 2, the practice path:**

1. Synthetic Bed 12 chart from a hand-built synthetic FHIR R4 bundle (Built).
2. Typed hand-off: start, submit, lock (Built).
3. Scoring (Partial): a Claude model reads the hand-off; code then checks every quote against the learner's text, sets confidence tiers and applies dependency rules. On for guests, within a daily budget.
4. Results page (Partial): counts, never a grade.

**Band 3, the stack:**

- Browser, then a Next.js 16 and TypeScript app on Vercel, then Postgres on Supabase.
- Protected pages and APIs check the guest or demo account session, role, unit and ownership on the server.
- The Anthropic API is called from the server only. Each model call writes an audit row. A kill switch and a budget gate sit in front of it.

Footnote on the slide: "A guest's own hand-off does not feed the demo Alert. The Alert is computed from seeded synthetic data at a fixed demo date."

## Slide 5: Target users and intended outcome

**Users**

- Primary: the unit nurse educator, who needs one explainable signal and not more alerts.
- Learners: new nurses and senior nursing students.
- Later buyer: hospital nursing education and quality leaders.

**Intended outcome (design intent, not measured)**

- The educator sees a unit-wide readiness gap while it is still a practice pattern, with the reason shown.
- The learner gets specific feedback as counts of key items, never a grade.
- Nobody is singled out: the educator views are unit-level, groups under 10 are not shown, and the views are not for employment, evaluation or disciplinary use.

No formal user study or clinical evaluation has been conducted.

## Slide 6: How will success be measured?

| Measure | Target | Where it stands | Label |
|---|---|---|---|
| Sensitivity of the Alert | At least 80% | 33% (range 20% to 60%): missed | Synthetic back-test result, 10-seed mean |
| Positive predictive value | At least 60% | 25%: missed | Synthetic back-test result, 10-seed mean |
| False Alerts per 26 control unit-weeks | At most 1 | 0.07: met | Synthetic back-test result, 10-seed mean |
| Scoring reply time | Within 20 s | 9.46 s local; about 10 s on the live site (stored timestamps); no run with a retry was observed | One local and one hosted observation |

**Why early warnings were missed:** In 56 of 67 missed units, at most one of the two required signals crossed threshold before the event.

**Why PPV was low:** Of 96 false Alert episodes, 53 were first Alerts for the correct problem that arrived in the event week or later.

Both counts are pooled over the same 10 seeds (synthetic back-test result; source `submission/backtest/DIAGNOSTIC.md`).

Footnote: "The back-test generator and the alert rule share assumptions. This tests the logic, not real-world prediction."

**Next measures (Planned; no data yet, and no targets set):**

- Agreement between the scoring and a written answer key.
- Usability feedback from nursing educators and students.
- Clinical review of the scenario content by qualified reviewers.
- In a pilot: the rule's lead time and false-Alert rate on a real unit's training and incident data.

## Slide 7: Evidence supporting the approach

**Published figure (not produced by this project)**

In site-specific 2020 year-to-date assessment data on 1,222 newly graduated nurses, 9% were rated in the acceptable range for a novice nurse.

Source: Kavanagh, J. M., and Sharpnack, P. A. (2021). Crisis in Competency: A Defining Moment in Nursing Education. OJIN: The Online Journal of Issues in Nursing, 26(1), Manuscript 2, Table 1. doi:10.3912/OJIN.Vol26No01Man02

**This project's own testing**

- Synthetic back-test results, 10-seed mean: sensitivity 33%, positive predictive value 25%, 0.07 false Alerts per 26 control unit-weeks. Two of three targets are missed (slide 6).
- One local observation of live scoring (Nov 18, local build): 8 of 11 key items covered, 0 partly covered, 1 missed, 2 not counted, 0 held; 1 critical item missed.
- One hosted observation of live scoring (Nov 18, live site): 6 of 11 key items covered, 3 partly covered, 0 missed, 0 not counted, 2 held; 0 critical items missed.
- 1,416 automated tests, all passing locally on Nov 19 (measured).
- The live site was checked on Nov 18 through both guest buttons.

**Not done:** no formal user study or clinical evaluation has been conducted, and nothing was tested in a hospital.

## Slide 8: Data sources and legal right to use them

| Source | Type | Owner | Sensitivity | Permission | Personal data |
|---|---|---|---|---|---|
| Bed 12 patient chart | Hand-built synthetic FHIR R4 bundle | Simranpal Singh | None: no real person | Written for this prototype | No |
| Practice learners and attempts | Seeded synthetic rows | Simranpal Singh | None: no real person | Generated by the project's seed script | No |
| Unit incident reports | Synthetic, from a generator with a fixed seed | Simranpal Singh | None: no real event | Generated by the project | No |
| Back-test timelines | Simulated | Simranpal Singh | None | Generated by the project | No |
| Scenario and scoring key | Written for this prototype; not clinically reviewed | Simranpal Singh | None | Written for this prototype | No |
| Guest visitor data | What the app stores for a visitor: a temporary guest profile or a demo account (a username and a salted password hash), a keyed hash of the network address, and any hand-off text the visitor submits | Typed by the visitor; stored in the project's database | Free text from a real person; not classified | The visitor accepts a notice first, which says not to enter real information | Guest sign-in does not ask for a name or email. A demo account asks for a made-up username. Visitors are asked to leave identifying details out of their hand-off. |

- The patient charts, seeded learner records and incident reports are synthetic. No real patient record, hospital document or electronic health record connection is used.
- A guest session lasts seven days. After that the guest profile, the address hash and the guest's attempts and feedback are eligible for deletion; deletion is not immediate. A demo account is treated the same way 60 days after its last sign-in.
- Usage and audit records of AI scoring are kept after guest cleanup, and audit records can contain excerpts of a submitted hand-off.
- A hand-off submitted on the public site is stored and sent to Anthropic's Claude API for scoring. Do not enter real patient information.
- Provider retention terms are open until verified. No retention claim is made.

## Slide 9: Risks and safeguards

| Area | Safeguard in the build | Limit that remains |
|---|---|---|
| Privacy | The educator dashboard shows unit-level views only; groups under 10 not shown; percentages rounded; synthetic data; a notice before use | A visitor could still type real information; this cannot be fully prevented |
| Security | Model key on the server only; signed guest cookies and server-side demo account sessions; role, unit and ownership checked on protected pages and APIs; rate limits; a kill switch and budget gate for model calls | No row-level security, verified email or Google sign-in in this build (Planned) |
| Bias | None measured | Fairness is not measured. Synthetic data cannot show it |
| Explainability | Each Alert shows its signals, weeks, baseline, threshold and rule version. Code checks the model's evidence against the hand-off. The results page displays excerpts taken from the learner's submitted text | The Alert banner identifies the cue family. The evidence page names each contributing cue and shows its dependency when applicable. |
| Misuse | Training-only labels on every screen; "not for employment, evaluation, or disciplinary use"; no bedside mode | Users may ignore labels |
| Human oversight | An educator can draft a huddle from an Alert with a Claude model, then edit and approve it. | The review queue covers seeded synthetic items only; a learner's held items stay held. No clinical review yet |
| Failure modes | A missing or stale incident feed caps the level at Watch. A model reply that fails its checks is retried once, then no result is shown | In the synthetic back-test the rule is quiet but often late (sensitivity 33%). The live retry and an injected-instruction text were not run |

## Slide 10: Hardware requirements

None. ShiftReady runs in a web browser. It uses no wearable, sensor or connected device.

## Slide 11: Access for judges

**Live site:** `https://shiftready-mauve.vercel.app` (a clickable link in the PDF)

**Continue as a guest for immediate access, or create a demo account to return to your saved work.** The sign-in page has two guest buttons and a demo account form. Each shows a short notice first; choose "I understand, continue". Both guest buttons can be used in the same browser.

| Button | What you can do today |
|---|---|
| **Continue as Guest — Educator** | See the dashboard for synthetic unit 4-West at a fixed demo date: an Alert for recognizing deterioration (about 75% of learners missed a critical cue; 4 incident reports against a threshold of 2.875; seeded synthetic data), a Watch for fall safety, and a card for a second unit, 3 North. 3 North's results are suppressed because the group is too small. Choose "Review evidence and draft huddle" to see both signals, the eight baseline weeks and the threshold, and to draft a private huddle. The dashboard is read-only. Choose "Review queue" to confirm a seeded synthetic item or override it with a note. |
| **Continue as Guest — Learner** | Open "Bed 12: Patient hand-off", read the synthetic chart, choose "Start hand-off", type a hand-off and submit it. It is saved, locked and scored: the page shows counts and a link to item feedback. If the daily budget is used up, the page says "Scoring is paused for this demo." and the hand-off is still saved. |

**Public AI scoring is on, within a small daily budget.** A scored hand-off opens a results page with counts, the learner's own quotes and model comments. Model comments are not clinically reviewed.

- A guest session lasts seven days. A guest can start five new hand-offs per hour. A demo account is not verified, has no password recovery and expires 60 days after the last sign-in.
- The patient and unit data shown are synthetic. Please do not type real patient information.

## Slide 12: Path to pilot and scale

**Steps (each depends on the one before; no dates are committed)**

1. Usability feedback from nursing students and educators.
2. Clinical review of the scenario content by qualified reviewers.
3. An evaluation in a nursing program or residency.
4. A paid pilot on one hospital unit.

- **Stakeholders:** unit nurse educators; nursing education and quality leaders; hospital privacy, security and IT teams.
- **Integration:** none today. Import of a real incident feed and SMART on FHIR are Planned.
- **Regulatory needs:** ShiftReady is a training tool on synthetic charts and is not for clinical decisions. A hospital would still review learner data, security and contracts. Accounts and row-level security come before any pilot on a hospital unit.
- **Sustainability:** not established. No pricing has been tested, and there is no evidence yet of an effect on outcomes.
- **Ask:** introductions to nursing educators and clinicians who can review this work.

## Slide 13: Pre-existing IP and third-party materials

**Declaration** (confirmed by Sim, Nov 18)

"ShiftReady's concept, specifications and documentation were created by Simranpal Singh before and during this challenge. The software was developed from November 2026; the first commit is dated November 9, 2026. It uses third-party open-source components and a commercial API under their own licenses. The patient charts, seeded learner records and incident reports are synthetic. No hospital, university or employer data was used."

| Item | Owner or license |
|---|---|
| ShiftReady code, prompts, scenario and scoring key | Simranpal Singh |
| Next.js, React, zod | MIT license |
| `postgres` (database client) | The Unlicense |
| `@anthropic-ai/sdk` | Apache-2.0 license |
| Claude models (Anthropic API) | Commercial API terms |
| Vercel, Supabase, GitHub | Hosting services under their terms |
| Open-source licenses above | As declared by the installed packages (`pnpm licenses list --prod`, Nov 18) |
| Visual styling | First pass made with Figma Make, then reviewed and edited |
| AI assistance | Specifications and code were written with AI assistance (Claude; early drafts also with Gemini) |
| FHIR R4, LOINC codes, the NCJMM and AACN frameworks | Used as references and identifiers. No endorsement is implied |

**Restrictions:** none known. No code from an earlier project is reused. (Sim confirmed both `docs/02b` §4.3 items, Nov 18.)

## Slide 14: Conflict of interest declaration

"None. I have no relationship with the organizers, partners or judges of this challenge."

## Slide 15: Additional slide: what runs today

**Feature status**

| Built | Partial | Planned |
|---|---|---|
| Unit Early Warning rule, with groups under 10 not shown | Hand-off scoring with a Claude model | Voice escalation call |
| Educator dashboard and evidence page | Results page | Policy Q&A |
| Synthetic back-test | Educator review queue (seeded synthetic items) | More patients; SMART on FHIR |
| Synthetic Bed 12 chart | Huddle draft and approval (private for guests) | |
| Typed hand-off: start, submit, lock | | |
| Guest access for judges | | |

Partial means, for scoring and results: two live results (one local and one hosted observation), the rest verified on test rows; the live retry was not run. For the review queue: seeded synthetic items only. For the huddle: one measured local generation; a guest's huddle is private. Clinical review of content: not done.

**Synthetic back-test results (10 seeds)**

| | Sensitivity | Positive predictive value | False Alerts per 26 control unit-weeks |
|---|---|---|---|
| 10-seed mean | 33% (range 20% to 60%) | 25% | 0.07 |
| Target | At least 80% | At least 60% | At most 1 |
| Result | Missed | Missed | Met |

"The generator and the alert rule share assumptions. This tests the logic, not real-world prediction."

## Slide 16: closing slide

No text field in the template. Left unchanged.

---

## Sim's confirmations (Nov 18) and what is still open

| # | Slide | Item |
|---|---|---|
| 1 | 2 | Country: "United States" (confirmed). Recheck against the portal's own value |
| 2 | 2 | Age: 24 (confirmed) |
| 3 | 14 | Conflict-of-interest declaration "None" (confirmed) |
| 4 | 8 | Provider retention terms: **still open.** The slide says so and makes no retention claim |
| 5 | 13 | IP declaration confirmed with the synthetic sentence narrowed; no reused earlier code (confirmed) |
| 6 | 1 | Whether your name appears anywhere besides slides 2 and 13: **still open** |
