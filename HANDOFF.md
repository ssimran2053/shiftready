# Handoff — Sun Nov 15, 2026 (after A4 normalization)

## 1. Current Objective
Next ticket: **A3**, scenario list and Bed 12 chart view (REQ-FUNC-011, 012, 014; `app/(learner)/learn/`, `components/chart/`; depends on A2, done; verify is manual). A4 (REQ-FUNC-022, 051) is done.

Order for the rest of L3, from the Deps column in `PROJECT_STATE.md`: A3 → A5 (needs A3, A4) → B1 (needs A4) → B2 (needs B1) → B3 (needs B1) → B4 (needs B2, B3, A5) → B5 (needs B4).

## 2. Repository State
- Branch `main`. `origin/main` = `d15985c`. Local commits after it, **none pushed**: `015d844` (L2.1 handoff), `b4cc7cc` (A4), `752cde5` (A4 records), `5ce9f29` (A4 follow-up), `075c581` (review fixes), `2a228b6` (records), `8219969` (boundaries without exception; `cant`, `wont` kept), `1f5bc79` (second-review fixes), `61e2a2a` (records), then one small handoff correction. Run `git status -sb` and `git log --oneline origin/main..HEAD`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored and holding secrets: `.env.local`, `.env.hosted` (session pooler, 5432).
- Live: `https://shiftready-mauve.vercel.app`, Vercel region `sfo1`, Supabase `us-west-1`. Nothing after `d15985c` is pushed, so the live site does not contain A4. Vercel env: `DATABASE_URL` (5432), `SESSION_SECRET`, `DEMO_AS_OF=2026-11-19T18:00:00-08:00`, `MODEL_KILL_SWITCH=true`. No `ANTHROPIC_API_KEY`.
- Hosted database: `0001`, `0002` applied; seeded (26 profiles, 8 snapshots); **guest creation 0 and 0, session hours null**, kill switch on, budgets 0, no model prices, 0 guests.
- Local database: seeded; guest limits open (100, 10, 168 h); kill switch on.

## 3. State of Play
- [VERIFIED] On `1f5bc79`: `pnpm tsc --noEmit` exit 0, `pnpm vitest run` 576/576 (17 files), `pnpm build` passes.
- [VERIFIED] On `1f5bc79`: `pnpm vitest run tests/unit/normalize.test.ts` 275/275: TS-12, 20 negatives keep `not` with eleven apostrophe look-alikes, the 18-word apostrophe-free allowlist, plain `cant` and `wont` unchanged, number-phrase boundaries with no exception, mixed decimals, the table of accepted second-pass differences, Bed 12 cue phrases and the three seeded texts with 30 quotes against hand-written canonical forms.
- [VERIFIED] Subagent spec review of A4 ran twice: on `5ce9f29` (four findings fixed in `075c581`) and on `8219969` (two findings fixed in `1f5bc79`). Not repeated after `1f5bc79`. See the CHANGELOG entries of 2026-11-14 and 2026-11-15.
- [NOT RUN] Nothing calls `normalize` yet, so there is no browser check. TS-12 is tested against the cue groups in the scenario file, not a live cue matcher.
- [BLOCKED] **Nov 15 public-access gate**: needs D2, D3, D10, then Sim reopens hosted guest access. Paid model calls: D7-D9 and an Anthropic key with a spending cap. V1: Sim.

## 4. Modified & Key Files
- `lib/normalize.ts`: `normalize(text)`; the header comment states the number-phrase and punctuation rules; the allowlist comment sits above `NEGATIVE_WITHOUT_APOSTROPHE`.
- `tests/unit/normalize.test.ts`: case tables at the top; the block "mixed decimals, punctuation boundaries and second passes together" is the regression set, and `SECOND_PASS_DIFFERS` lists the accepted second-pass differences.
- `docs/CHANGELOG.md` (three A4 entries; the one dated 2026-11-15 is current), `docs/KNOWN_ISSUES.md` (C13 to C16).

