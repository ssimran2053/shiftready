# ShiftReady feature status (ticket S1)

Wording approved by Sim on Nov 18, 2026, as committed at `2d08378`; updated later on Nov 18, with Sim's approval, for the hosted guest checks, the huddle sentence and the test count, and again that day after Sim opened hosted scoring and one hosted score succeeded. The educator review queue row was changed later on Nov 18 after the queue was built locally; that row and the test count were approved by Sim on Nov 18 and are true of the hosted site only after the build is deployed. The huddle row, the button label and the test count (1,332) were changed again on Nov 18 after E6 was built and Sim decided that E6 and the review queue go live; Sim approved that wording on Nov 18; it is true of the hosted site only after the build is deployed and checked. REQ-NONFUNC-022, 027, 041; `docs/05b` §11 items 5 and 6. Written Wed Nov 18, 2026, from `PROJECT_STATE.md`, `docs/CHANGELOG.md` and the stored Nov 18 result. The patient charts, seeded learner records and incident reports are synthetic. Clinical content is not clinically reviewed. **Late Nov 18: the test count in section 3 was changed from 1,332 to 1,410, measured that night; approved by Sim late on Nov 18.** **The sentences on SBAR sections (typed hand-off row) and the private preview (huddle row) were added late on Nov 18 and approved by Sim that night.**

Tags: **Built** (runs, with the stated evidence), **Partial** (runs in part; what is missing is named), **Planned** (not built).

## 1. Feature tags

| Feature | Tag | Basis |
|---|---|---|
| Unit Early Warning rule `uew-1.0`, suppression of groups under 10 | Built | Unit tests; locked constants |
| Educator dashboard, Alert banner, drill-down with the "why" | Built | Local browser check; seen on the hosted site on Nov 14 and again on Nov 18 through the guest educator button, with the drill-down. The button reads "Review evidence and draft huddle" (on the hosted site it reads "Review evidence" until the E6 build is deployed) and, since `1132c40` (Nov 19), the evidence page names each cue from the scoring key and shows a dependent cue's parent (checked on the hosted site on Nov 19); the banner names the cue family only |
| Back-test, single seed and 10-seed summary | Built | `pnpm backtest`. Results are modeled. Sensitivity and positive predictive value miss their design targets; the false-Alert rate meets its target (section 3) |
| Synthetic Bed 12 chart ("Vitals and blood-pressure trend") | Built, with REQ-FUNC-012 partial | Blood pressure is the only trend |
| Guest access for judges | Built; **open on the hosted site since Nov 18** | Both guest buttons checked on the hosted site on Nov 18, including one Chrome Incognito session: the notice, then the learner and educator pages. A guest session lasts seven days |
| Demo accounts (username and password) | Built; **open on the hosted site since Nov 18** | Tests; local browser check; on the hosted site on Nov 18 two operator-made accounts (one learner, one educator) were signed in to, and one account was registered through the public form, signed out and signed back in. Not verified: any email. No password recovery. An account expires 60 days after its last sign-in. Google sign-in and verified email are Planned |
| Typed hand-off: start, submit, lock | Built | Tests and local browser check; on the hosted site on Nov 18 a guest hand-off was saved, locked and scored (section 2.1). When the daily scoring budget is used up the page says "Scoring is paused for this demo" and the hand-off is still saved. The learner can type in one box or in four SBAR sections (guided practice: the interface supplies the section order); either way one text is submitted. Unit tests and a local browser check; no hand-off typed in sections has been scored by a model |
| Quote check, confidence tiers, causal rules (code) | Built | Unit tests. A fuzzy match means "similar enough", not proof that the words occur; negation outside the checked sentence is a recorded gap |
| **Hand-off scoring with a Claude model** | **Partial** | Section 2 |
| **Results page** | **Partial** | Section 2 |
| Educator huddle draft and approval | Partial | An educator can draft a huddle from an Alert with a Claude model, then edit and approve it. The model writes at most 110 words and two questions from the chart line of a missed cue and approved mock policy excerpts; code checks the length and that each citation is an approved excerpt; the educator must confirm the excerpts support the text before approving. One measured generation, local, Nov 18 (104 words, passed the checks); tests and a local browser check; not yet seen on the hosted site. Missing: a guest educator's huddle is private, so a learner never sees it in the demo (publishing to a unit's learners is covered by tests only); no check that the script or answers follow from the excerpt beyond the educator's confirmation; the policies are mock and five cue-to-policy links are hand-reviewed; one of the two missed cues (H5) has no supporting policy The owner of a private huddle can open "Preview learner view", which shows the script, both questions without answers and the cited policies as a learner would see them; nothing is published. Unit tests and a local browser check on a test row |
| Educator review queue | Partial | Educators can confirm a scored item from a seeded synthetic hand-off, or override it with a note. A decision is saved to that educator's own profile and changes no result and no warning. Database tests and a local browser check on Nov 18; not yet seen on the hosted site. Missing: a learner's held items are not in the queue and stay held, and all seeded items are in one tier |
| Voice escalation call, policy Q&A, Beds 7 and 21, replay mode, tester accounts, SMART on FHIR, weekly digest | Planned | Out of scope until after Nov 20 |
| Clinical review of content | Not done | All clinical content is labeled "Not clinically reviewed" |

## 2. Hand-off scoring and the results page: Partial

**Hand-off scoring and the results page are Partial.** The Nov 16 gate for an end-to-end live score was missed. The first successful live score ran on Nov 18, 2026, on a local build; the first on the hosted site ran later the same day.

### 2.1 Measured: two live results, one local and one hosted (Nov 18, 2026)

**Local.**

