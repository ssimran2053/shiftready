# ShiftReady video script (ticket S4)

Script approved by Sim on Nov 18, 2026, as committed at `2d08378`; the opener's last sentence was changed later on Nov 18 with Sim's approval. Ticket S4 stays open until the captioned recording is complete and its runtime is confirmed under three minutes. REQ-NONFUNC-041; `docs/06b` §3. Written Wed Nov 18, 2026. Target 2:55, under the 3-minute limit. One narrator (Sim). Footage from the live site (Sim's decision, Nov 19).

**Changed on Nov 18 after the first approval; the huddle wording was approved by Sim that day:** the last narration line now lists the educator huddle as Partial, not planned (E6 is built and Sim decided it goes live), which adds one word. On the E6 build the Alert button reads "Review evidence and draft huddle", not "Review evidence"; footage of the dashboard must be taken on that build or the caption will not match. The video still shows no huddle footage (true on Nov 18; changed on Nov 19, see below).

**Narration rewritten Nov 19 to sound spoken; approved by Sim on Nov 19 with two wording fixes; not yet read aloud.** The two fixes: the opener names the pattern before pointing to it ("that's a pattern, and it can go unnoticed … looks for it"), and the 4-West line says "In their practice hand-offs" instead of "In practice", which could be heard as "in reality". The facts, numbers, order of segments, on-screen column and the learner's quote are unchanged. What changed: contractions and shorter sentences; a spoken hand-over between the unit Alert and the single learner ("Now, one learner."); "stored result" is said as "saved result"; the line about one signal now reads "Either one alone wouldn't."; the opener says the pattern "can go unnoticed" instead of "nobody may see the pattern"; the closing segment opens with "So where does it stand?". Percentages are written as numerals and said as "percent". Earlier approved wording: `2d08378` plus the Nov 18 changes above.

**Changed Nov 19 on Sim's decision: the video is recorded on the live site (`https://shiftready-mauve.vercel.app`), with one hand-off scored live and one huddle drafted live. The narration lines for 0:40-1:00 and 2:33-2:55 were redrafted for this and approved by Sim on Nov 19. The rules in sections 3 and 5 were redrafted too and approved by Sim on Nov 19.** The hand-off is the same synthetic text that was scored on the local build on Nov 18 (`h4_missed`, 584 characters); the narration says the text is the same and the run is new. It never presents the new result as the Nov 18 result. Where sections 2 and 4 describe the stored local result and the local rehearsal, they describe the fallback, not what is recorded.

The video shows only what runs. There is no voice call or policy answer. Two different things are on screen, and the narration separates them: a **seeded unit-level Alert** (many synthetic learners and synthetic incident reports) and **one learner's result, scored on camera**.

## 0. The video as recorded and uploaded (Nov 19)

**Link:** `https://youtu.be/uPHFjbYAt80` (YouTube, Unlisted, uploaded by Sim). **Length:** 2:53.1 by the file (YouTube shows 2:54); under 3 minutes. File: `ShiftReady-demo-cut-v4.mp4` on Sim's Desktop, not in the repository.

**It does not follow the script in section 1.** Sim recorded one take on the live site with improvised narration (original 3:00.4). Claude cut it at Sim's request: five silent pauses removed, background hum reduced and the level raised, captions of the spoken words burned in (from an automatic transcript corrected by reading, not by ear), four on-screen notes (seeded Alert data; live huddle draft; live hand-off score as the same text as Nov 18; modeled back-test with the 0.07 false-Alert figure), and a 5-second closing card with Built, Partial, Planned, synthetic data and "Nothing here has been clinically reviewed".

**Known departures, by Sim's decision (Nov 19).** Two spoken lines are inaccurate and carry no correcting note: "you are able to create an account as a learner or educator" (public sign-up creates learner accounts; educator accounts are set up by an administrator) and "the learner view is only coded here… planned to be coded into the learner's dashboard" (approved unit huddles are shown on the learner page; a guest educator's huddle is private). Claude proposed cutting or annotating both; Sim chose to keep them without notes. The huddle is approved on camera a few seconds after the draft appears. Another voice is faintly audible in the first 15 seconds; Sim kept it. The potassium cue is not named in the narration.

**Not checked by Claude:** the audio by ear, and every frame (frames were sampled every 6 seconds).

## 1. Script

| Time | Words | Narration | On screen |
|---|---|---|---|
| 0:00-0:15 | 41 | "One new nurse missing a cue at hand-off is one moment. When many miss the same cue, that's a pattern, and it can go unnoticed. ShiftReady is a prototype that looks for it. The patient and unit data here are synthetic." | Title, then the app with the synthetic-data banner |
| 0:15-0:40 | 45 | "This is synthetic 4-West. In their practice hand-offs, about 75% of learners missed the potassium cue. The unit also logged four incident reports in two categories, which is above its alert threshold. It took both signals together to trigger this alert. Either one alone wouldn't." | **Live site, guest educator, in a separate browser session.** `/educator`: Alert banner, then the drill-down, then the live huddle draft and its preview (section 5). Caption: "Seeded synthetic unit data. The evidence page names the cue. From the seed records, not shown on this page: the 4 reports are 3 delayed-escalation and 1 missed-lab-follow-up. 4 against a threshold of 2.875" |
| 0:40-1:00 | 34 | "Now, one learner. This is the same hand-off text I scored on November 18. I'm scoring it again now, on the live site, with a Claude model. Last time, that took about ten seconds." | **Live site, a new guest learner session.** "Bed 12: Patient hand-off", "Start hand-off", paste the text in the free-text box, submit, wait (not sped up), then the counts and "See item feedback". Caption: "Live site. The same synthetic hand-off text as the Nov 18 local run, scored again now. One new observation" |
| 1:00-1:35 | 62 | "There's no grade here, just counts. 8 of 11 key items covered, 1 critical item missed. The hand-off never mentions potassium, so that cue is missed. Two other items depend on it: linking low potassium to rhythm risk, and following up the repeat lab. Code marks both Not counted. No credit, but no extra gaps either. One missed cue is one gap." | Headline; counts 8 / 0 / 1 / 2 / 0; the "Critical item missed" card with "2 items that depend on it are not counted."; one dependent item with its sentence naming "Reports potassium 3.1 and the pending repeat BMP" |
| 1:35-2:05 | 56 | "When an item is covered, You said shows the learner's own words, pulled from what they submitted and checked by code: 'His blood pressure has been falling, from 118 over 70 down to 90 over 58.' If I select the missed item, chart line 14 lights up. Select line 14, and its three items light up." | "Reports the low or falling blood pressure" with its quote. Then the three clicks of section 4: "Chart line #14" on the missed item (the page scrolls to line #14, highlighted), "3 key items" on line #14 (clears), "3 key items" again (the page scrolls back to the three highlighted items) |
| 2:05-2:33 | 59 | "I tested the alert rule on simulated timelines, across ten seeds. On average, it caught 33% of injected problems, and 25% of its alerts were true early warnings. Both miss their targets of 80 and 60%. False alerts averaged 0.07 per 26 control unit-weeks, under the limit of 1. Modeled numbers: a test of the logic, not real-world prediction." | `submission/backtest/MULTI_SEED.md` table with its limitation line. Caption: "Modeled. Sensitivity 33% (target at least 80%), positive predictive value 25% (target at least 60%), false Alerts 0.07 (target at most 1)" |
| 2:33-2:55 | 50 | "So where does it stand? Scoring, results and the educator huddle are Partial. Besides the run you just watched, there are two measured live scoring results, both from November 18. The rest runs on test rows. Voice calls and policy answers are still planned. Nothing here has been clinically reviewed." | Status table from `submission/feature-status.md`, then `/limitations`, then title |

Captions are required and match the narration.

## 2. Why the script can say this

Read back from the stored result on Nov 18 (read-only):

- The missed item is "Reports potassium 3.1 and the pending repeat BMP" (critical, chart line #14). The submitted hand-off does not mention potassium.
- Two items depend on it: "Links low potassium and the loop diuretic to dysrhythmia risk" (also critical) and "States what to follow up and reassess, including the repeat BMP and blood pressure". Code stores both as blocked by the missed cue, and the page shows them as "Not counted".
- The headline counts 1 critical item missed, not 2, because a blocked item is not a separate gap.
- The quote is the learner's text at characters 99 to 171 of the submitted hand-off. The model's own quote is never displayed.
- 9.46 s belongs to the original scoring run on Nov 18 only. Opening the stored result is not a scoring run.

Number labels are in `submission/feature-status.md`, section 3.

## 3. Recording rules (redrafted Nov 19 for the live site; approved by Sim on Nov 19)

- **Everything is recorded on the live site**, signed in through the guest buttons. The local database stays closed (kill switch on, budgets $0) and is not used, except for the fallback below.
- **Educator footage:** a guest educator session in Sim's own browser. **Learner footage:** a new guest learner session. Accept each notice before recording starts.
- **The hand-off:** paste the `h4_missed` text from `content/scenarios/bed12.seed-attempts.json` into the free-text box, not the SBAR sections (a hand-off typed in sections has not been scored by a model). It leaves out potassium.
- **Read results from the screen.** The 1:00-2:05 narration is written for the Nov 18 result of this text (8 of 11 covered, 1 critical item missed, 2 not counted, and the blood-pressure quote). A new run can differ. Say the counts and the quote that are on screen. If the potassium item is not shown as missed, the 1:00-2:05 narration does not apply: use the fallback.
- **Fallback:** the stored Nov 18 result in the original local guest pane, introduced with "Here's the saved result from November 18." No sign-in, no cookie clearing and no new hand-off in that pane.
- **Limits on the live site:** a guest can start five new hand-offs per hour, and scoring and huddle drafts draw on the shared daily budget of $2. Each take is a paid call (about 2 cents for a score and 1 cent for a huddle on Nov 18).
- **Every scored take is a new live scoring result.** The form answers and the deck say two results, dated Nov 18; they stay true as dated statements. The narration counts the on-camera run separately.
- Synthetic-data banner visible in every app shot. No speed-up of app footage, including the wait for the score.
- If a segment runs long, cut the SBAR sections shot first, then "Either one alone wouldn't.", then "So where does it stand?".

## 4. Rehearsal (Nov 18, learner path only)

Run on the local dev server in the original guest pane, with the database kill switch on and both budgets $0, read back before and after. No sign-in, no submit, no model call. The three kinds of figure below are separate and are not added together here.

**Narration word count (counted from section 1, recounted Nov 19 after the live-site redraft):** 41 + 45 + 34 + 62 + 56 + 59 + 50 = 347 words (counted by script from the table). The Nov 18 wording was 334 words.

**Estimated spoken duration (computed, not spoken):** 347 words at 150 words per minute is about 2:19 of speech, leaving about 0:36 of the 2:55 for clicks, scrolling, pauses and the two live waits. At 130 words per minute it is about 2:40. The densest segment is 0:00-0:15 (41 words in 15 s, about 164 words per minute). Sim's read-through is the real measure.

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
- **Changed Nov 19 (`1132c40`, K12):** the evidence page now names each cue. Two cues show the same rounded percentage, about 75%: "Reports potassium 3.1 and the pending repeat BMP" and "Links low potassium and the loop diuretic to dysrhythmia risk", which depends on the first. The Alert banner still names the cue family only. **One thing the caption says is not on these screens:** the pages give the report total and the two category names, not the 3 and 1 split. It comes from the seed records, so the caption carries it. (On Nov 18 the cues appeared as "Critical cue 5" and "Critical cue 6".)
- The drill-down is about 3,200 px tall at 1728 px wide; Signal A and Signal B sit side by side below the banner.

**Not rehearsed**
- The spoken read-through and the full runtime.
- Dev-server timings are from `next dev`; they are not timings of a production build.

## 5. SBAR sections shot and the live huddle (approved by Sim late on Nov 18 as two caption-only shots; redrafted Nov 19 for the live huddle draft and approved by Sim that day)

Written late Nov 18 after Sim asked for both to be in the recording, and approved by Sim that night as two caption-only shots. **Redrafted Nov 19 for the live site:** the huddle is now drafted on camera, and the SBAR shot is taken in the live learner session. No narration words are added; the time comes from the room left in section 4.

| Where | Shot | Caption |
|---|---|---|
| Inside 0:40-1:00, before the paste | In the live learner session: "Start hand-off", choose "SBAR sections", the four boxes on screen for about 4 s, then switch back to "Free text" for the paste. First to be cut if time is short | "SBAR sections: guided practice. The interface supplies the section order. One text is submitted either way." |
| Inside 0:15-0:40, after the drill-down | In the live educator session: click "Draft huddle" (a live Claude call; 4.6 s in one Nov 18 observation), then "Preview learner view" for about 4 s. Do not tick the confirmation box or approve on camera | "Drafted live by a Claude model. Private preview · Only you can see this huddle. A guest or demo educator's huddle is never published to learners." |

- **The live draft gives the recording session its own huddle**, which the preview needs. If the draft is refused by the length check (1 of 3 was on Nov 18 with the earlier prompt), try once more; if it is refused again, drop both huddle shots.
- **A hand-off typed in sections has not been scored by a model.** The shot must not suggest a result for it.
- **Sign-in page.** `/login` now shows the demo account form under the two guest buttons. Any shot of that page will show it; the narration does not mention accounts.
- **Runtime.** Computed, not rehearsed: the SBAR shot (4 s), the huddle draft (about 5 s), the preview (4 s), the wait for the score (about 10 s, partly under narration) and the two scrolls (3 s) come to about 0:26 against about 0:36 of room.

