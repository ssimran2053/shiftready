# Handoff — Tue Nov 17, 2026 (B4 plan approved; Part A next)

## 1. Current Objective
**B4 Part A**: the score route, `prompts/handoff-score.v2.md`, storage, one retry and an audit row, built and verified with **fake providers only** (REQ-FUNC-025 to 027, 129, 131 output check, REQ-NONFUNC-005). **The approved plan is the contract:**

**`/Users/simranpalsingh/.claude/plans/hidden-dazzling-lobster.md`**

It sits outside the repo. Read it whole before starting. It went through four reviews by Sim on Nov 17; where it and older notes disagree, the plan wins. Verify with `pnpm vitest run tests/unit/score-route.test.ts` and `pnpm vitest run tests/db/scoring.test.ts`. **Part B (paid calibration) is separately authorized and not approved.** No paid call, no push, no hosted change.

## 2. Repository State
- Branch `main`, local `main` level with `origin/main` at `a751aad` before this handoff's records commit. Confirm with `git status -sb`.
- No B4 code exists. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app`: hosted guests closed, kill switch on, no Anthropic key. Hosted database still holds `synthea-bed12` and the old title (C21, C20).
- Local database: seeded, `synthetic-bed12`, guest limits open, model kill switch on, budgets 0, no `model_prices` row.

## 3. State of Play
- [VERIFIED] On `bc3bad0` (code unchanged since): `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,056 passed, 26 files; `pnpm build` passed. Not re-run in this planning session.
- [DONE] B4 plan approved (Nov 17), Part A only.
- [PENDING] Everything in Part A. **The planned tests will confirm**:
  - a paused submission makes zero token-count and zero generation calls;
  - `RunSupersededError` makes no second generation attempt;
  - a preflight audit failure leaves no reservation row;
  - the C28 regression holds on stored rows.

  None of these has run yet.
- [BLOCKED] The real scoring call needs Part B: a key with a console cap, plus Sim's go-ahead. **The Nov 16 gate is missed;** a later real call delivers the capability but doesn't undo that.
- [BLOCKED] Public access: D2, D3, D10, the hosted C21 then C20 steps, then Sim reopens guests.

## 4. Modified & Key Files (for Part A)
- New: `lib/scoring.ts`, `prompts/handoff-score.v2.md`, `app/api/attempts/[id]/rescore/route.ts`, `db/migrations/0003_scoring_runs.sql`, `tests/unit/score-route.test.ts`, `tests/db/scoring.test.ts`.
- Extended (approved boundary):
  - `lib/attempts.ts` (`submitAttemptHandler`; the C27 branch stays as is);
  - `lib/audit.ts` (`logPreflight`, and a `final` flag on `ProviderError` that ends the retry loop; nothing else);
  - `app/api/attempts/[id]/submit/route.ts` (`maxDuration`);
  - `components/handoff/*` (reply states, a pure retry-route function);
  - `tests/db/schema.test.ts`;
  - `.env.example`.
- Read but don't edit: `lib/scoring/causal.ts` (`resolveHandoffItems`), `lib/confidence.ts`, `lib/scoring/quotes.ts`, `lib/normalize.ts`, `lib/rate-limit.ts`, `lib/api.ts`, `db/migrations/0001_lean_schema.sql`, `0002_guest_access.sql`.
- SDK: `@anthropic-ai/sdk` 1.7.0. Use `output_config: { effort: 'medium', format: zodOutputFormat(...) }` from `@anthropic-ai/sdk/helpers/zod`, `new Anthropic({ maxRetries: 0, timeout })`, and `messages.countTokens`. Confirm each binding against the installed SDK; if `countTokens` refuses `output_config`, stop and ask Sim.

