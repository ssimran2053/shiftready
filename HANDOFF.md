# Handoff — Wed Nov 18, 2026 (B4: first live score done; Sim decides the remaining calibration)

## 1. Current Objective
**Ticket B4** (REQ-FUNC-025 to 027, 129, 131 output check; REQ-NONFUNC-005). **B4 remains open and unticked.** Part A is built; pipeline `b4.3` is committed; **one paid probe succeeded on Nov 18** ("Nov 16 gate missed; first successful live score on Nov 18, 2026"). The next decision is Sim's: whether to authorize the remaining calibration cases. Plan: `/Users/simranpalsingh/.claude/plans/jazzy-tickling-petal.md`. Measurements: commit **`f048180`** (CHANGELOG 2026-11-18 "probe only", and the Evidence Log row).

## 2. Repository State
- Branch `main`, 17 commits ahead of `origin/main` (`a751aad`) before this handoff commit. **Not pushed.** Code: `6e5beaf` (`b4.3`). Records: `2f1db75`, `f048180`. Confirm with `git status -sb`.
- No uncommitted changes. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- **Local database** (`shiftready_test` on `localhost`), read back after the probe: **kill switch on, daily and total budget $0.** The `claude-sonnet-5-5` price row remains (unusable in that state). Dev server stopped.
- **`.env.local` reset: PENDING, not confirmed by Sim.** Sim sets `MODEL_KILL_SWITCH=true` and removes `SCORING_CALIBRATION_ATTEMPTS`. Until then `pnpm build` fails by design, and the database switch is the only thing blocking model calls.
- **Hosted database:** unchanged. Migration 0003 not applied; old patient id and title (C21, C20); guests closed; no key on Vercel.

## 3. State of Play
- [VERIFIED on `6e5beaf`] `pnpm tsc --noEmit` exit 0; `pnpm vitest run tests/unit/score-route.test.ts` 62 passed; `pnpm vitest run` 1,160 passed, 28 files; `pnpm build` passed. Subagent review of the `b4.3` diff: no defect; 3 weak tests tightened.
- [VERIFIED, one paid probe, local, on `6e5beaf`] Attempt `50b461c7-5127-4ab4-a29c-84a89e3916a2` `succeeded`; feedback `122db552-d2b6-4999-b9e0-e3258bbf767c`, 11 item rows; one token count, one generation call; 9.46 s end to end (one observation); $0.22 reserved, settled at $0.020736, nothing outstanding. Full figures in `f048180`.
- [VERIFIED] Shutdown read back: database kill switch on, both budgets $0, dev server stopped.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] The rest of Part B: seeded transcripts 2 and 3, a 4,000-character case, both C28 texts, an injected-instruction text with a typed `</transcript>`, then the exact-text repeat on the probe's attempt id. Planned reservations $0.44 each, $2.64 for six. Not authorized.
- [BLOCKED on Sim] Push; hosted 0003 (before any push); D2, D3, D10; hosted C21 then C20; reopening guests; the token count before quota.

## 4. Modified & Key Files
- `lib/scoring.ts`: `HandoffScore` and the lenient first check, `shortenDisplayText`, `cutComment`, `scoringAttempts`, `handleResponse`, `scoreAttempt`.
- `tests/unit/score-route.test.ts`, `tests/db/scoring.test.ts`: `b4.3` tests; the unit file holds the SHA-256 pipeline pins.
- `.env.example`: `SCORING_CALIBRATION_ATTEMPTS`, commented out.
- `docs/CHANGELOG.md`: entries of 2026-11-18 (`b4.3`; probe).

## 5. Active Decisions & Constraints
- **`b4.3` (Sim):** display comments over 200 UTF-16 units are cut in code and at most three mini-CEX entries kept; the original `HandoffScore` is the final check; the audit row keeps the raw response; changes are recorded in `scoring_json`.
- **`SCORING_CALIBRATION_ATTEMPTS=1` (Sim):** local calibration only; refused in production and Vercel; an empty value is not unset.
- Reservation = attempts × (input bound × input price + output bound × output price). The margin does not enter it.
- Any edit to a pinned pipeline file needs new pins and a new `SCORING_PIPELINE_VERSION` together.
- Paid calls: only with Sim's approval for the specific run; close the database switch and zero budgets on every exit, then read back.
- Carried over: C15, C16, C22, C24, C27 to C30; no refusal fallback; commit format `CLAUDE.md` §9; never `git add -A`; ask before every push.

## 6. Risks & Failing Checks
- No failing checks known.
- **Open for B5:** one blocked item stores context `passed` together with `context_not_checked` in its tier reasons. Not investigated; no count affected. Do not show hold reasons for such an item until understood.
- One probe only: the real retry path, C28 with a live model and the injection case are unobserved. 9.46 s is one observation.
- The hand-off sits inside `<transcript>` unescaped (recorded limit).
- Prompt loading on Vercel is open; a log without "prompt file unreadable" proves nothing while bounds are unset.
- Deadline Fri Nov 20, 10:29 AM PT; submit Thu Nov 19. B5, S1 to S5 are not started. If B4 is not closed in time, scoring is labeled Partial, worded from what actually ran.

## 7. Dead Ends (Do Not Retry)
- A `.ts` scratch script with top-level `await` under `tsx`: use `.mts`.
- Checking Vercel prompt packaging with bounds unset: the run returns before the prompt is read.
- A flat $5 budget for a single probe: existing usage rows count against it; use used-so-far plus the reservation.
- Carried over: importing the SDK outside `lib/ai/`; reading `.env.local`; changing env mid-run; B3 twice per response; SDK retries; counting tokens before the kill switches; idempotent `normalize`; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim confirms the `.env.local` reset, then decides: authorize the remaining calibration cases, or plan B5 with B4 left open. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and the two CHANGELOG entries of 2026-11-18. Verify `git status -sb` and run `pnpm vitest run`. Then [run the remaining Part B cases as authorized / plan B5 in Plan Mode]."
