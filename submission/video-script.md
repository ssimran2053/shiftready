# ShiftReady video script (ticket S4)

Script approved by Sim on Nov 18, 2026, as committed at `2d08378`; the opener's last sentence was changed later on Nov 18 with Sim's approval. Ticket S4 stays open until the captioned recording is complete and its runtime is confirmed under three minutes. REQ-NONFUNC-041; `docs/06b` §3. Written Wed Nov 18, 2026. Target 2:55, under the 3-minute limit. One narrator (Sim). Local footage.

**Changed on Nov 18 after the first approval; the huddle wording was approved by Sim that day:** the last narration line now lists the educator huddle as Partial, not planned (E6 is built and Sim decided it goes live), which adds one word. On the E6 build the Alert button reads "Review evidence and draft huddle", not "Review evidence"; footage of the dashboard must be taken on that build or the caption will not match. The video still shows no huddle footage.

**Narration rewritten Nov 19 to sound spoken; approved by Sim on Nov 19 with two wording fixes; not yet read aloud.** The two fixes: the opener names the pattern before pointing to it ("that's a pattern, and it can go unnoticed … looks for it"), and the 4-West line says "In their practice hand-offs" instead of "In practice", which could be heard as "in reality". The facts, numbers, order of segments, on-screen column and the learner's quote are unchanged. What changed: contractions and shorter sentences; a spoken hand-over between the unit Alert and the single learner ("Now, one learner."); "stored result" is said as "saved result"; the line about one signal now reads "Either one alone wouldn't."; the opener says the pattern "can go unnoticed" instead of "nobody may see the pattern"; the closing segment opens with "So where does it stand?". Percentages are written as numerals and said as "percent". Earlier approved wording: `2d08378` plus the Nov 18 changes above.

The video shows only what runs. There is no voice call, policy answer or huddle footage. No live scoring is shown: the results segment replays the stored Nov 18 result. Two different things are on screen, and the narration separates them: a **seeded unit-level Alert** (many synthetic learners and synthetic incident reports) and **one learner's stored result**.

## 1. Script