## 5. Active Decisions & Constraints
- **`normalize` output is for matching only (C13).** Offsets are not offsets into the submitted text. B3 maps each quote match back to the original text and compares positions there. B5 shows quotes from the original text. B1 compares numbers as whole tokens (`3.1` must not match inside `3.15`).
- **`normalize` is NOT idempotent, by Sim's decision (C15). Normalize original text once; never normalize a result.** Typed and spoken decimals both convert when uninterrupted ("3 point 1", "three point one" → `3.1`). Every mark except a hyphen ends a number phrase or variant, with no exception ("3, point 1" → `3 point 1`; a second pass would give `3.1`). `normalize` returns `NormalizedText`; passing that back is a type error, but a `string` parameter or `.slice()` loses the guard.
- **Plain `cant` and `wont` are kept as typed (C16).** Only `can't` and `won't` expand. "he wont eat" has no `not` token. The apostrophe-free allowlist is 18 words.
- **Not converted (C14):** "3 point 15", "oh" for zero, digit-by-digit readings, "thousand", signs, thousands separators. Variants are only `k plus` → `k` and `milliequivalents` → `meq`; add none without a CHANGELOG entry.
- **A3:** `/learn` is a placeholder guarded by `requirePageSession` (`lib/page-session.ts`); A3 replaces the body and keeps the guard. No key, hint or cue phrase may reach the browser (`scenario_secrets` stays server-side). The scenario is seeded `approved` but must be labeled "not clinically reviewed" (`scenario_json.reviewStatus`). `components/learner/ScenarioListPreview.tsx` and `ChartPreview.tsx` are unused Figma previews that need real values.
- **Hosted `DATABASE_URL` stays on port 5432** (C10). Never 6543 with `postgres` 4.1.0.
- **Reopening hosted guests** (after D2, D3, D10): Sim sets `access_limits` to `guest_session_hours = 168`, `guest_creates_per_addr_per_hour = 10`, `guest_creates_per_hour = 100` in the Supabase SQL editor. Closing: the same columns set to null, 0, 0.
- **Revoking a guest:** Sim sets `guest_profiles.expires_at` to `now()` for the named `profile_id`s, then `pnpm tsx --env-file=.env.hosted scripts/guests-cleanup.ts`.
- **Hosted scripts:** `pnpm tsx --env-file=.env.hosted scripts/<name>.ts`. Without the flag, scripts hit the local database. A hosted reseed needs the same `DEMO_AS_OF` as Vercel (C07).
- Reads never compute or write; only `pnpm seed` computes warnings. `GET /api/educator/unit-warnings/:id` stays deferred (C09).
- **E6:** restore the button label "Review evidence and draft huddle" (K11); guests stay read-only unless Sim approves a sandbox (D11); huddle insert re-reads its warning under lock and stores its `evidenceHash` (C08).
- **Open: D2, D3, D4, D7-D11.** Draft copy awaiting Sim: E5 labels, notice `typed-1`, limitations page, footer, health response, R02 banner, the "not available yet" message.
- Every route uses `withApi`; every server page uses `requirePageSession`; model calls only through `runModelAction`.
- Commit format: `CLAUDE.md` §9. Never `git add -A`. New schema changes go in `0003_*.sql`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks.
- Session pool: 15 connections, up to 5 per server instance. Not load-tested.
- Supabase free tier pauses without traffic; the keep-alive covers it through Dec 15, 2026 (C12).
- Gates: live guest access Sun Nov 15 (blocked); real Claude scoring Mon Nov 16; freeze Tue Nov 17; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- `normalize`: a rule that keeps a punctuation boundary beside "point", joins typed "3 point 1", and is idempotent. The three contradict each other on "3, point 1". Sim rejected both ways of keeping idempotence: converting only word numbers (`b4cc7cc`) and an exception beside "point" (`5ce9f29`). Idempotence is the one given up.
- Expanding plain `cant` and `wont` without a context rule (`5ce9f29`): rejected by Sim.
- In the Edit and Write tools, a `\u` escape in new text is stored as the raw character. For invisible characters build them from code points (`chars(0xad)`), or fix the file with a script.
- A linear congruential generator with `%` in plain JS numbers loses precision and barely varies. Use the `seeded` helper in `tests/unit/normalize.test.ts`.
- Supabase transaction pooler (6543) with `postgres` 4.1.0. `max_pipeline: 0` was ruled out by Sim and not tested.
- `read -s DATABASE_URL` from the chat box returns empty; use the `.env.hosted` file. A password with symbols breaks the URI.
- The project's Bash hook blocks shell commands that look destructive, including heredocs that contain SQL write statements. Edit records with the file tools.
- `postgres` 4.1.0 has no `sql.array()` (use `in ${sql(list)}`); `bigint` comes back as a string.
- Concurrency tests need separate connections and overlap confirmed in `pg_locks`; a `max: 1` client serializes.
- `load.ts` must not import `lib/api.ts` (the seed loads it). Route files export only `withApi(...)` methods.
- `.env.local` and `.env.hosted*` are not to be read. To check a target, print host and port only.
- Vitest includes only `tests/**/*.test.ts`: render with `createElement` and `renderToStaticMarkup`.
- Throwaway `tsx` scripts go in `scripts/` and get deleted. `git push --force*` is blocked. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A3 in Plan Mode and wait for my approval."
