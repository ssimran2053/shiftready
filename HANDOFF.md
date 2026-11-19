# Handoff — Wed Nov 18, 2026 (S3 drafted, S2 review copy made; Sim's confirmations, S4 and the portal submission left)

## 1. Current Objective
**Phase L5, Submission: finish S2 and S3 after Sim's confirmations, then Sim's S4 recording and the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. **S2, S3, S4, S5, B4 and B5 are unticked; hand-off scoring and results stay Partial. E6 (huddle) is Planned and unbuilt.**

## 2. Repository State
- Branch `main`. `origin/main` = `b76c25b`. Local is ahead by `f32efd1`, `4ade06e`, `e307d5c`, `a0e45c5`, `cc709fe`, `8d15bc8`, `51559d8`, `28093fd` and this handoff commit. **None is pushed.** No app code changed since `6616bb3`. Confirm with `git status -sb`.
- No uncommitted changes after the handoff commit. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- **Hosted database and production:** not touched and not re-read in this session. Last read Nov 18 about 23:14 UTC: guest creation open (168 hours, 10 per address per hour, 100 per hour); kill switch on, both budgets 0, no price row. Production serves `b76c25b` on `shiftready-mauve.vercel.app`.
- Local database and dev server: not used.

## 3. State of Play
- [VERIFIED on `a0e45c5`] `pnpm vitest run`: 1,229 passed, 30 files. No code changed afterwards.
- [VERIFIED on `28093fd`] `pnpm tsc --noEmit` exit 0; `pnpm build` passed.
- [VERIFIED on `8d15bc8`] Character-count script on the paste-ready text: summary 1,990 of 2,000; "built during the challenge" 1,475 of 1,500; team capability 779 of 1,000. Plain ASCII.
- [VERIFIED on `51559d8`] `python build-deck.py` plus a PowerPoint export: PDF 16 pages, 662,182 bytes (limit 5 MB); PPTX 16 slides; every page viewed, no overlap, no text off the page; page 11 links to the live URL, which answered 200 at `/login`. Banned-wording `grep` on `submission/`: no hits.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] Six `[CONFIRM]` items (section 5); the portal's field labels, limits and challenge window; clicking the slide 11 link in a PDF viewer; S4 recording; the portal submission; any push; the rest of B4 Part B; D4.
- [NOT STARTED] Final PDF; E6; B6.

## 4. Modified & Key Files
- `submission/form-answers.md`: S3 answers, counts table, items for Sim.
- `submission/deck-content.md`: text of the 16 slides; the wording source.
- `submission/build-deck.py`: fills a copy of the template from that text. Wording is duplicated in it: change both.
- `submission/ShiftReady-deck.pptx`, `ShiftReady-deck-review.pdf`: the review copy, not the final file.
- `submission/feature-status.md`, `submission/video-script.md`: updated wording (hosted checks, synthetic sentence, opener).
- `docs/CHANGELOG.md` (2026-11-18 "S3 form answers and S2 deck"), `PROJECT_STATE.md`.

## 5. Active Decisions & Constraints
- **Open `[CONFIRM]` items:** country; age declaration; conflict of interest (draft "None"); each sentence of the IP declaration; no reused earlier code (`docs/02b` §4.3); provider retention terms (no claim while open).
- **Synthetic wording:** "The patient charts, seeded learner records and incident reports are synthetic." Never "all learners" or "everything": real visitors create guest profiles and submit text.
- **Huddle sentence, verbatim:** "Educators can review the evidence behind an Alert. Huddle drafting and approval are planned."
- **Labels:** 10-seed means are synthetic back-test results; the live score is one local observation (9.46 s, the original Nov 18 run only); targets are targets.
- **Sim:** computer science student, Independent, solo; AI assistance disclosed. One outside figure only (Kavanagh and Sharpnack 2021); the other four of `docs/02a` §1.2 are unverified and unused. No pricing figure.
- Slide 12 says "pilot on a hospital unit", not "hospital pilot" (`docs/02a` §0.2).
- **Guests:** at the end of judging, close guest creation and run `pnpm guests:cleanup`. Notice `typed-2` text is fixed.
- Paid calls, hosted changes and every push need Sim's approval for that step. Commit format `CLAUDE.md` §9; stage files by name; gate commits on real exit status.

## 6. Risks & Failing Checks
- No failing checks known.
- **The video opener is now the densest segment:** 42 words in 15 s, about 168 words per minute; total 334 words. Sim's read-through decides on a trim.
- The summary has 10 characters of room (2 if a line break counts as two). Recount after any edit.
- The template is not in the repository (Sim's Downloads); the scratch Python environment may be gone. Rebuild needs `python-pptx`.
- The Kavanagh figure was checked through a page fetch, not the PDF.
- Carried over: the local results-pane guest must accept `typed-2` before recording, and losing that cookie loses the Nov 18 result; no CI runs the tests; prompt loading on Vercel is open; Vercel's `MODEL_KILL_SWITCH` was not read.
- Deadline Fri Nov 20, 10:29 AM PT; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- Re-exporting the same PPTX path through PowerPoint: it reused the copy it still had open and wrote a stale PDF. Export a uniquely named temporary copy and close it afterwards.
- LibreOffice is not installed; PowerPoint through AppleScript works.
- Empty table cells default to 18 pt and stretch rows; `build-deck.py` sets the paragraph size.
- `pnpm licenses list --prod` is the license source; do not read `node_modules`.
- Carried over: Claude's Chrome tools cannot open Incognito windows; the app's browser pane is not signed in to Vercel; hash comparisons across databases need `set local time zone 'UTC'`; chaining a commit after a filtered test command; `http://127.0.0.1:3000` as a dev origin; `psql` through a zsh variable; reading `.env.local`; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim supplies the six `[CONFIRM]` answers and the portal's field list. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and @submission/deck-content.md. Verify `git status -sb` and run `pnpm vitest run`. Then apply my confirmations to `deck-content.md`, `build-deck.py` and `form-answers.md`, rebuild the PPTX, export the final PDF and repeat the page, size, link and marker checks. Wait for my approval before any push."
