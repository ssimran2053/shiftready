# Handoff — Sat Nov 14, 2026 (after L2.1 deploy)

## 1. Current Objective
Next ticket: **A4**, normalization (REQ-FUNC-022, 051, `lib/normalize.ts`, no dependencies), the first L3 ticket. L2.1 (REQ-NONFUNC-039, extended to 040) is done as "deployment verified; hosted guest access closed".

## 2. Repository State
- Branch `main`. Code HEAD `1e0fdfa`; records `d15985c` pushed (`origin/main` = `d15985c`), then one handoff commit that is **not pushed**. Run `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/settings.local.json`, `.claude/launch.json`. Git-ignored and holding secrets: `.env.local`, `.env.hosted` (session pooler, 5432). `.env.hosted.tx` was deleted by Sim.
- Live: `https://shiftready-mauve.vercel.app`, Vercel region `sfo1`, Supabase `us-west-1`. Vercel env: `DATABASE_URL` (5432), `SESSION_SECRET`, `DEMO_AS_OF=2026-11-19T18:00:00-08:00`, `MODEL_KILL_SWITCH=true`. No `ANTHROPIC_API_KEY`.
- Hosted database: `0001`, `0002` applied; seeded (26 profiles, 8 snapshots); **guest creation 0 and 0, session hours null**, kill switch on, budgets 0, no model prices, 0 guests.
- Local database: seeded; guest limits open (100, 10, 168 h); kill switch on.
- GitHub: repository variable `LIVE_URL`; workflow `keep-alive` active.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit` exit 0, `pnpm vitest run` 301/301, `pnpm build` passes, on `1e0fdfa`.
- [VERIFIED] Browser and `curl` on the live URL (deployment of `5fc58d4`), guest access closed: health 200 `no-store`; both buttons "Guest access is not open yet."; protected pages 307; API 401.
- [VERIFIED] Browser on the live URL, access opened for the check: guest educator saw the 4-West Alert and drill-down; 3 North and bad ids 404; guest learner reached `/learn`.
- [VERIFIED] Closure, read from the hosted database and the browser: limits 0, 0, null; the two recorded test profiles expired by id, refused (307, 401), then removed by `guests-cleanup.ts` ("Removed 2"); new sign-in refused.
- [VERIFIED] Throwaway pooler scripts (deleted) on `5fc58d4`: session pooler passes concurrency, rollback and advisory-lock checks; transaction pooler fails (wrong results, stalls).
- [VERIFIED] `gh workflow run keep-alive.yml` on `1e0fdfa`: run 43680025163 success, HTTP 200 on attempt 1.
- [BLOCKED] **Nov 15 public-access gate**: needs D2, D3, D10, then Sim reopens hosted guest access. Paid model calls: D7-D9 and an Anthropic key with a spending cap. V1: Sim.

## 4. Modified & Key Files
- `lib/db.ts:13-21`: `prepare: false`, comment on the session pooler requirement.
- `.env.example`: `DATABASE_URL` note (hosted = session pooler 5432).
- `.github/workflows/keep-alive.yml`: health ping, ends after 2026-12-15.
- `docs/CHANGELOG.md` (L2.1 entry), `docs/KNOWN_ISSUES.md` (C02, C07 updated; C10-C12 added).

## 5. Active Decisions & Constraints
- **Hosted `DATABASE_URL` stays on port 5432** (C10). Never 6543 with `postgres` 4.1.0.
- **Reopening hosted guests** (after D2, D3, D10): Sim sets `access_limits` to `guest_session_hours = 168`, `guest_creates_per_addr_per_hour = 10`, `guest_creates_per_hour = 100` in the Supabase SQL editor. Closing: the same columns set to null, 0, 0.
- **Revoking a guest:** Sim sets `guest_profiles.expires_at` to `now()` for the named `profile_id`s, then `pnpm tsx --env-file=.env.hosted scripts/guests-cleanup.ts`. Identify a test session by the `acceptedAt` its notice call returns, matched to `profiles.notice_accepted_at`; the cookie is not readable from page script.
- **Hosted scripts:** `pnpm tsx --env-file=.env.hosted scripts/<name>.ts`. Without the flag, scripts fall back to `.env.local` and hit the local database.
- **Hosted reseed:** `DEMO_AS_OF` on Vercel must equal the seed's value (C07).
- Reads never compute or write; only `pnpm seed` computes warnings. `GET /api/educator/unit-warnings/:id` stays deferred (C09).
- **E6:** restore the button label "Review evidence and draft huddle" (K11); guests stay read-only unless Sim approves a sandbox (D11); huddle insert re-reads its warning under lock and stores its `evidenceHash` (C08).
- **Open: D2, D3, D4, D7-D11.** Draft copy awaiting Sim: E5 labels, notice `typed-1`, limitations page, footer, health response, R02 banner, the "not available yet" message.
- Every route uses `withApi`; every server page uses `requirePageSession`; model calls only through `runModelAction`.
- Commit format: `CLAUDE.md` §9. Never `git add -A`. New schema changes go in `0003_*.sql`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks. Not run: a literal incognito window (the built-in browser pane was used); Vercel server logs; the workflow's failure path and a scheduled run; a load test of the 15-connection session pool.
- Session pool: 15 connections, up to 5 per server instance.
- Supabase free tier pauses without traffic; the keep-alive covers it through Dec 15, 2026 (C12).
- Freeze Tue Nov 17. Submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- Supabase transaction pooler (6543) with `postgres` 4.1.0. `max_pipeline: 0` was ruled out by Sim and not tested.
- `read -s DATABASE_URL` from the chat box returns empty; use the `.env.hosted` file. A password with symbols breaks the URI; use letters and digits.
- The project's Bash hook blocks shell commands that look destructive, including heredocs that contain SQL write statements. Edit records with the file tools.
- `postgres` 4.1.0 has no `sql.array()` (use `in ${sql(list)}`); `bigint` comes back as a string.
- Concurrency tests need separate connections and overlap confirmed in `pg_locks`; a `max: 1` client serializes.
- `load.ts` must not import `lib/api.ts` (the seed loads it). Route files export only `withApi(...)` methods.
- `.env.local` and `.env.hosted*` are not to be read. To check a target, print host and port only.
- Vitest includes only `tests/**/*.test.ts`: render with `createElement` and `renderToStaticMarkup`.
- Throwaway `tsx` scripts go in `scripts/` and get deleted. `git push --force*` is blocked. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket A4 in Plan Mode and wait for my approval."
