# Handoff — Fri Nov 13, 2026 (after L1.2, L1.3 and the guest browser tests)

## 1. Current Objective
L1.2 (guest auth) and **L1.3** (layout, banners, `/limitations`, health route; F007, F009, F116, N041) are done. Sim approved D1, D5, D6 on Nov 13: 7-day guest sessions, 10 new guests per address per hour, 100 per hour overall. They are applied to the **local** database only. Model calls stay closed. Next ticket: **E4**, loader with `DEMO_AS_OF` and the warning API. Reqs: REQ-FUNC-125. File boundary: `lib/warning/load.ts`, `app/api/educator/unit-warnings/`. Deps: E3 ✓, A2 ✓, L1.2 ✓.

## 2. Repository State
- Branch `main`, ahead of `origin/main`, **not pushed** (Sim: do not push yet). `e1a148c` schema `0002`; `52a0ffc` L1.2 code and tests; `2dfcdd0` L1.2 records; `08909da` L1.3; then a records commit. Run `git status -sb` and `git log --oneline -6`.
- Local database: `0002` applied; `access_limits` = kill switch on, budgets 0, 100 guests per hour, 10 per address, 168 session hours; no model prices; 26 profiles, no guests.
- Untracked and not part of the project: `.DS_Store` files, `.idea/`, `.claude/settings.local.json`. `.claude/launch.json` (dev server config for the built-in browser, `shiftready-dev` on port 3000) is new and untracked; Sim to decide whether to commit it.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit` → exit 0 on `08909da`.
- [VERIFIED] `pnpm vitest run` → 239/239 (14 files). 234 after L1.2, 122 before it.
- [VERIFIED] `pnpm build` → passes; routes `/`, `/login`, `/notice`, `/limitations`, `/api/health`, `/api/notice/accept`.
- [VERIFIED] Browser, local dev server (details in CHANGELOG 2026-11-13): guest creation with a 7-day expiry; session reuse; learner and educator sessions side by side; notice shown, accepted per profile, repeat keeps the timestamp; bad selector and client `profileId` → 400; missing or foreign Origin → 403; expired session → `/login` and 401 with the cookie still present; 11th sign-in in one address bucket shows the limit message; `/limitations`, footer, `/api/health` render.
- [NOT TESTABLE YET] Private attempt access and the hourly practice-limit message in a browser: no attempt routes until A5 and B4. Covered by unit and database tests only.
- [NOT TESTED] Anything on Vercel, including the `x-vercel-forwarded-for` address header. The "Guest access is not open yet." message in a browser.
- [NOT RUN] `pnpm backtest`. No warning or back-test file changed.
- [BLOCKED] Opening guest login on the hosted database: Sim reviews the browser results first; cleanup (D2, D3) and the retention notice (D10) must be final before public access.
- [BLOCKED] Paid model calls, on Sim and B4: D7, D8, D9.
- [BLOCKED] Deploy accounts (Anthropic, Supabase, Vercel), on Sim.
- [BLOCKED] Rule-variant decision (ticket V1), on Sim.

## 4. Modified & Key Files
- `db/migrations/0002_guest_access.sql`: `profiles.notice_version`, `guest_profiles`, `access_limits` (one row, ships closed), `model_prices`, `model_usage`; functions `create_guest(role, addr_hash)`, `reserve_model_action`, `start_model_attempt`, `settle_model_action`, `cleanup_expired_guests`, `microusd_for_tokens`, `model_cost_microusd`.
- `lib/db.ts`: `db()`, the one lazy server-only client.
- `lib/auth.ts`: `signSession`, `verifySession`, `loadSession(sql, token, role, secret)`, `continueAsGuest(role, deps)`, `acceptNotice`, `attemptOwner`, `getOwnedAttempt`, `clientAddress`, `addrHash`, `sameOrigin`, `COOKIE_NAMES`, `NOTICE_VERSION`, `NOTICE_LINES`.
- `lib/api.ts`: `withApi(opts, handler)`, `createApi(deps)` for tests, `ApiFailure`, the notice route spec (`noticeAcceptOptions`, `noticeAcceptHandler`).
- `lib/rate-limit.ts`: `reserveModelAction`, `startModelAttempt`, `settleModelAction`, `modelCostMicroUsd`, `LimitError`.
- `lib/audit.ts`: `runModelAction(sql, spec, provider)`, `ProviderError`, `ModelActionError`, `RunMetadata`. The only `audit_log` writer.
- `app/(auth)/login/` (page, `actions.ts`), `app/(auth)/notice/` (page, `NoticeAccept.tsx`), `app/api/notice/accept/route.ts`.
- `scripts/guests-cleanup.ts` (`pnpm guests:cleanup`).
- Tests: `tests/unit/auth.test.ts`, `tests/unit/api.test.ts`, `tests/unit/routes-guard.test.ts`, `tests/db/guest-access.test.ts`; `tests/db/schema.test.ts` lists the new tables.
- L1.3: `app/layout.tsx`, `app/page.tsx` (redirect to `/login`), `app/globals.css`, `app/limitations/page.tsx`, `app/api/health/route.ts`, `components/shared/SyntheticBanner.tsx`, `NotReviewedBadge.tsx`, `TrainingFooter.tsx`, `tests/unit/app-copy.test.ts`.
- `docs/CHANGELOG.md` (two Nov 13 entries: L1.2; approvals, L1.3 and browser results), `docs/KNOWN_ISSUES.md` (K03-K06, C02-C04, C06).

## 5. Active Decisions & Constraints
- **A new database starts closed.** Migration `0002`: kill switch on, budgets 0, creation limits 0, session hours null, no prices. `.env.example` has `MODEL_KILL_SWITCH=true`. Approved values go in with an `update`, never into code or a migration. Approved (D1, D5, D6): `update access_limits set guest_session_hours = 168, guest_creates_per_addr_per_hour = 10, guest_creates_per_hour = 100;` Done locally. On the hosted database only after Sim has reviewed the browser results.
- **Seven days is session expiry, not a deletion promise.** Cleanup behavior (D2, D3) and the retention sentence in the notice (D10) must be final before public access.
- **Figma restyle is in (CHANGELOG 2026-11-13).** Styling lives in `app/globals.css` (plain CSS variables). Unused presentational components wait for real data: `EducatorDashboardPreview`, `AlertDrilldownPreview` (E5, E6), `ScenarioListPreview`, `ChartPreview` (A3), `ResultsPreview` (B5), `StateIcon`. Never render them with made-up values on a live page; the Alert banner text comes from `lib/warning/display.ts`.
- **Use the shared labels.** `SyntheticBanner` on every screen that shows patient data (F007); `NotReviewedBadge` on scenario and order content without sign-off (F009). The limitations, footer and health-response copy are drafts for Sim.
- **Still open: D2, D3, D4, D7-D11** (CHANGELOG 2026-11-13). Proposals, not approved: deletion eligible at expiry; cleanup on sign-in plus manual command; US$5 per rolling 24 hours and US$30 total as budget estimates.
- **Private guest per sign-in.** Seeded judge rows are fixtures only and have no sign-in path. Guest and judge attempts keep `is_synthetic_seed = false` (TS-33).
- **Every route uses `withApi`.** Declare `role: 'learner' | 'educator' | 'selected' | 'public'`. With `'selected'` the request carries `as`. Use `z.strictObject` for input.
- **Guest mutations are denied unless declared.** `guestMutation: 'session'` for the caller's own profile or rows it creates; `guestMutation: 'target'` needs an `owner` rule. An `owner` rule also protects reads. A5 and B4: use `owner: (i, sql) => attemptOwner(sql, i.id)`.
- **Guest educators are read-only on shared data (D11).** E6 and B6 must isolate rows per guest or stay view-only for guests. This changes what a judge can click in the huddle demo.
- **Model calls only through `runModelAction`.** B4 supplies the provider function, the measured `inputTokens` for the exact request, and bounds that cover every billed token; it must verify those from Anthropic's docs before any price row is added. The budget is an estimate, not a hard dollar cap.
- **Notice `typed-1`** is a draft (D10) with no retention sentence. Changing the text means bumping `NOTICE_VERSION`. Voice returning means a new notice before any audio is collected.
- **Client address** comes only from `x-vercel-forwarded-for` when `VERCEL=1`. Never read `x-forwarded-for` or `x-real-ip` (a static test enforces it).
- Still in force from earlier tickets: `DEMO_AS_OF = 2026-11-19T18:00:00-08:00`; no cue-code column; `status = 'approved'` means demo release; seeded feedback is placeholder data; E1 defaults; R02 banner tense (wording unconfirmed); feed timestamps after `asOf` cap at Watch (KNOWN_ISSUES C01); R04-R07 and S1 left open on purpose.
- **Tests owed by E4** (`tests/db/warning-load.test.ts`): 4-West deterioration Alert with the combined banner, fall safety Watch, hand-off and medication quiet, 3 North suppressed, evaluation at `DEMO_AS_OF` whatever the real clock says, only `is_synthetic_seed` attempts read for demo units, feed timestamps at or before `asOf`. E4 also defines `pendingReview` and `simulationLastAt`. A guest educator is on 4-West and the unit guard refuses other units, so decide how the 3 North suppressed view is reached.
- Commit format: `CLAUDE.md` §9. Run `pnpm tsc --noEmit && pnpm vitest run` first. Never `git add -A`. New schema changes go in `0003_*.sql`.

## 6. Risks & Failing Checks
- No failing checks.
- A guest can sign in and accept the notice locally, then sees a placeholder page: `/learn` and `/educator` say "not built yet" until A3 and E5 replace them (keep the `requirePageSession` guard from `lib/page-session.ts`). The Nov 14 gate needs the seeded Alert on `/educator` (E4, E5).
- L1.2 grew to about three times its planned size. Phase L1 is behind the Nov 12-14 window.
- A provider outage drains the budget estimate, because failed attempts without usage keep their full reservation (KNOWN_ISSUES K05).
- Retained audit rows will hold quotes of submitted text (K04, D4).
- Sim has not confirmed reading the L1.1, A1 and A2 CHANGELOG entries.
- Claude can't read `.env.local`. `SESSION_SECRET` must be at least 32 characters or sign-in throws.
- `CLAUDE.md` §3 still calls `docs/` "read-only specs" and does not list `lib/db.ts` or `lib/rate-limit.ts`.
- DB tests skip without `DATABASE_URL`. The concurrency tests need about 72 free Postgres connections and fail with an explicit message if there are fewer.

## 7. Dead Ends (Do Not Retry)
- `postgres` 4.1.0 removed `sql.array()`: pass a plain JS array as the parameter.
- `postgres` returns `bigint` columns as strings; cast with `::text` and `BigInt()` or compare as strings.
- A concurrency test through a client with `max: 1` only runs calls one after another. Use a pool with `max` ≥ the number of calls and confirm the overlap in `pg_locks`.
- `tsx` scripts outside the repo can't resolve `postgres` or `@/`. Run throwaway scripts from inside the repo and delete them.
- A deny rule can't exempt one file under `docs/**`; deny beats allow.
- `git push --force*` is blocked by `.claude/hooks/block-destructive.sh`.
- Reading `.env.local` from the shell is blocked; `pnpm vitest run` loads it itself.
- `corepack enable pnpm` fails. Use `/opt/homebrew/bin/pnpm`.
- `pnpm install` without the esbuild allow-list → `ERR_PNPM_IGNORED_BUILDS`.

## 8. Exact Next Step
Sim: review the browser results, then decide on pushing and on D2, D3, D10. In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket E4 in Plan Mode and wait for my approval."