## 5. Active Decisions & Constraints (summary; the plan has the detail)
- **Order:** authorize → claim (new run id) → **both kill switches, checked before any provider request** → bounds set → `countTokens` preflight (audited, no reservation) → reserve → at most two generation calls → B3 **once per response** → store in one transaction, guarded by run id.
- **One authorization check** (`authorizeScoring`) for submit, rescore, stale reclaim and stored-result reads. The C27 exact-text exception never claims or reads feedback.
- **Retry route comes from the stored `scoringStatus`:** `failed` → `/rescore`; `not_started` → same-text submit; `running` → "Check again"; `too_long_to_score` → no unchanged-text retry.
- **Restore on refusal:** back to `from` (`not_started` or `failed`); a stale `running` becomes `failed`; input above the bound becomes `failed`.
- **Lease:** 120 s; provider timeout 30 s; `maxDuration` 90 s. Provisional demo settings. Expiry only permits a reclaim; run-id checks stay on every write.
- **Audit identifiers:**
  - generation rows: `request_id` = `actionId`;
  - preflight row: its own `request_id`;
  - all three rows share `input_ref` `attempt:<id>:run:<runId>`.
- **Schema `0003` (approved):** run id and lease columns; `feedback.scoring_run_id` unique and `unique (attempt_id)`, refused with no deletion if duplicates exist; `feedback.scoring_json` (run record plus server-only key and prompt snapshot); `feedback_items.evidence_char_end` (validated); `feedback_items.hold_json`.
- **Identity:** `SCORING_PIPELINE_VERSION = 'b4.1'` with a source-hash pin test; `buildId` from `VERCEL_GIT_COMMIT_SHA` or `'local'`.
- **Reply:** `SubmitRes` plus `underReviewCount`. The four verdict categories plus `underReview` equal `total`. Every notice is chosen by code. "Saved" only for accepted submissions.
- **No refusal fallback.** Never send `temperature`, `top_p`, `top_k`, `tool_choice`, `tools`, `fallbacks` or a prefill.
- **`SCORING_FAKE_PROVIDER=ok|fail` (approved by Sim, Nov 17), local Part A browser checks only:**
  - refused in production and any Vercel environment;
  - replaces both token counting and generation, needs no key, never builds the SDK client, never falls back to the real provider;
  - labeled `fake: true` in the audit, the run metadata and `scoring_json`, and "Fake scoring (local test, no model call)" in the browser;
  - goes in `.env.example`.
- **Browser checks with fake mode change local settings only for the check:** kill switch off, a price row, a small budget, and the variable in `.env.local`. Write the restore statement before opening. Restore even if checks fail, then read back. End state: kill switch on, budgets 0, no price row, `MODEL_KILL_SWITCH=true`, no fake variable.
- Carried over: C15, C16, C22, C24, C27 to C30. Commit format `CLAUDE.md` §9 with a blank line after the subject. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks known (last run on `bc3bad0`).
- Schedule: feature freeze is **today, Tue Nov 17**. B4 Part A is large. Fallback: "ship dashboard + back-test only; scoring shown as Partial".
- `countTokens` support for `output_config` is unverified.
- Vercel `maxDuration` 90 s depends on the plan's limits; not checked.
- With B6 possibly cut, held items have no review queue (C30).

## 7. Dead Ends (Do Not Retry)
- Running B3 inside provider validation **and** again after acceptance: run it once per response, keep the object.
- Treating lease expiry as proof that the old request has stopped.
- Letting the SDK retry (its default is 2): use `maxRetries: 0`.
- Counting tokens before the kill-switch check.
- Choosing the retry route from the notice instead of `scoringStatus`.
- Carried over: an edge rule in B1; making `normalize` idempotent; rounding confidence before a tier; `\u` escapes in Edit or Write; the Supabase transaction pooler; reading `.env.local` or `.env.hosted*`; importing route files in a database test. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @HANDOFF.md, the CHANGELOG entries for B1 to B3, and the approved plan at `/Users/simranpalsingh/.claude/plans/hidden-dazzling-lobster.md`. Verify git status and run `pnpm vitest run`. Then implement B4 Part A from the plan, with fake providers only: one unit at a time, tests first, commits in §9 format. No paid call, push or hosted change."
