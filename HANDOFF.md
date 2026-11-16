# Handoff — Sun Nov 15, 2026 (A4 closed, A3 next)

## 1. Current Objective
**A3**, scenario list and Bed 12 chart view (REQ-FUNC-011, 012, 014; the pages also show REQ-FUNC-010, 013, 007, 009). A4 (REQ-FUNC-022, 051) is accepted and closed by Sim. An A3 plan was drafted on Nov 15 and is **not approved**; its outline is in §5.

L3 order from the Deps column: A3 → A5 → B1 → B2 → B3 → B4 → B5.

## 2. Repository State
- Branch `main`, HEAD is the handoff commit after `76d8367`. `origin/main` = `d15985c`; **12 local commits, none pushed**. Check with `git log --oneline origin/main..HEAD`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app` runs `d15985c` (no A4). Hosted guest creation 0 and 0, session hours null, kill switch on, no Anthropic key.
- Local database: seeded; guest limits open (100, 10, 168 h); kill switch on.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit`: exit 0, on `76d8367`.
- [VERIFIED] `pnpm vitest run`: 577 passed, 17 files, on `76d8367`.
- [VERIFIED] `pnpm vitest run tests/unit/normalize.test.ts`: 276 passed, on `76d8367`.
- [VERIFIED] `pnpm build`: passed, on `76d8367`.
- [VERIFIED] Subagent spec review of A4, twice (on `5ce9f29` and `8219969`); all confirmed findings fixed by `1f5bc79`.
- [IN PROGRESS] A3: specs and code read, plan drafted, no code written.
- [BLOCKED] Nov 15 public-access gate (today): needs D2, D3, D10, then Sim reopens hosted guests. Model calls: D7-D9 and an Anthropic key with a cap.

## 4. Modified & Key Files
- `lib/normalize.ts:1-49`: rules, the normalize-once warning, the `NormalizedText` type; `:219-263` `normalize`.
- `tests/unit/normalize.test.ts`: `SECOND_PASS_DIFFERS` table; block "mixed decimals, punctuation boundaries and second passes together"; the `NormalizedText` compile-time test.
- For A3: `app/(learner)/learn/page.tsx` (placeholder to replace), `lib/page-session.ts` (guard to keep), `components/learner/ScenarioListPreview.tsx` and `ChartPreview.tsx` (unused Figma previews), `app/(educator)/educator/page.tsx` and `lib/warning/load.ts:461-640` (the E5 pattern to copy), `db/migrations/0001_lean_schema.sql:37-75`.

## 5. Active Decisions & Constraints
- **C15: `normalize` is not idempotent (Sim). Normalize original text once; never normalize a result.** Any mark but a hyphen ends a number phrase or the `k plus` variant. The `NormalizedText` type blocks a direct second call but is lost through `.slice()`, a `string` variable or a template literal.
- **C16: plain `cant` and `wont` are kept as typed (Sim);** "he wont eat" has no `not`. Only `can't`, `won't` expand.
- **C13:** normalized text is for matching only. B3 maps matches back to the original text; B1 compares numbers as whole tokens. **C14:** forms not converted.
- **A3 draft plan (needs Sim's approval):** new read-only `lib/scenarios.ts` taking the session (approved scenarios of the learner's own unit; malformed, unknown, other-unit and unapproved ids all `not_found`; explicit columns, never `scenario_secrets`, keys, or the FHIR bundle); `/learn` list and `/learn/scenarios/[id]` server pages behind `requirePageSession('learner')`; `components/chart/` with numbered lines #1-#20 and the F014 badge; a placeholder where A5's hand-off panel goes; `GET /api/scenarios` deferred like C09. `lib/scenarios.ts` and tests are outside the ticket's file boundary.
- Scenario and key are seeded `approved` = released for the demo; show "Not clinically reviewed" and the synthetic banner on patient screens.
- Hosted `DATABASE_URL` stays on port 5432 (C10). Hosted scripts: `pnpm tsx --env-file=.env.hosted scripts/<name>.ts`. `DEMO_AS_OF` on Vercel must equal the seed's (C07).
- Every route uses `withApi`; every server page `requirePageSession`; model calls only through `runModelAction`. Reads never compute or write.
- Open: D2, D3, D4, D7-D11. Draft copy awaiting Sim is listed in CHANGELOG (E5, L1.3, notice).
- Commit format `CLAUDE.md` §9. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks. The A4 review was not repeated after `1f5bc79`.
- The Nov 15 gate is today and still blocked. Scoring gate Mon Nov 16; freeze Tue Nov 17; submit Thu Nov 19.
- A4 took a full day; A3, A5, B1-B5 remain for L3.

## 7. Dead Ends (Do Not Retry)
- Making `normalize` idempotent: converting only word numbers (`b4cc7cc`) and an exception beside "point" (`5ce9f29`) were both rejected by Sim.
- Expanding plain `cant`, `wont` without a context rule: rejected by Sim.
- In Edit and Write, a `\u` escape is stored as the raw character. Build invisible characters from code points or fix with a script.
- A `%`-based linear congruential generator in JS numbers barely varies. Use `seeded` in `tests/unit/normalize.test.ts`.
- Never write a commit id into a record before the commit exists.
- Supabase transaction pooler (6543) with `postgres` 4.1.0.
- The Bash hook blocks heredocs with SQL writes; `postgres` 4.1.0 has no `sql.array()`; `load.ts` must not import `lib/api.ts`; do not read `.env.local` or `.env.hosted*`; use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A3 in Plan Mode and wait for my approval."
