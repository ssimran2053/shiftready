# Handoff — Tue Nov 17, 2026 (B4 Part A built with fake providers; Sim's decisions next)

## 1. Current Objective
**B4 Part A is built and verified with fake providers only** (REQ-FUNC-025 to 027, 129, 131 output check, REQ-NONFUNC-005). Contract: the approved plan at **`/Users/simranpalsingh/.claude/plans/hidden-dazzling-lobster.md`**. The full record is **CHANGELOG 2026-11-17 "B4 Part A"**. B4 is **not ticked**: no real model call has been made, and **Part B (paid calibration) is not authorized**.

## 2. Repository State
- Branch `main`, commits `4ab6ea5`..`3c0f465` plus the records commit after them, **not pushed** (`origin/main` is at `a751aad`; `454d642` was already local). Confirm with `git status -sb`.
- Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json` (back to its single `shiftready-dev` entry). Git-ignored, secret: `.env.local`, `.env.hosted` (never read; reading `.env.local` is denied).
- **Local database:** migration 0003 applied; kill switch on, budgets 0, no `model_prices` row (restored and read back after the browser check). Test attempts from the check remain.
- **Hosted database:** unchanged. **0003 is not applied there.** Pushing deploys B4 routes that need the 0003 columns, so a hosted submit would fail until 0003 is applied (a hosted change, Sim's call). Hosted guests closed, kill switch on, no Anthropic key. Still holds `synthea-bed12` and the old title (C21, C20).

## 3. State of Play
- [VERIFIED on `3c0f465`] `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,137 passed, 28 files; `pnpm build` passed (adds `/api/attempts/[id]/rescore`).
- [DONE] Subagent spec review: no blocking defect; 4 findings fixed with tests in `3c0f465`; 4 recorded for Sim (preflight before rate/budget; prompt loading under `next start`/Vercel; zod limits possibly stripped; C27 + `running` loop).
- [VERIFIED] Paused submission: zero token-count and generation calls, no reservation or audit row. `RunSupersededError`: no second generation call. Preflight audit failure: no reservation row. Generation audit failure: reservation kept unsettled. C28 regression holds on stored rows.
- [VERIFIED, browser, local, fake provider, on `01d3ef0`, before the review fixes] counts with the fake label; paused; running → Check again → reclaim; failed → `/rescore` → counts; no scroll at 375 px.
- [PENDING Sim] Five boundary crossings and the listed choices (CHANGELOG entry). Panel wording (draft).
- [BLOCKED] Real call: Part B needs a key with a console cap plus Sim's go-ahead. **The Nov 16 gate stays missed.**
- [BLOCKED] Public access: D2, D3, D10, hosted C21 then C20, hosted 0003, then Sim reopens guests.

## 4. Key Files
- New: `lib/scoring.ts`, `lib/ai/anthropic.ts` (the only SDK import), `prompts/handoff-score.v2.md`, `app/api/attempts/[id]/rescore/route.ts`, `db/migrations/0003_scoring_runs.sql`, `tests/unit/score-route.test.ts`, `tests/db/scoring.test.ts`.
- Changed: `lib/audit.ts` (`ProviderError.final`, `logPreflight`), `lib/attempts.ts`, submit route (`maxDuration` 90, config check), `components/handoff/*`, `.env.example`, and five test files (see CHANGELOG).
- **Pipeline pins:** `tests/unit/score-route.test.ts` pins SHA-256 of `lib/normalize.ts`, `lib/scoring/quotes.ts`, `lib/confidence.ts`, `lib/scoring/causal.ts`, `lib/scoring.ts`, the prompt and `lib/ai/anthropic.ts`. Any edit to one fails that test until the pins and `SCORING_PIPELINE_VERSION` (`b4.2`; local fake results from the browser check carry `b4.1`) are updated together.

## 5. Active Decisions & Constraints
- Order, run-id guards, restoration, reply table and retry routes: as in the plan, implemented as written.
- **Fake provider:** `SCORING_FAKE_PROVIDER=ok|fail`, local only, refused in production and any Vercel environment. For browser checks pass it in the **dev process environment** (a temporary `.claude/launch.json` entry using `/usr/bin/env`), never in `.env.local`. Only one `next dev` can run per directory.
- New env vars (empty in `.env.example`): `SCORING_MAX_INPUT_TOKENS`, `SCORING_MAX_OUTPUT_TOKENS`, `SCORING_INPUT_MARGIN` (0 to 1, at most six decimals). All three plus `SCORING_MODEL=claude-sonnet-5-5` are required, or scoring replies `unavailable`.
- No refusal fallback (Sim), even though the SDK reference recommends one for Sonnet 5.5.
- Carried over: C15, C16, C22, C24, C27 to C30. Commit format `CLAUDE.md` §9. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks known.
- Push risk: hosted 0003 (above).
- Prompt file loading under `next start` and Vercel is unverified (dev server only). Check before any hosted use.
- `countTokens` and a preflight audit row happen on every retry even when the learner is rate-limited or out of budget (approved order; Sim to decide).
- The SDK path is exercised only through mocks; the first real response shape is unseen.
- Lease 120 s, timeout 30 s, `maxDuration` 90 s are demo defaults, not seen on Vercel.
- With B6 possibly cut, held items have no review queue (C30). K04/D4 (audit rows keep quote fragments) must be settled before hosted guests reopen.

## 7. Dead Ends (Do Not Retry)
- Importing the SDK outside `lib/ai/` (L1.2 guard).
- Changing process env mid-run to switch fake modes: restart the dev server instead; a restart reloads the tab, so panel state is lost.
- Reading `.env.local`, even key names (denied).
- Carried over: B3 twice per response; lease expiry as proof the old request stopped; SDK retries; counting tokens before the kill switches; retry route from the notice; an edge rule in B1; idempotent `normalize`; rounding confidence before a tier; the Supabase transaction pooler. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
Sim reads CHANGELOG 2026-11-17 "B4 Part A" and decides: the boundary crossings, the choices, and whether to authorize Part B. Then in a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md and the CHANGELOG entry for B4 Part A. Verify git status and run `pnpm vitest run`. Then [apply Sim's decisions / run Part B as authorized / plan B5]."
