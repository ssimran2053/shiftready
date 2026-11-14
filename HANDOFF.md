# Handoff — Fri Nov 13, 2026 (after E5)

## 1. Current Objective
Next ticket: **L2.1**, deploy (REQ-NONFUNC-039): Supabase Postgres, `pnpm db:migrate && pnpm seed` against it, Vercel env vars, guest link in incognito. It needs Sim's accounts. If they are not ready, start Phase L3 with **A4** (normalization, `lib/normalize.ts`, no dependencies). Phase L1 and E5 are done.

## 2. Repository State
- Branch `main`. Code HEAD `39e4d7f` (E5 spec-review fixes), then the records commit holding this file. `origin/main` is at `21765cb`. **Nothing after `21765cb` is pushed** (E4, E5 and their records). Run `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/settings.local.json`, `.claude/launch.json` (dev server `shiftready-dev`, port 3000; Sim to decide whether to commit).
- Local database: `0002` applied; seeded; 8 `unit_warnings` rows; guest profiles from browser tests remain until `pnpm guests:cleanup` after expiry; `access_limits` = kill switch on, budgets 0, 100 guests per hour, 10 per address, 168 session hours; no model prices.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit` → exit 0 on `39e4d7f`.
- [VERIFIED] `pnpm vitest run` → 301/301, 16 files. `tests/db/warning-load.test.ts` → 36/36, twice in a row.
- [VERIFIED] `pnpm build` → passes; routes include `/educator` and `/educator/alerts/[id]`.
- [VERIFIED] Browser, local dev server, guest educator: `/educator` shows the 4-West deterioration Alert ("about 75%", 4 against mean 0.875, threshold 2.875), fall safety Watch, two None, the 3 North card, the fixed-date label and the F090 sentence. Drill-down shows the eight baseline weeks, SD 0.599, index 1.5 against 1.2, role and action. 3 North, random and malformed ids → 404. No cookie or forged cookie → 307 `/login`. With another `DEMO_AS_OF` both pages show "Early warning data is not available yet."
- [BLOCKED] Hosted guest login and the live Alert: L2.1, Sim's accounts, D2, D3, D10. Attempt access and the practice-limit message in a browser: A5, B4. Paid model calls: D7-D9. V1: Sim.

## 4. Modified & Key Files
- `lib/warning/load.ts`: new `readWarningDetail(sql, session, id)`, types `WarningDetail`, `SignalBEvidence`; `readUnitWarnings` also returns `timezone`; both readers share `currentSnapshots`.
- `app/(educator)/educator/page.tsx`, `app/(educator)/educator/alerts/[id]/page.tsx`: server pages, `requirePageSession('educator')`, read-only.
- `components/educator/EducatorDashboard.tsx` (also `WarningLabels`, `SuppressedUnit`, `WarningNotice`), `AlertDrilldown.tsx`, `labels.ts`.
- `tests/db/warning-load.test.ts` (drill-down block), `tests/unit/educator-dashboard.test.ts`.
- `docs/CHANGELOG.md` (E5 entry), `docs/KNOWN_ISSUES.md` (C06, C09 updated; K11-K13 added).

## 5. Active Decisions & Constraints
- **Pages and API only read stored snapshots.** `pnpm seed` is the only place a warning is computed. A missing, altered or incomplete snapshot reads as unavailable.
- **Drill-down:** unknown, malformed and other-unit ids all give the same `not_found`. A suppressed unit returns `evidence: null`. The page shows the constants stored with the snapshot, never `constants.ts`.
- **`GET /api/educator/unit-warnings/:id` stays deferred** (C09). Build it only when a client needs it.
- **E6:** restore the button label "Review evidence and draft huddle" (K11) when drafting works for the user's permissions; guests stay read-only unless Sim approves a sandbox (D11). The huddle insert must re-read its warning under lock and store its `evidenceHash` (C08). A reseed refuses to change evidence a huddle points at (K07).
- **L2.1:** `DEMO_AS_OF` on Vercel must equal the value the seed ran with (C07). The hosted database starts closed; apply the approved limits (D1, D5, D6) only after Sim has seen the browser results. Use a different `SESSION_SECRET` than the one Figma Make may hold.
- **Approved (D1, D5, D6):** 7-day sessions, 10 new guests per address per hour, 100 per hour, local database only. **Open: D2, D3, D4, D7-D11.**
- **Every route uses `withApi`;** every server page uses `requirePageSession`. Model calls only through `runModelAction`.
- Draft copy awaiting Sim: the E5 labels listed in the CHANGELOG E5 entry, notice `typed-1`, limitations page, footer, health response, R02 banner, the "not available yet" message.
- Commit format: `CLAUDE.md` §9. Never `git add -A`. New schema changes go in `0003_*.sql`.

## 6. Risks & Failing Checks
- No failing checks. Not run: a learner-only cookie and an unaccepted notice on the two E5 pages in a browser (tests and the L1.3 guard only), the suppressed-own-unit page state in a browser (render test only), anything on Vercel. The end-of-module spec review ran; three findings fixed, one logged (K13).
- The Nov 14 gate (seeded Alert on `/educator` locally) is met. Next gate: Sun Nov 15, live URL with guest access. Deploy accounts are not confirmed. Freeze is Tue Nov 17.
- The drill-down lists cues as "Critical cue 1…6" with no names; H4 and H5 both show about 75% (K12).
- `lib/warning/display.ts` changed in the review: hidden cues carry no pending-review count, and the Alert action reads "run a pre-shift huddle" (no duration).
- The banner cooldown never acts in the app (K09). "about over 95%" banner wording is possible above 95% (K10).
- `CLAUDE.md` §3 does not list `lib/db.ts`, `lib/rate-limit.ts`, `lib/page-session.ts`, `lib/warning/api.ts`.

## 7. Dead Ends (Do Not Retry)
- `postgres` 4.1.0 removed `sql.array()` (use `in ${sql(list)}`); `bigint` columns come back as strings.
- A concurrency test through a client with `max: 1` runs calls one after another. Use separate connections and confirm overlap in `pg_locks`.
- An `update` of non-key columns does not block a foreign-key insert. Only `select … for update` on the referenced row does.
- `load.ts` must not import `lib/api.ts`: the seed script loads it.
- A Next route file may export only HTTP methods, and `tests/unit/routes-guard.test.ts` requires each to be `withApi(...)`.
- Reading `.env.local` is blocked (so is `diff -r` over the repo root); `pnpm vitest run` loads it itself. To run the dev server with another env value, add a temporary `launch.json` entry using `/usr/bin/env VAR=… pnpm dev`, stop the normal server first, and remove the entry afterwards.
- Vitest includes only `tests/**/*.test.ts`: render components with `createElement` and `renderToStaticMarkup`, not JSX. Icon SVG paths contain digits, so strip `<svg>` before asserting "no numbers".
- After `git mv`, `git add` of the old path fails and aborts the whole add; a following `git commit` then commits only what was already staged.
- `tsx` scripts outside the repo can't resolve `postgres` or `@/`. Put throwaway scripts in `scripts/` and delete them.
- `git push --force*` is blocked by a hook. `corepack enable pnpm` fails; use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket L2.1 in Plan Mode and wait for my approval."
