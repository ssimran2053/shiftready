# Handoff — Wed Nov 18, 2026 (S2 ticked and pushed; S3, S4 and S5 left)

## 1. Current Objective
**Phase L5, Submission: finish S3 from the portal's own field list, then Sim's S4 recording and the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. **S3, S4, S5, B4 and B5 are unticked; hand-off scoring and results stay Partial. E6 (huddle) is Planned and unbuilt.**

## 2. Repository State
- Branch `main`. `origin/main` = `124f8a8` (pushed Nov 18, `b76c25b..124f8a8`). Local is ahead by this handoff commit only, **not pushed**. Confirm with `git status -sb`.
- No uncommitted changes after the handoff commit. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- No app code changed since `6616bb3`. **Production was not checked after the push**; last confirmed on `b76c25b` at `shiftready-mauve.vercel.app`.
- Hosted database: not touched or re-read. Last read Nov 18 about 23:14 UTC: guest creation open; kill switch on, both budgets 0, no price row.

## 3. State of Play
- [VERIFIED on `2f035a7`] `pnpm vitest run`: 1,231 passed, 31 files. No code changed afterwards.
- [VERIFIED on `124f8a8`] `pnpm tsc --noEmit` exit 0; `pnpm build` passed.
- [VERIFIED on `3d4475f`] `python build-deck.py` plus a PowerPoint export: `submission/ShiftReady-deck.pdf`, 16 pages, 661,177 bytes (limit 5 MB). Page text compared with the build before it: only pages 2, 8, 13, 14 changed. Pages 2, 6, 13, 14 viewed as images. No `[CONFIRM]` or "Draft" text. Page 11 links to the live URL. Banned-wording `grep` on `submission/`: no hits.
- [VERIFIED] `git push origin main`, then `git status -sb` after a fetch: level with `origin/main` at `124f8a8`.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] The portal's field labels, limits and challenge window (S3); provider retention terms; whether Sim's name may appear only on slides 2 and 13; clicking the slide 11 link in a PDF viewer; the S4 recording; the portal submission; any push; the rest of B4 Part B; D4.
- [NOT STARTED] E6; B6.

## 4. Modified & Key Files
- `submission/ShiftReady-deck.pdf`: the approved deck for upload. `ShiftReady-deck.pptx`: editable copy. The review PDF was removed.
- `submission/deck-content.md`: wording source; last section lists Sim's confirmations and what is open.
- `submission/build-deck.py`: fills the template. Wording is duplicated in it: change both.
- `submission/form-answers.md`: S3 answers and counts; section 4 lists what Sim must check; section 2.3 is optional.
- `submission/backtest/DIAGNOSTIC.md`: source of the slide 6 counts.
- `PROJECT_STATE.md` (S2 ticked, Evidence Log), `docs/CHANGELOG.md` (four Nov 18 entries from "S2 review copy rebuilt" on).

## 5. Active Decisions & Constraints
- **Sim's answers (Nov 18):** country "United States"; age 24; conflict "None"; no code reused from an earlier project; IP declaration confirmed.
- **Synthetic wording, also in the slide 13 declaration:** "The patient charts, seeded learner records and incident reports are synthetic." Never "all learners": real visitors create guest profiles and submit text.
- **Retention:** slide 8 says the terms are open until verified and makes no claim. Sim has not answered.
- **Huddle sentence, verbatim:** "Educators can review the evidence behind an Alert. Huddle drafting and approval are planned."
- **Labels:** 10-seed means are synthetic back-test results; the live score is one local observation (9.46 s); targets are targets.
- S2 was ticked on Sim's approval of the PDF. Any deck edit means a rebuild and the same checks.
- **Guests:** at the end of judging, close guest creation and run `pnpm guests:cleanup`.
- Paid calls, hosted changes and every push need Sim's approval for that step. Commit format `CLAUDE.md` §9; stage files by name; gate commits on real exit status.

## 6. Risks & Failing Checks
- No failing checks known.
- Production after the push is unverified; S5 must confirm the served commit and re-run the Incognito judge flow.
- Deck pages other than 2, 6, 13, 14 were not viewed again as images after the rebuilds.
- The summary has 10 characters of room (2 if a line break counts as two). Recount after any edit.
- "United States" and the age wording were not matched against the portal's own fields.
- The video opener is the densest segment (42 words in 15 s); Sim's read-through decides on a trim.
- The scratch Python environment (`python-pptx`, `pymupdf`) is in a session scratchpad and may be gone; the template is in Sim's Downloads, not the repository.
- Carried over: the local results-pane guest must accept `typed-2` before recording; no CI runs the tests; prompt loading on Vercel is open; Vercel's `MODEL_KILL_SWITCH` was not read.
- Deadline Fri Nov 20, 10:29 AM PT; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- The Read tool cannot render PDF pages here (`pdftoppm` missing). Render with `pymupdf` in a scratch venv and read the PNG.
- `${PIPESTATUS[0]}` is empty in zsh: run the command alone and read `$?`.
- `git rev-parse --short HEAD origin/main` fails with "Needed a single revision": pass one revision per call.
- Re-exporting the same PPTX path through PowerPoint writes a stale PDF: export a uniquely named copy and close it.
- LibreOffice is not installed; PowerPoint through AppleScript works.
- Carried over: Claude's Chrome tools cannot open Incognito windows; the app's browser pane is not signed in to Vercel; reading `.env.local`; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim pastes the portal's field list with limits. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and @submission/form-answers.md. Run `git status -sb` and `pnpm vitest run`. Then fit the answers to the portal fields I paste, recount every limit, and wait for my approval before ticking S3 or pushing."