One typed hand-off (a seeded 584-character text) was scored once by a Claude model on a local build with a local database.

- Stored result: 8 of 11 key items covered, 0 partly covered, 1 missed, 2 not counted, 0 held; 1 critical item missed.
- The original scoring run took 9.46 s end to end (8.61 s of it the model call). That is one observation, not a typical value and not a limit.
- The results page was checked in a browser on this stored result, in the guest session that submitted it: the counts, one "Critical item missed" card, the dependency sentence on two items, eight learner quotes cut from stored offsets, three model comments, chart highlighting in both directions, and refusals for other attempts.

**Hosted.** One typed hand-off (a 789-character synthetic text written from the synthetic chart) was scored once by a Claude model on the public site, in a guest session, after Sim opened hosted scoring with a daily budget.

- Stored result: 6 of 11 key items covered, 3 partly covered, 0 missed, 0 not counted, 2 held for educator review; 0 critical items missed; the order-of-urgency flag was raised.
- One generation call and no retry. The model call took 9.7 s; submission to settlement took about 10.1 s by stored timestamps (not a browser measurement). That is one observation, not a typical value and not a limit.
- The results page opened on the hosted site for this result: the counts, the learner's quotes, model comments labeled as model text, the order-of-urgency card, and the note that the 2 held items are not shown. The "See item feedback" link appeared after the scoring run.

**Hosted, during the video recording (Nov 19, 2026, about 7:05 PM Pacific; a third live result).** Sim pasted the seeded 584-character text (the same text as the local result above) in a guest learner session on the public site and submitted it on camera.

- Result as shown on screen in the recording: 8 of 11 key items covered, 0 partly covered, 1 missed, 2 not counted, 0 under educator review; 1 critical item missed ("Reports potassium 3.1 and the pending repeat BMP"). The same counts as the local Nov 18 result; that is one repeat, not evidence of repeatability.
- Read from the recording's frames, not from the database. No timing was measured.
- In the same recording a guest educator drafted one huddle on the public site with a Claude model (64 of 110 words on screen), ticked the confirmation and approved it as a private huddle, opened the private preview, and confirmed one seeded item in the review queue. The huddle is private to that guest profile.
- The deck and the form answers still say two live results, both dated Nov 18. They were not changed for this one.

### 2.2 Verified on fixture rows only (test data, not model output)

- An item held for educator review, shown as a count with nothing else returned.
- A quote left out when its stored offsets do not verify.
- The "Cue Recognized, Analysis Omitted" card.
- The order-of-urgency card.

The hosted run produced held items, partly covered items and an order-of-urgency flag, and they were seen once on the hosted results page. No live model run has produced an analysis omission or a quote left out for unverified offsets.

### 2.3 Not checked

- **In a browser:** the fake-scoring label on the results page.
- **Live runs not made:** the two other seeded hand-offs, the 4,000-character case, the two negation texts, the injected-instruction text, an exact-text repeat, and a retry after a failed model response.
- **Hosted scoring and results:** run once and seen once (section 2.1). Public scoring is open within a daily budget set by Sim; a second concurrent guest, the retry path and a budget refusal were not observed on the hosted site. Prompt loading on Vercel worked on that one run. The educator dashboard is separate: it was seen on the hosted site on Nov 14 and Nov 18.

## 3. Number labels (substantive claims)

Scope: results, timings, rates and counts of evidence. Navigation details (chart line numbers, timestamps, character offsets, ticket and commit ids) carry no label.

| Number | Label | Source |
|---|---|---|
| 8 / 0 / 1 / 2 / 0 of 11 key items; 1 critical item missed | Measured, one local run | `docs/CHANGELOG.md`, 2026-11-18 probe entry |
| 9.46 s end to end; 8.61 s model call | Measured, the original Nov 18 scoring run only, one observation | same |
| 6 / 3 / 0 / 0 / 2 of 11 key items; 0 critical items missed | Measured, one hosted run | `docs/CHANGELOG.md`, 2026-11-18 first hosted score entry |
| 9.7 s model call; about 10.1 s submission to settlement | Measured, one hosted run, stored timestamps | same |
| 20 s | Design target (REQ-NONFUNC-005); met on that one run; no run with a retry was observed | `docs/03_SRS.md` |
| "about 75%" of learners missed the potassium cue | Computed from seeded synthetic data | Evidence Log, A2 and E5 |
| 4 reports (3 delayed-escalation, 1 missed-lab-follow-up); baseline mean 0.875; threshold 2.875 | Seeded synthetic data; threshold computed by rule `uew-1.0` | `docs/CHANGELOG.md`, 2026-11-12 E1 |
| Sensitivity 33% (range 20% to 60%); design target at least 80%; missed | Modeled, 10-seed mean | `submission/backtest/MULTI_SEED.md`; REQ-NONFUNC-019 |
| Positive predictive value 25%; design target at least 60%; missed | Modeled, 10-seed mean | same |
| 0.07 false Alerts per 26 control unit-weeks; design target at most 1; met | Modeled, 10-seed mean | same |
| 1,416 automated tests, all passing | Measured, local, Nov 19, on `1132c40` | `pnpm vitest run` |

The back-test generator and the alert rule share assumptions. The back-test checks the logic, not real-world prediction.

## 4. Claims check

- No statement of clinical validation, professional review or hospital use is made anywhere in the submission. No reviewer is named, and the sign-off table is empty.
- Results are counts. No grade and no single number is given for a hand-off.
- The team is one computer science student. "We" is not used.
- Still Sim's before submission (`docs/05b` §11): refusal states on the live URL, the attestation, provider data terms, spending caps.
