# Handoff — Fri Nov 13, 2026 (after E4)

## 1. Current Objective
Next ticket: **E5**, educator dashboard, banner, drill-down with "why", recommendation and responsible role (REQ-FUNC-084, 085, 086, 090). File boundary: `app/(educator)/educator/`, `components/educator/`. Deps E4 and L1.3 are done. Phase L1 is complete.

## 2. Repository State
- Branch `main`. Code HEAD `0a85743` (E4), then the records commit holding this file. `origin/main` is at `21765cb` (the earlier "not pushed" note was out of date: everything up to `21765cb` is on the remote). **The E4 commits and the records commit are not pushed.** Run `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/settings.local.json`, `.claude/launch.json` (dev server `shiftready-dev`, port 3000; Sim to decide whether to commit).
- Local database: `0002` applied; seeded twice with step 7; 8 `unit_warnings` rows; 34 profiles (26 seeded plus 8 guests from browser tests, removed by `pnpm guests:cleanup` once expired); `access_limits` = kill switch on, budgets 0, 100 guests per hour, 10 per address, 168 session hours; no model prices.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit` → exit 0 on `0a85743`.
- [VERIFIED] `pnpm vitest run` → 267/267, 15 files, on `0a85743`. `tests/db/warning-load.test.ts` → 27/27, four runs in a row.
- [VERIFIED] `pnpm build` → passes; routes now include `/api/educator/unit-warnings`.
- [VERIFIED] `pnpm db:migrate && pnpm seed` twice on the local database → 4-West deterioration Alert, fall safety Watch, hand-off and medication None; 3 North all None; the 8 rows were written once and not rewritten.
- [VERIFIED] Browser, local dev server, guest educator: 403 before the notice, 200 with the Alert after it ("about 75%", 4 against a baseline mean of 0.875), 403 for a 3 North unit id, 400 for missing or extra input, no server errors.
- [NOT RUN] The 503 "unavailable" answer in a browser (tests only). The end-of-module subagent spec review. Anything on Vercel.
- [BLOCKED] The 3 North card and the Alert on `/educator`: no page until E5.
- [BLOCKED] Private attempt access and the hourly practice-limit message in a browser: A5, B4.
- [BLOCKED] Opening guest login on the hosted database: D2, D3, D10. Paid model calls: D7, D8, D9. Deploy accounts and V1: Sim.

## 4. Modified & Key Files
- `lib/warning/load.ts`: `buildWarningInputs`, `snapshotsFor`, `computeAndStoreUnitWarnings` (seed only); `readUnitWarnings`, `readSuppressedDemoCard` (read-only, take the `Session`); `demoAsOf`, `evidenceHash`.
- `lib/warning/api.ts`: `unitWarningsOptions`, `unitWarningsHandler`.
- `app/api/educator/unit-warnings/route.ts`: `GET` through `withApi`.
- `scripts/seed.ts`: step 7 stores the snapshots; `SeedSummary.warnings`.
- `tests/db/warning-load.test.ts`, `tests/db/seed.test.ts`.
- `lib/warning/display.ts` (E3): `toView`, banner text. `components/educator/EducatorDashboardPreview.tsx`, `AlertDrilldownPreview.tsx`: unused presentational components for E5.
- `docs/CHANGELOG.md` (E4 entry), `docs/KNOWN_ISSUES.md` (C01 closed; C07-C09, K07-K10 added).

## 5. Active Decisions & Constraints
- **Warnings are computed by `pnpm seed` only.** API and page reads never evaluate and never write. A missing or altered snapshot reads as unavailable.
- **E5 reads through `readUnitWarnings(sql, session)`.** It returns the API body (`res`), the E3 view (`view`, with the banner text from `display.ts`), `suppression`, and `warningIds`. Call it after `requirePageSession('educator')`. Never render a preview component with made-up values.
- **3 North card:** `readSuppressedDemoCard(sql, session)` returns `{ unitName, note }` or null. Do not accept a unit id from the client. E5 owes the test that the rendered HTML and page data hold nothing else about 3 North.
- **Drill-down (`/educator/alerts/:id`):** read the stored snapshot by id with educator, notice and unit checks; do not recompute. `GET /api/educator/unit-warnings/:id` is deferred: propose a response shape if E5 needs it, otherwise record the SDD deviation.
- **REQ-FUNC-125:** the UI must label the fixed date. `res.asOf` and `res.isDemoDate` carry it.
- **E6:** the huddle insert must re-read its warning under lock and store the `evidenceHash` it was generated from (C08). A reseed refuses to change evidence a huddle points at (K07). Edit and Approve stay closed to guests (D11).
- **Approved (D1, D5, D6):** 7-day sessions, 10 new guests per address per hour, 100 per hour, local database only. **Open: D2, D3, D4, D7-D11.** A new database starts closed.
- **Every route uses `withApi`;** every server page uses `requirePageSession`. Model calls only through `runModelAction`.
- Draft copy awaiting Sim: notice `typed-1`, limitations page, footer line, health response, R02 past-tense banner, "Early warning data is not available yet."
- Commit format: `CLAUDE.md` §9. Never `git add -A`. New schema changes go in `0003_*.sql`.

## 6. Risks & Failing Checks
- No failing checks.
- The Nov 14 gate needs the seeded Alert on `/educator`: E5 is the remaining work. Freeze is Tue Nov 17.
- `DEMO_AS_OF` on Vercel must equal the value the seed ran with, or the API answers unavailable (C07).
- The banner cooldown never acts in the app (K09). "about over 95%" banner wording is possible above 95% (K10).
- The huddle box in `AlertDrilldownPreview` enforces nothing; Edit and Approve are unwired. "Inter" is named in the CSS but not loaded.
- Nothing has run on Vercel. Figma Make may hold `DATABASE_URL` and `SESSION_SECRET`; use a different `SESSION_SECRET` on Vercel.
- `CLAUDE.md` §3 does not list `lib/db.ts`, `lib/rate-limit.ts`, `lib/page-session.ts`, `lib/warning/api.ts`.

## 7. Dead Ends (Do Not Retry)
- `postgres` 4.1.0 removed `sql.array()` (use `in ${sql(list)}`); `bigint` columns come back as strings.
- A concurrency test through a client with `max: 1` runs calls one after another. Use separate connections and confirm overlap in `pg_locks`.
- An `update` of non-key columns does not block a foreign-key insert. Only `select … for update` on the referenced row does.
- `load.ts` must not import `lib/api.ts`: the seed script loads it.
- A Next route file may export only HTTP methods, and `tests/unit/routes-guard.test.ts` requires each to be `withApi(...)`.
- `diff -r` over the repo root is denied because it would read `.env.local`. Reading `.env.local` is blocked; `pnpm vitest run` loads it itself.
- `tsx` scripts outside the repo can't resolve `postgres` or `@/`. Put throwaway scripts in `scripts/` and delete them.
- `git push --force*` is blocked by a hook. `corepack enable pnpm` fails; use `/opt/homebrew/bin/pnpm`.
- Figma Make cannot deploy this app (it needs a server). Don't add a static export.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket E5 in Plan Mode and wait for my approval."
