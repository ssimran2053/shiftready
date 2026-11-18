# Handoff — Wed Nov 18, 2026 (B5 accepted by Sim as a local build; B4 and B5 unticked; submission work is next)

## 1. Current Objective
**Tickets B4 and B5 are both open and unticked.** B4: pipeline `b4.3` (`6e5beaf`), one paid probe succeeded on Nov 18 ("Nov 16 gate missed; first successful live score on Nov 18, 2026"); the rest of Part B is not authorized. B5: the results page is built locally (`9d311f9`) and checked on that one live result and on fixture rows. **Sim accepted the local implementation at `9d311f9` and the records at `917c524` on Nov 18, with B4 and B5 kept unticked and both features Partial.** Next is submission work (S1 to S5), with scoring and results labeled **Partial**. B5 plan: `/Users/simranpalsingh/.claude/plans/quirky-beaming-russell.md`. Measurements: CHANGELOG 2026-11-18 "B5 results page" and the Evidence Log row.

## 2. Repository State
- Branch `main`. **Pushed on Nov 18: `a751aad..93bf463` (21 commits); `origin/main` = `93bf463`.** The records commit after it is not pushed. The Vercel deploy the push triggers was not checked. Code: `6e5beaf` (`b4.3`), `9d311f9` (B5). Records: `917c524`. Confirm with `git status -sb`.
- No uncommitted changes after the records commit. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- **Local database** (`shiftready_test` on `localhost`), read back after the B5 browser check: **kill switch on, daily and total budget $0.** No audit row was added by B5. Dev server stopped.
- **`.env.local`:** Sim reports `MODEL_KILL_SWITCH=true` set and `SCORING_CALIBRATION_ATTEMPTS` removed (Nov 18). Not read by Claude; consistent with `pnpm build` passing.
- **Hosted database:** migration 0003 applied by Sim on Nov 18 (`Applied: 0003_scoring_runs.sql`, Sim's terminal output; not read by Claude). Still: old patient id and title (C21, C20); guests closed; no key on Vercel.

## 3. State of Play
- [VERIFIED on the tree committed as `9d311f9`] `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,207 passed, 30 files; `pnpm build` passed with `/learn/attempts/[id]/results`. Subagent review: no leak or access gap; 3 defects fixed with tests; not repeated after the fixes.
- [VERIFIED, local live result] `/learn/attempts/50b461c7-5127-4ab4-a29c-84a89e3916a2/results`, opened with the original guest session (profile valid until Nov 25): "8 of 11 key items covered | 1 critical item missed", 8 / 0 / 1 / 2 / 0, one card, the blocked sentence on two items, eight quotes, three comments, highlighting both ways, link on `/learn`, refusals 404.
- [VERIFIED, fixture rows only] Held item as a count with nothing else returned; quote omission cases; analysis-omitted and acuity cards; access refusals; no write on read.
- [NOT SEEN IN A BROWSER] The panel's "See item feedback" link after a fresh scoring run; the fake-scoring label on the results page.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] The rest of B4 Part B (six texts and the exact-text repeat; $0.44 reserved each, $2.64 for six). Not authorized.
- [DONE Nov 18] Hosted 0003 (Sim) and the push of `a751aad..93bf463`. [NOT CHECKED] The Vercel deploy.
- [DONE Nov 18, pushed as `93bf463..6616bb3`; Vercel reports the deploy complete; no hosted page opened] D2, D3, D10 decided; `typed-2` notice (`c755f10`); C23 attempt limit (`78b01c9`) and body cap (`5c4e041`).
- [DONE Nov 18] Hosted check of the `6616bb3` deploy: Vercel mapping confirmed; signed out, `/learn` and `/educator` redirect to `/login` and both guest buttons show "Guest access is not open yet." Sim's Chrome holds existing hosted learner and educator sessions that reach the `typed-2` notice (not accepted, left untouched). [NOT VERIFIED] Hosted database settings, kill switch, budgets.
- [BLOCKED on Sim] Hosted C21 then C20; reopening guests; the token count before quota. (C33, the flaky full test run, is resolved locally by running database test files one at a time.)
- [DONE Nov 18] S1 (`submission/feature-status.md`, `2d08378`, wording approved by Sim). [SCRIPT APPROVED, NOT TICKED] S4 (`submission/video-script.md`): waits for the captioned recording and a confirmed runtime under three minutes.
- [NOT STARTED] S2, S3, S5; E6; B6.

## 4. Modified & Key Files
- `lib/results.ts`: `readResults`, `buildResultsView`, `verifiedQuote`, `listOwnAttempts`.
- `app/(learner)/learn/attempts/[id]/results/page.tsx`; `components/results/` (`labels.ts`, `CountsHeader`, `CexComments`, `ResultsBoard`); `components/learner/RecentAttempts.tsx`.
- `components/handoff/HandoffPanel.tsx` (one link), `app/(learner)/learn/page.tsx`, `app/globals.css`.
- `tests/unit/results.test.ts`, `tests/db/results.test.ts`.
- `docs/CHANGELOG.md` (2026-11-18 B5), `docs/KNOWN_ISSUES.md` (C18 done, C31, C32).

## 5. Active Decisions & Constraints
- **Held items are a count only (Sim, Nov 18):** "Under educator review" with the number; nothing else of a held item reaches the page data.
- **Quotes (Sim, Nov 18):** only the learner's words from stored offsets, verified by B1's `checkQuote` against exactly that slice; otherwise omitted, outcome kept. The model's quote is never shown.
- **Blocked items (Sim, Nov 18):** no comment, no quote; the sentence names the missed cue and says it adds no credit and no separate gap.
- **C31:** nothing shown to a learner comes from `tierReasons`, `context`, tier, confidence or the model's verdict.
- **Status wording while B4 is open:** scoring and results are Partial, with the Nov 18 live result and the outstanding cases named (PROJECT_STATE, latest summary bullet).
- Any edit to a pinned pipeline file needs new pins and a new `SCORING_PIPELINE_VERSION` together. B5 changed none.
- Paid calls: only with Sim's approval for the specific run; close the database switch and zero budgets on every exit, then read back.
- Carried over: C15, C16, C22, C24, C27 to C30; no refusal fallback; commit format `CLAUDE.md` §9 (blank line after the subject); never `git add -A`; ask before every push.

## 6. Risks & Failing Checks
- No failing checks known.
- No live model has produced a held item, an analysis omission, a partly covered item or an acuity flag; their display rests on fixture rows. B4's remaining runs may not produce them either.
- On the hosted site no attempt can reach `succeeded` while scoring is closed, so no judge can open a results page. REQ-FUNC-011 stays partial there.
- The video's results segment depends on the original guest cookie in the app's browser pane and on the local profile (valid until Nov 25). If the cookie is lost, the Nov 18 result cannot be opened; the fallback is Sim's decision.
- Labels come from the current key, not the run's snapshot (C32). Highlighting has no automated test. Results wording is draft.
- Carried over: the hand-off sits inside `<transcript>` unescaped; prompt loading on Vercel is open; 9.46 s is one observation.
- Deadline Fri Nov 20, 10:29 AM PT; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- String equality between a stored quote and the transcript slice as the "mismatch" test: a fuzzy match differs by design. Use `checkQuote` on the slice with a whole-slice match.
- `psql` through a shell variable in zsh (no word splitting): use a function.
- A `.ts` scratch script with top-level `await` under `tsx`: use `.mts`.
- Checking Vercel prompt packaging with bounds unset: the run returns before the prompt is read.
- A flat $5 budget for a single probe: existing usage rows count against it.
- Carried over: importing the SDK outside `lib/ai/`; reading `.env.local`; changing env mid-run; B3 twice per response; SDK retries; counting tokens before the kill switches; idempotent `normalize`; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim records the video from `submission/video-script.md` (learner footage in the original guest pane, educator footage in a separate browser) and confirms the runtime. Then S2 and S3, reusing the wording and number labels of `submission/feature-status.md`. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and `submission/feature-status.md`. Verify `git status -sb` and run `pnpm vitest run`. Then plan S2 and S3 in Plan Mode, keeping scoring and results Partial."
