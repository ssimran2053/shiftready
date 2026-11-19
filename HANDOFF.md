# Handoff — Wed Nov 18, 2026 (hosted scoring open and scored once; S2, S3 ticked; B6 built locally and texts reworded, not pushed; S2 and S3 await re-approval; S4 and S5 left)

## 1. Current Objective
**Phase L5, Submission: Sim's S4 recording, then the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. **S4, S5, B4 and B5 are unticked; scoring and results stay Partial. B6 (review queue) is built and verified locally (`eafef58`), unticked, not pushed, not on the hosted site. E6 (huddle) is unbuilt and waits on Sim's decision about policy text.**

## 2. Repository State
- Branch `main`. `origin/main` = `c5778eb` (pushed Nov 18). Local is ahead by the earlier handoff commit, the B6 commit `eafef58` and its records commit, **not pushed**. Confirm with `git status -sb`.
- No uncommitted changes after the handoff commit. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- Hosted app code last changed in `4fe59b9` (notice `typed-3`); local app code in `eafef58` (B6). Production: Vercel `success` for `c5778eb`; the deployment page was not read.
- Hosted database (read Nov 19 about 01:48 UTC): kill switch off, daily 2,000,000 and total 5,000,000 micro-USD, price row `claude-sonnet-5-5` 2,000,000 / 10,000,000; guests open (168 h, 10, 100); 1 `model_usage` row, 2 `audit_log` rows.

## 3. State of Play
- [VERIFIED on `4fe59b9`] `pnpm vitest run`: 1,231 passed, 31 files. No app code changed afterwards.
- [VERIFIED on the handoff commit] `pnpm tsc --noEmit` exit 0; `pnpm build` passed.
- [VERIFIED on production `317673d`] One hosted score: attempt `97c0b959-…` `succeeded`; 6 covered, 3 partly, 0 missed, 2 held of 11; one generation call, 9.7 s; reserved $0.44, settled $0.0215; results page opened.
- [VERIFIED on production `a3dbee5`] Judge flow with fresh guests (learner and educator) in a Chrome tab with no session.
- [VERIFIED] Counts by script: summary 1,987 of 2,000 (1,995 if a line break counts as two); built 1,491 of 1,500 (1,499). Banned-wording `grep` on `submission/`: no hits.
- [VERIFIED] Deck rebuilt for B6: 16 pages, 662,308 bytes; only pages 3, 7, 9, 11, 15 differ from the PDF at `c5778eb`; all five viewed as images. **S2 and S3 are unticked until Sim approves** (built answer now 1,485 of 1,500, 1,493 if a line break counts as two).
- [VERIFIED on `c5778eb`, no session] Health 200; guest buttons on `/login`; `/learn` redirects to `/login`.
- [VERIFIED on `eafef58`, local] B6: `pnpm vitest run` 1,252 passed, 33 files; tsc exit 0; build passed; browser check as a guest educator (CHANGELOG 2026-11-18 B6).
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] The S4 recording and link; the portal submission; any push; retention terms; Sim's name on slides 2 and 13 only; clicking the slide 11 link in a PDF viewer; the rest of B4 Part B; D4.

## 4. Modified & Key Files
- `lib/auth.ts` lines 11-31: notice `typed-3`; line 4 says hand-offs are sent to Claude for scoring.
- `submission/form-answers.md`: section 0 maps the portal's ten fields to the answers; 2.1 and 2.2 are the texts to paste.
- `submission/ShiftReady-deck.pdf`: approved deck for upload. `deck-content.md` and `build-deck.py` hold the same wording: change both.
- `submission/video-script.md`: approved script; the 2:33 line now says two live results. It still shows the stored local result.
- `submission/feature-status.md` section 2.1: local and hosted results.

## 5. Active Decisions & Constraints
- **Hosted scoring is open for judging (Sim, Nov 18), against Claude's recommendation.** Each score reserves about $0.44 before it runs, so $2 a day allows a few concurrent scores.
- **To close scoring:** `update access_limits set kill_switch = true`, or set Vercel `MODEL_KILL_SWITCH=true` and redeploy; then restore the paused notice wording and the submission texts.
- **Portal answers:** `[Population Health] Population and Workforce Health Early Warning`; `Prototype`; `AI agent`, `Software application`, `Analytics`; `Software`; link `https://shiftready-mauve.vercel.app`; only the "None" conflict box, ticked by Sim.
- **Educators cannot see a learner's hand-off.** Dashboard and evidence page are group-level from seeded snapshots; held items stay held.
- **Labels:** "one local observation", "one hosted observation"; 10-seed means are synthetic back-test results.
- **Huddle sentence, verbatim:** "Educators can review the evidence behind an Alert. Huddle drafting and approval are planned."
- **After judging:** close guest creation, close scoring, run `pnpm guests:cleanup`.
- Paid calls, hosted changes, every push and any portal action need Sim's approval for that step. Commit format `CLAUDE.md` §9.

## 6. Risks & Failing Checks
- No failing checks known.
- The deck, form answers and feature status now describe B6, which is not deployed. Submit them only after B6 is pushed and seen on the live site, or restore the texts from `c5778eb`.
- Hosted scoring has run once. Not observed: the retry path, two guests at once, a budget refusal, the other Part B texts.
- The token count runs before the rate limit and the budget (unmetered requests); Sim did not say whether that is accepted.
- Slide 8 says provider retention terms are open, while visitor text now goes to the provider.
- The built answer has 15 characters of room, 7 if a line break counts as two.
- A push redeploys production; re-confirm the site before submitting.
- Test guests and attempts from Claude's checks are left to expire.
- Deadline Fri Nov 20, 10:29 AM Pacific; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- The app's browser pane is not signed in to Hack2skill or Vercel. Claude in Chrome reaches Hack2skill; its Incognito tabs are not signed in to Vercel.
- A scratch script outside the project cannot `import 'postgres'`: use `createRequire` on the project's `package.json`. With `max: 1`, run every query on the transaction handle or it hangs.
- "Scoring is paused" with no `audit_log` row means an environment or database kill switch, not the budget.
- `PROJECT_STATE.md` is over the Read limit; `date -j` fails here; `${PIPESTATUS[0]}` is empty in zsh.
- Export the deck from a uniquely named PPTX copy; the template is in Sim's Downloads; render PDF pages with `pymupdf`.
- Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim records S4 (captions on, under 3 minutes, link viewable by anyone) and sends the link and runtime. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and @submission/form-answers.md. Run `git status -sb` and `pnpm vitest run`. Record the video link and runtime for S4, check the live site still answers, list the ten portal answers for me, and wait for my approval before any push or portal action."
