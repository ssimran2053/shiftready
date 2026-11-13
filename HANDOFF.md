# Handoff — Fri Nov 13, 2026 (after L1.2, L1.3 and the Figma restyle)

## 1. Current Objective
Next ticket: **E4**, loader with `DEMO_AS_OF` and the warning API (REQ-FUNC-125). File boundary: `lib/warning/load.ts`, `app/api/educator/unit-warnings/`. Deps E3, A2, L1.2 are done. L1.2 (REQ-FUNC-001, 008, 113, 115, REQ-NONFUNC-026) and L1.3 (REQ-FUNC-007, 009, 116, REQ-NONFUNC-041) are done.

## 2. Repository State
- Branch `main`. Code HEAD `edf2c8e`, then records commits `82bc6f1` and the one holding this file. **Ahead of `origin/main`, not pushed** (Sim: do not push yet). Run `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/settings.local.json`, and `.claude/launch.json` (dev server `shiftready-dev`, port 3000; Sim to decide whether to commit).
- Local database: `0002` applied; 26 profiles; `access_limits` = kill switch on, budgets 0, 100 guests per hour, 10 per address, 168 session hours; no model prices.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit` → exit 0 on the `edf2c8e` tree.
- [VERIFIED] `pnpm vitest run` → 239/239, 14 files (78 database tests on local Postgres) on the `edf2c8e` tree.
- [VERIFIED] `pnpm build` → passes on the `edf2c8e` tree; routes `/`, `/login`, `/notice`, `/learn`, `/educator`, `/limitations`, `/api/health`, `/api/notice/accept`.
- [VERIFIED] Browser, local dev server, on `08909da` and again after the restyle: guest creation (7-day expiry), session reuse, learner and educator sessions side by side, notice per profile, bad requests refused (400, 403, 401), expired session refused, sign-in limit message, no horizontal scroll at 375 px.
- [BLOCKED] Private attempt access and the hourly practice-limit message in a browser: no attempt routes until A5, B4. Covered by tests only.
- [BLOCKED] Opening guest login on the hosted database: cleanup (D2, D3) and the retention notice (D10) must be final first.
- [BLOCKED] Paid model calls: D7, D8, D9, and B4's bound verification.
- [BLOCKED] Deploy accounts (Anthropic, Supabase, Vercel) and the rule-variant decision (V1), on Sim.

## 4. Modified & Key Files
- `db/migrations/0002_guest_access.sql`: guest tables, `access_limits`, budget and cleanup functions.
- `lib/auth.ts`: sessions, `continueAsGuest`, `acceptNotice`, `attemptOwner`, `getOwnedAttempt`, `NOTICE_LINES`.
- `lib/api.ts`: `withApi(opts, handler)`, `createApi(deps)` for tests, `ApiFailure`.
- `lib/rate-limit.ts`, `lib/audit.ts`: reservation, settlement, `runModelAction` (only provider path, only `audit_log` writer).
- `lib/page-session.ts`: `requirePageSession(role)` for server pages.
- `lib/db.ts`: `db()`, the one server-only client.
- `app/layout.tsx`, `app/globals.css` (Figma styles, plain CSS variables), `app/(auth)/`, `app/limitations/`, `app/api/health/`, `app/api/notice/accept/`.
- `app/(learner)/learn/page.tsx`, `app/(educator)/educator/page.tsx`: guarded placeholders for A3 and E5.
- `components/shared/` (banner, badge, footer); unused presentational components in `components/educator/`, `components/learner/`, `components/ui/`.
- `docs/CHANGELOG.md` (four Nov 13 entries), `docs/KNOWN_ISSUES.md` (K03-K06, C01-C04, C06).

## 5. Active Decisions & Constraints
- **Approved (D1, D5, D6):** 7-day sessions, 10 new guests per address per hour, 100 per hour. Applied locally only, by `update access_limits`. Seven days is session expiry, not a deletion promise.
- **A new database starts closed.** Approved values go in with an `update`, never into code or a migration.
- **Open: D2, D3, D4, D7-D11** (CHANGELOG 2026-11-13). Model kill switch on, budgets 0.
- **Every route uses `withApi`;** every server page uses `requirePageSession`. Guest mutations are refused unless the route declares `guestMutation`, and `'target'` needs an `owner` rule. Guest educators are read-only on shared data (D11).
- **Model calls only through `runModelAction`.** The budget is an estimate, not a hard cap.
- **Never render a preview component with made-up values on a live page.** The Alert banner text comes from `lib/warning/display.ts`.
- **E4 must:** evaluate demo units at `DEMO_AS_OF = 2026-11-19T18:00:00-08:00`, read only `is_synthetic_seed` attempts, take feed timestamps at or before `asOf` (KNOWN_ISSUES C01), define `pendingReview` and `simulationLastAt`, and decide how the 3 North suppressed view is reached (a guest educator is on 4-West and the unit guard refuses other units).
- **E4 tests owed** (`tests/db/warning-load.test.ts`): 4-West deterioration Alert with the combined banner, fall safety Watch, hand-off and medication quiet, 3 North suppressed.
- Draft copy awaiting Sim: notice `typed-1`, limitations page, footer line, health response, R02 past-tense banner.
- Commit format: `CLAUDE.md` §9. Never `git add -A`. New schema changes go in `0003_*.sql`.

## 6. Risks & Failing Checks
- No failing checks.
- The Nov 14 gate needs the seeded Alert on `/educator` (E4, then E5). Phase L1 is behind schedule; freeze is Tue Nov 17.
- Figma Make may hold `DATABASE_URL` and `SESSION_SECRET` in its settings. Use a different `SESSION_SECRET` on Vercel.
- The huddle box in `AlertDrilldownPreview` enforces nothing; Edit and Approve are unwired.
- "Inter" is named in the CSS but not loaded.
- Nothing has run on Vercel; the `x-vercel-forwarded-for` address header is untested in practice.
- A provider outage drains the budget estimate (K05). Retained audit rows will hold quotes of submitted text (K04).
- `CLAUDE.md` §3 does not list `lib/db.ts`, `lib/rate-limit.ts`, `lib/page-session.ts`.

## 7. Dead Ends (Do Not Retry)
- `postgres` 4.1.0 removed `sql.array()`; `bigint` columns come back as strings.
- A concurrency test through a client with `max: 1` runs calls one after another. Use a pool and confirm overlap in `pg_locks`.
- `diff -r` over the repo root is denied because it would read `.env.local`. Diff folder by folder.
- `tsx` scripts outside the repo can't resolve `postgres` or `@/`. Put throwaway scripts in `scripts/` and delete them.
- Reading `.env.local` is blocked; `pnpm vitest run` loads it itself.
- `git push --force*` is blocked by a hook. `corepack enable pnpm` fails; use `/opt/homebrew/bin/pnpm`.
- Figma Make cannot deploy this app (it needs a server). Don't add a static export.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket E4 in Plan Mode and wait for my approval."
