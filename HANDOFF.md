# Handoff — Fri Nov 13, 2026 (after L1.2)

## 1. Current Objective
L1.2 (guest auth; REQ-FUNC-001, 008, 113, 115, REQ-NONFUNC-026) is **built and tested, and ships closed**. Guest login and paid model calls stay off until Sim sets the limits (decisions D1-D11, `docs/CHANGELOG.md` 2026-11-13 L1.2 entry). Next ticket: **E4**, loader with `DEMO_AS_OF` and the warning API. Reqs: REQ-FUNC-125. File boundary: `lib/warning/load.ts`, `app/api/educator/unit-warnings/`. Deps: E3 ✓, A2 ✓, L1.2 ✓.

## 2. Repository State
- Branch `main`, **2 code commits ahead of `origin/main` plus the records commit, not pushed** (Sim said not to push). `e1a148c` = migration `0002` and the L1.1 schema test update; `52a0ffc` = L1.2 code, pages and tests. Run `git status -sb` and `git log --oneline -4`.
- Local database: `0002` applied, reseeded, `access_limits` at the closed defaults.
- Untracked junk, not part of the project: `.DS_Store` files, `.idea/`, `.claude/settings.local.json`.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit` → exit 0 on `52a0ffc`.
- [VERIFIED] `pnpm vitest run` → 234/234 (13 files) on `52a0ffc`. Was 122. Added: 61 unit (`auth` 21, `api` 33, `routes-guard` 7) and 51 database tests (`tests/db/guest-access.test.ts`).
- [VERIFIED] `tests/db/guest-access.test.ts` passed 4 runs in a row. Concurrency tests use one connection per call, all blocked on the same advisory lock before release: 70 calls for one guest admit exactly 60; 20 reservations against a 5-slot budget admit exactly 5; 12 guest creations admit exactly the limit; conflicting settlements admit exactly one.
- [VERIFIED] `pnpm db:migrate` twice on the local database: applied `0002_guest_access.sql`, then "No pending migrations." `pnpm seed`: 2 units, 26 profiles, 20 chart lines, 11 key items, 12 seeded attempts, 25 + 17 incident reports. `pnpm guests:cleanup`: removed 0.
- [NOT RUN] `pnpm build` and every browser check. There is no `app/layout.tsx` until L1.3, so the login and notice pages are typechecked only and have never been rendered.
- [NOT RUN] `pnpm backtest`. No warning or back-test file changed.
- [BLOCKED] Guest login, on Sim: D1, D5, D6. The Nov 14 and Nov 15 risk gates need it.
- [BLOCKED] Paid model calls, on Sim and B4: D7, D8, D9.
- [BLOCKED] Deploy accounts (Anthropic, Supabase, Vercel), on Sim. Risk gate was Fri Nov 13.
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
- `docs/CHANGELOG.md` (L1.2 entry), `docs/KNOWN_ISSUES.md` (K03-K06, C02-C05).

## 5. Active Decisions & Constraints
- **Closed by default.** `access_limits`: kill switch on, budgets 0, creation limits 0, session hours null; `model_prices` empty. `.env.example` has `MODEL_KILL_SWITCH=true`. Don't write a proposed number into code or a migration. To open guest login after Sim approves: `update access_limits set guest_session_hours = …, guest_creates_per_hour = …, guest_creates_per_addr_per_hour = …;` and record it in the CHANGELOG. The hosted database needs the same at L2.1.
- **Open decisions D1-D11** (CHANGELOG 2026-11-13). Proposals, none approved: session 7 days; deletion eligible at expiry; cleanup on sign-in plus manual command; 10 guests per address per hour; 100 per hour overall; US$5 per rolling 24 hours and US$30 total as budget estimates.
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
- Nothing a judge can use works yet: guest login is closed and there is no root layout. Both are needed for the Nov 14 and Nov 15 risk gates.
- L1.2 grew to about three times its planned size. Phase L1 is behind the Nov 12-14 window.
- The login and notice pages are unrendered code. Expect small fixes in L1.3.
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
Sim: answer D1, D5 and D6, and say whether to push. Then in a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket E4 in Plan Mode and wait for my approval."