| Time | Words | Narration | On screen |
|---|---|---|---|
| 0:00-0:15 | 41 | "One new nurse missing a cue at hand-off is one moment. When many miss the same cue, that's a pattern, and it can go unnoticed. ShiftReady is a prototype that looks for it. The patient and unit data here are synthetic." | Title, then the app with the synthetic-data banner |
| 0:15-0:40 | 45 | "This is synthetic 4-West. In their practice hand-offs, about 75% of learners missed the potassium cue. The unit also logged four incident reports in two categories, which is above its alert threshold. It took both signals together to trigger this alert. Either one alone wouldn't." | **Separate browser session.** `/educator`: Alert banner, then the drill-down. Caption: "Seeded synthetic unit data. From the seed records, not shown on this page: the cue is the potassium cue, and the 4 reports are 3 delayed-escalation and 1 missed-lab-follow-up. 4 against a threshold of 2.875" |
| 0:40-1:00 | 36 | "Now, one learner. A Claude model scored this Bed 12 hand-off once, on November 18, on my local build. That run took 9.46 seconds. What you're seeing is the saved result. I'm not scoring it again." | **Original guest pane.** `/learn`, "Your submitted hand-offs", the attempt's link. Caption: "One learner, one stored result. Local build. 9.46 s end to end: the original Nov 18 scoring run, one observation" |
| 1:00-1:35 | 62 | "There's no grade here, just counts. 8 of 11 key items covered, 1 critical item missed. The hand-off never mentions potassium, so that cue is missed. Two other items depend on it: linking low potassium to rhythm risk, and following up the repeat lab. Code marks both Not counted. No credit, but no extra gaps either. One missed cue is one gap." | Headline; counts 8 / 0 / 1 / 2 / 0; the "Critical item missed" card with "2 items that depend on it are not counted."; one dependent item with its sentence naming "Reports potassium 3.1 and the pending repeat BMP" |
| 1:35-2:05 | 56 | "When an item is covered, You said shows the learner's own words, pulled from what they submitted and checked by code: 'His blood pressure has been falling, from 118 over 70 down to 90 over 58.' If I select the missed item, chart line 14 lights up. Select line 14, and its three items light up." | "Reports the low or falling blood pressure" with its quote. Then the three clicks of section 4: "Chart line #14" on the missed item (the page scrolls to line #14, highlighted), "3 key items" on line #14 (clears), "3 key items" again (the page scrolls back to the three highlighted items) |
| 2:05-2:33 | 59 | "I tested the alert rule on simulated timelines, across ten seeds. On average, it caught 33% of injected problems, and 25% of its alerts were true early warnings. Both miss their targets of 80 and 60%. False alerts averaged 0.07 per 26 control unit-weeks, under the limit of 1. Modeled numbers: a test of the logic, not real-world prediction." | `submission/backtest/MULTI_SEED.md` table with its limitation line. Caption: "Modeled. Sensitivity 33% (target at least 80%), positive predictive value 25% (target at least 60%), false Alerts 0.07 (target at most 1)" |
| 2:33-2:55 | 47 | "So where does it stand? Scoring, results and the educator huddle are Partial. There are two live scoring results, one local and one on the live site. The rest runs on test rows. Voice calls and policy answers are still planned. Nothing here has been clinically reviewed." | Status table from `submission/feature-status.md`, then `/limitations`, then title |

Captions are required and match the narration.

## 2. Why the script can say this

Read back from the stored result on Nov 18 (read-only):

- The missed item is "Reports potassium 3.1 and the pending repeat BMP" (critical, chart line #14). The submitted hand-off does not mention potassium.
- Two items depend on it: "Links low potassium and the loop diuretic to dysrhythmia risk" (also critical) and "States what to follow up and reassess, including the repeat BMP and blood pressure". Code stores both as blocked by the missed cue, and the page shows them as "Not counted".
- The headline counts 1 critical item missed, not 2, because a blocked item is not a separate gap.
- The quote is the learner's text at characters 99 to 171 of the submitted hand-off. The model's own quote is never displayed.
- 9.46 s belongs to the original scoring run on Nov 18 only. Opening the stored result is not a scoring run.

Number labels are in `submission/feature-status.md`, section 3.

## 3. Recording rules

- **Educator footage in a separate browser session** (Sim's own browser, not the app's browser pane). It needs an educator guest on the local database.
- **Learner footage in the original guest pane only.** No sign-in, no cookie clearing and no new hand-off there. The local guest profile is valid until Nov 25.
- **If the learner session is lost:** omit the results segment, or use fixture footage with an on-screen label "Test rows, not a model result". Sim chooses. The fake-scoring label on the results page has not been seen in a browser, so fixture footage needs that check first.
- Before and after recording, read back: database kill switch on, daily and total budget $0.
- Synthetic-data banner visible in every app shot. No speed-up of app footage.
- If a segment runs long, cut "Either one alone wouldn't." first, then "So where does it stand?".

## 4. Rehearsal (Nov 18, learner path only)

Run on the local dev server in the original guest pane, with the database kill switch on and both budgets $0, read back before and after. No sign-in, no submit, no model call. The three kinds of figure below are separate and are not added together here.

**Narration word count (counted from section 1, recounted Nov 19 for the rewritten narration):** 41 + 45 + 36 + 62 + 56 + 59 + 47 = 346 words (counted by script from the table). The Nov 18 wording was 334 words.

**Estimated spoken duration (computed, not spoken):** 346 words at 150 words per minute is about 2:18 of speech, leaving about 0:37 of the 2:55 for clicks, scrolling and pauses. At 130 words per minute it is about 2:40. The densest segment is 0:00-0:15 (41 words in 15 s, about 164 words per minute; the Nov 18 wording was 168); the next are 2:33-2:55 (47 words in 22 s, about 128) and 2:05-2:33 (59 words in 28 s, about 126). Sim's read-through is the real measure.

**Measured click timings (learner path, 1280 x 720 viewport):**

| Step | Result | Measured |
|---|---|---|
| Open `/learn` | Guest session intact; "Your submitted hand-offs" lists the attempt with "See item feedback" | Server reply 73 ms, then 40 ms |
| Click "See item feedback" | Results page with "8 of 11 key items covered \| 1 critical item missed" | Server reply 265 ms on the first load of the route, 25 ms after; 77 ms from click to headline on the second run |
| Click "Chart line #14" on the missed item | Line #14 and its three items highlight; the page scrolls to line #14 | About 1.5 to 1.7 s of scrolling |
| Click "3 key items" on line #14 | Highlight clears | Immediate |
| Click "3 key items" on line #14 again | Line #14 and its three items highlight; the page scrolls back to the items | About 1.4 s of scrolling |

**What the rehearsal changed in the script**
- Selection is made with the buttons, not by clicking an item or a line itself: "Chart line #14" inside an item, and "3 key items" on the chart line.
- The item list and the chart are stacked in one column at this width, about 2,800 px apart. An item and its chart line are never on screen together; each click scrolls to the other. Allow for both scrolls (about 3 s in all) inside 1:35-2:05.
- The results page is titled "Bed 12: Falling Pressure and Low Potassium" and carries the synthetic banner and "Not clinically reviewed".
- No console errors and no server errors during the rehearsal.

**Educator path (0:15-0:40), rehearsed Nov 18 in a separate browser (Sim's Chrome), approved by Sim**

| Step | Result | Measured |
|---|---|---|
| "Continue as Guest — Educator" on `/login` | `/educator` opened directly, with no notice step. The count of guest profiles was 10 before and 10 after, so the browser already held a valid educator guest session and no new guest was created | Server reply 97 ms, then 66 ms |
| `/educator` | Alert banner for recognizing deterioration: "about 75% of new nurses missed a critical recognizing deterioration cue this week, and delayed-escalation and missed-lab reports are above baseline." "Incident reports this week: 4 (baseline weekly mean 0.875, threshold 2.875)." Fall safety is Watch | n/a |
| Click "Review evidence" | Drill-down with both signals, the eight baseline weeks, mean 0.875, SD 0.599, threshold above 2.875, and "Alert needs both signals above threshold within 7 days. One signal alone is Watch." | 351 ms from click to page on the first load of the route |

- The original learner pane was not used for this and still holds the stored result's session.
- **Two things the narration and caption say are not on these screens.** The pages do not name potassium: the two cues at about 75% appear as "Critical cue 5" and "Critical cue 6". The pages give the report total and the two category names, not the 3 and 1 split. Both come from the seed records, so the caption carries them.
- The drill-down is about 3,200 px tall at 1728 px wide; Signal A and Signal B sit side by side below the banner.

**Not rehearsed**
- The spoken read-through and the full runtime.
- Dev-server timings are from `next dev`; they are not timings of a production build.

## 5. Additions for the build with SBAR sections and the private preview (approved by Sim late on Nov 18)

Written late Nov 18 after Sim asked for both to be in the recording, and approved by Sim that night as written. **Sections 1 to 4 are unchanged.** They say there is no huddle footage and no new hand-off in the original learner pane; for the two shots below, this section applies instead. The original learner pane is still not used for a new hand-off. Both are caption-only: no narration words are added, and the time comes from the about 0:41 of pauses in section 4.

| Where | Shot | Caption |
|---|---|---|
| Inside 0:40-1:00, before the stored result | A scenario page in a **second learner session** (not the original pane, which must keep its stored result): "Start hand-off", choose "SBAR sections", the four boxes on screen. Nothing is submitted. About 4 s | "SBAR sections: guided practice. The interface supplies the section order. One text is submitted either way." |
| Inside 0:15-0:40, after the drill-down | In the educator session, on a huddle that educator owns: click "Preview learner view". About 4 s | "Private preview · Only you can see this huddle. A guest or demo educator's huddle is never published to learners." |

- **The preview shot needs a huddle owned by the recording educator session.** With the kill switch on, a new draft cannot be written. The local guest huddle from the Nov 18 real call can be used only from the browser session that owns it. If no session owns one, drop this shot.
- **A hand-off typed in sections has not been scored by a model.** The shot must not suggest a result for it.
- **Sign-in page.** `/login` now shows the demo account form under the two guest buttons. Any shot of that page will show it; the narration does not mention accounts.
- **Runtime.** Two shots of about 4 s each leave about 0:29 for clicks, scrolling and pauses with the Nov 19 narration (0:33 with the Nov 18 wording). Not rehearsed.

