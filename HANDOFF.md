# Handoff — Wed Nov 18, 2026 (hosted scoring opened and proven once; submission texts must be reworded; S4 and the portal submission left)

## 1. Current Objective
**Phase L5, Submission: Sim's S4 recording, then the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. **S4, S5, B4 and B5 are unticked; hand-off scoring and results stay Partial. E6 (huddle) is Planned and unbuilt.**

## 2. Repository State
- Branch `main`. `origin/main` = `a3dbee5` (pushed Nov 18, `124f8a8..a3dbee5`). Local is ahead by three records commits (push and mapping, judge flow, this handoff), **not pushed**. A push redeploys production. Confirm with `git status -sb`.
- No uncommitted changes after the records commit. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- No app code changed since `6616bb3`. **Production serves `a3dbee5`** (Vercel deployment `7Q7h9wta3SVNYedhYQhJZdiuzVEX`: Ready, Production, Current, `shiftready-mauve.vercel.app`; read Nov 19 about 01:14 UTC).
- Hosted database: not read. The Nov 19 judge flow added one guest learner, one guest educator and one submitted attempt (ids not recorded). Last read Nov 18 about 23:14 UTC: guest creation open; kill switch on, both budgets 0, no price row.

## 3. State of Play
- [VERIFIED, Nov 18 about 5:05 PM Pacific] `pnpm vitest run`: 1,231 passed, 31 files. `pnpm tsc --noEmit` exit 0; `pnpm build` passed. Only records and `submission/form-answers.md` changed afterwards.
- [VERIFIED] Portal "Project Submission" form read in Sim's signed-in Chrome: ten required fields, listed with options and answers in `submission/form-answers.md` section 0. Nothing was typed or submitted.
- [VERIFIED] Counts by script: summary 1,990 of 2,000 (1,998 if a line break counts as two); built 1,475 of 1,500 (1,483); link 35 of 1,024. Banned-wording `grep` on the form answers: no hits.
- [VERIFIED] S3 ticked on Sim's approval of the answers as drafted.
- [VERIFIED on `a3dbee5`, live] Without a session: health and `/login` 200, both guest buttons, `/learn` and `/educator` redirect to `/login`. In existing test sessions: Alert, drill-down, scenario list, chart page; no console errors.
- [VERIFIED on `a3dbee5`, live, Nov 19 about 01:17 UTC] Judge flow with fresh guests in a Chrome tab with no session (Incognito per Sim): notice, chart, one saved and locked submission with the scoring-paused message, educator Alert and drill-down.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] The S4 recording and its link; the portal submission; any push; provider retention terms; whether Sim's name may appear only on slides 2 and 13; clicking the slide 11 link in a PDF viewer; the rest of B4 Part B; D4.
- [NOT STARTED] E6; B6.

## 4. Modified & Key Files
- `submission/form-answers.md`: section 0 is the portal's field list in order with each answer; sections 2.1 and 2.2 are the two long texts to paste; section 4 records Sim's approval.
- `submission/ShiftReady-deck.pdf`: the approved deck for upload (661,177 bytes; portal limit 5 MB).
- `submission/video-script.md`: approved S4 script.
- `PROJECT_STATE.md` (S3 ticked; Evidence Log rows for S3, the push and mapping, and the judge flow), `docs/CHANGELOG.md` (three Nov 18 entries from "S3 ticked" on).

## 5. Active Decisions & Constraints
- **Hosted scoring is open (Sim's decision, Nov 18).** Database switch off, daily $2, total $5, price row `claude-sonnet-5-5`; Vercel `MODEL_KILL_SWITCH` off (Sim); notice `typed-3` live. First hosted score succeeded on `317673d` (attempt `97c0b959-…`, $0.0215, one call). To close: `update access_limits set kill_switch = true`, then restore the paused notice wording.
- **Submission texts reworded for open scoring (Sim approved the wording, Nov 18).** Form answers: summary 1,987, built 1,491 (9 characters of room, 1 if a line break counts as two). Deck rebuilt: `submission/ShiftReady-deck.pdf`, 16 pages, 661,866 bytes. **S2 is unticked until Sim approves the rebuilt PDF** (pages 4, 6, 7, 8, 11, 15 changed).
- **Portal answers:** challenge `[Population Health] Population and Workforce Health Early Warning`; stage `Prototype`; technology `AI agent`, `Software application`, `Analytics`; `Software`; link `https://shiftready-mauve.vercel.app`; conflict: only the "None" box, ticked by Sim in person.
- **The form has no** title, one-line, success-measure, country or age field.
- **Deadline:** Fri Nov 20, 10:29 AM Pacific. The form shows local time under an "IST" label; its countdown agrees with Pacific. Submit Thu Nov 19.
- **Synthetic wording:** "The patient charts, seeded learner records and incident reports are synthetic." Never "all learners".
- **Huddle sentence, verbatim:** "Educators can review the evidence behind an Alert. Huddle drafting and approval are planned."
- **Video field:** link viewable by anyone who has it, under 3 minutes, at most 1,024 characters.
- Any edit to a pasted text means a recount. Any deck edit means a rebuild and the same checks.
- **Guests:** at the end of judging, close guest creation and run `pnpm guests:cleanup`.
- Paid calls, hosted changes, every push, and typing into or submitting the portal form need Sim's approval for that step. Commit format `CLAUDE.md` §9; stage files by name; gate commits on real exit status.

## 6. Risks & Failing Checks
- No failing checks known.
- The portal cannot be submitted without the video link (required field). A later push redeploys: re-confirm the served commit before submitting.
- The hosted database was not read after the judge flow: two more test guests and one more test attempt exist and are left to expire.
- How the portal counts a line break was not seen. The summary has 10 characters of room, 2 if a line break counts as two.
- The form has an "AI Evaluation Score Feedback" rating under Submit; what it scores was not seen.
- The video opener is the densest segment (42 words in 15 s); Sim's read-through decides on a trim.
- Carried over: the local results-pane guest must accept `typed-2` before recording; no CI runs the tests; prompt loading on Vercel is open; Vercel's `MODEL_KILL_SWITCH` was not read; the scratch Python environment for the deck may be gone and the template is in Sim's Downloads.

## 7. Dead Ends (Do Not Retry)
- The app's browser pane is not signed in to `hack2skill.com` or Vercel. Claude in Chrome is signed in to Hack2skill; it cannot open Incognito windows.
- The Read tool cannot render PDF pages here (`pdftoppm` missing). Render with `pymupdf` in a scratch venv and read the PNG.
- `${PIPESTATUS[0]}` is empty in zsh: run the command alone and read `$?`.
- `date -j` fails here (GNU `date` is first on the path).
- `PROJECT_STATE.md` is over the Read limit: read it in two parts or `grep` it.
- Carried over: `git rev-parse --short` takes one revision per call; export the deck from a uniquely named PPTX copy; LibreOffice is not installed; never read `.env.local`; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim records the S4 video (captions on, under 3 minutes, link viewable by anyone) and sends the link and runtime. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and @submission/form-answers.md. Run `git status -sb` and `pnpm vitest run`. Record the video link and runtime for S4, re-confirm which commit production serves, list the Incognito judge-flow steps and the ten portal answers for me, and wait for my approval before any push or portal action."
