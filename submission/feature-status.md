# ShiftReady feature status (ticket S1)

Wording approved by Sim on Nov 18, 2026, as committed at `2d08378`; updated later on Nov 18, with Sim's approval, for the hosted guest checks, the huddle sentence and the test count. REQ-NONFUNC-022, 027, 041; `docs/05b` §11 items 5 and 6. Written Wed Nov 18, 2026, from `PROJECT_STATE.md`, `docs/CHANGELOG.md` and the stored Nov 18 result. The patient charts, seeded learner records and incident reports are synthetic. Clinical content is not clinically reviewed.

Tags: **Built** (runs, with the stated evidence), **Partial** (runs in part; what is missing is named), **Planned** (not built).

## 1. Feature tags

| Feature | Tag | Basis |
|---|---|---|
| Unit Early Warning rule `uew-1.0`, suppression of groups under 10 | Built | Unit tests; locked constants |
| Educator dashboard, Alert banner, drill-down with the "why" | Built | Local browser check; seen on the hosted site on Nov 14 and again on Nov 18 through the guest educator button, with the drill-down. The button reads "Review evidence" and cues are numbered, not named |
| Back-test, single seed and 10-seed summary | Built | `pnpm backtest`. Results are modeled. Sensitivity and positive predictive value miss their design targets; the false-Alert rate meets its target (section 3) |
| Synthetic Bed 12 chart ("Vitals and blood-pressure trend") | Built, with REQ-FUNC-012 partial | Blood pressure is the only trend |
| Guest access for judges | Built; **open on the hosted site since Nov 18** | Both guest buttons checked on the hosted site on Nov 18, including one Chrome Incognito session: the notice, then the learner and educator pages. A guest session lasts seven days |
| Typed hand-off: start, submit, lock | Built | Tests and local browser check; on the hosted site on Nov 18 a guest hand-off was saved and locked, with the message "Scoring is paused for this demo" |
| Quote check, confidence tiers, causal rules (code) | Built | Unit tests. A fuzzy match means "similar enough", not proof that the words occur; negation outside the checked sentence is a recorded gap |
| **Hand-off scoring with a Claude model** | **Partial** | Section 2 |
| **Results page** | **Partial** | Section 2 |
| Educator huddle draft and approval | Planned | Educators can review the evidence behind an Alert. Huddle drafting and approval are planned. |
| Educator review queue for held items | Planned | Not started; held items stay held |
| Voice escalation call, policy Q&A, Beds 7 and 21, replay mode, tester accounts, SMART on FHIR, weekly digest | Planned | Out of scope until after Nov 20 |
| Clinical review of content | Not done | All clinical content is labeled "Not clinically reviewed" |

## 2. Hand-off scoring and the results page: Partial

**Hand-off scoring and the results page are Partial.** The Nov 16 gate for an end-to-end live score was missed. The first successful live score ran on Nov 18, 2026.

### 2.1 Measured: one local live result (Nov 18, 2026)

One typed hand-off (a seeded 584-character text) was scored once by a Claude model on a local build with a local database.

- Stored result: 8 of 11 key items covered, 0 partly covered, 1 missed, 2 not counted, 0 held; 1 critical item missed.
- The original scoring run took 9.46 s end to end (8.61 s of it the model call). That is one observation, not a typical value and not a limit.
- The results page was checked in a browser on this stored result, in the guest session that submitted it: the counts, one "Critical item missed" card, the dependency sentence on two items, eight learner quotes cut from stored offsets, three model comments, chart highlighting in both directions, and refusals for other attempts.

### 2.2 Verified on fixture rows only (test data, not model output)

- An item held for educator review, shown as a count with nothing else returned.
- A quote left out when its stored offsets do not verify.
- The "Cue Recognized, Analysis Omitted" card.
- The order-of-urgency card.

No live model run has produced a held item, an analysis omission, a partly covered item or an order-of-urgency flag.

### 2.3 Not checked

- **In a browser:** the "See item feedback" link that appears after a fresh scoring run, and the fake-scoring label on the results page.
- **Live runs not made:** the two other seeded hand-offs, the 4,000-character case, the two negation texts, the injected-instruction text, an exact-text repeat, and a retry after a failed model response.
- **Hosted scoring and results:** not run and not seen. Public scoring is paused on the hosted site (kill switch on, both budgets 0, no model price set). A hosted guest can save and lock a hand-off and then sees "Scoring is paused for this demo", so no hosted attempt can be scored and no results page can be opened there. Prompt loading on Vercel is unverified. The educator dashboard is separate: it was seen on the hosted site on Nov 14 and Nov 18.

## 3. Number labels (substantive claims)

Scope: results, timings, rates and counts of evidence. Navigation details (chart line numbers, timestamps, character offsets, ticket and commit ids) carry no label.

| Number | Label | Source |
|---|---|---|
| 8 / 0 / 1 / 2 / 0 of 11 key items; 1 critical item missed | Measured, one local run | `docs/CHANGELOG.md`, 2026-11-18 probe entry |
| 9.46 s end to end; 8.61 s model call | Measured, the original Nov 18 scoring run only, one observation | same |
| 20 s | Design target (REQ-NONFUNC-005); met on that one run; no run with a retry was observed | `docs/03_SRS.md` |
| "about 75%" of learners missed the potassium cue | Computed from seeded synthetic data | Evidence Log, A2 and E5 |
| 4 reports (3 delayed-escalation, 1 missed-lab-follow-up); baseline mean 0.875; threshold 2.875 | Seeded synthetic data; threshold computed by rule `uew-1.0` | `docs/CHANGELOG.md`, 2026-11-12 E1 |
| Sensitivity 33% (range 20% to 60%); design target at least 80%; missed | Modeled, 10-seed mean | `submission/backtest/MULTI_SEED.md`; REQ-NONFUNC-019 |
| Positive predictive value 25%; design target at least 60%; missed | Modeled, 10-seed mean | same |
| 0.07 false Alerts per 26 control unit-weeks; design target at most 1; met | Modeled, 10-seed mean | same |
| 1,231 automated tests, all passing | Measured, local, Nov 18 | `pnpm vitest run` |

The back-test generator and the alert rule share assumptions. The back-test checks the logic, not real-world prediction.

## 4. Claims check

- No statement of clinical validation, professional review or hospital use is made anywhere in the submission. No reviewer is named, and the sign-off table is empty.
- Results are counts. No grade and no single number is given for a hand-off.
- The team is one computer science student. "We" is not used.
- Still Sim's before submission (`docs/05b` §11): refusal states on the live URL, the attestation, provider data terms, spending caps.
