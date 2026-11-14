# Handoff — Fri Nov 13, 2026 (after E5 and its spec review)

## 1. Current Objective
Next ticket: **L2.1**, deploy (REQ-NONFUNC-039): Supabase Postgres, `pnpm db:migrate && pnpm seed` against it, Vercel env vars, guest link in incognito. Needs Sim's accounts. If they are not ready, start **A4** (normalization, REQ-FUNC-022, 051, `lib/normalize.ts`, no dependencies). E5 (REQ-FUNC-084, 085, 086, 090) is done.

## 2. Repository State
- Branch `main`. Code HEAD `39e4d7f`, then records commits. `origin/main` is at `21765cb`: **nothing after it is pushed** (E4, E5, records). Run `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/settings.local.json`, `.claude/launch.json` (dev server `shiftready-dev`, port 3000).
- Local database: `0002` applied, seeded, 8 `unit_warnings` rows; guest limits open (100 per hour, 10 per address, 168 h); kill switch on, budgets 0, no model prices.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit` → exit 0 on `39e4d7f`.
- [VERIFIED] `pnpm vitest run` → 301/301, 16 files, on `39e4d7f`. `tests/db/warning-load.test.ts` → 36/36.
- [VERIFIED] `pnpm build` → passes on `39e4d7f`; routes include `/educator`, `/educator/alerts/[id]`.
- [VERIFIED] Browser, local dev server, guest educator, on `39e4d7f`: `/educator` shows the 4-West deterioration Alert ("about 75%", 4 against mean 0.875), fall safety Watch, two None, the 3 North card, date label, F090 sentence; drill-down shows the stored evidence and "run a pre-shift huddle".
- [VERIFIED] Browser on `d08a845`: 3 North, random and malformed ids → 404; no or forged cookie → 307 `/login`; another `DEMO_AS_OF` → "Early warning data is not available yet." on both pages.
- [VERIFIED] Subagent spec review of E5: three findings fixed in `39e4d7f`, one logged (K13).
- [BLOCKED] Hosted guest login and live Alert: L2.1, Sim's accounts, D2, D3, D10. Attempt access and practice-limit message in a browser: A5, B4. Paid model calls: D7-D9. V1: Sim.

## 4. Modified & Key Files
- `lib/warning/load.ts:435-470` `currentSnapshots` (shared by both readers); `:561-620` `readWarningDetail`; types `WarningDetail`, `SignalBEvidence` above it.
- `lib/warning/display.ts:33-44, 86-116`: hidden cue is id and note only; Alert action text without a duration.
- `app/(educator)/educator/page.tsx`, `alerts/[id]/page.tsx`: server pages, `requirePageSession('educator')`, read-only.
- `components/educator/EducatorDashboard.tsx:27` dashboard, `:154` `WarningLabels`, `:187` `SuppressedUnit`, `:207` `WarningNotice`; `AlertDrilldown.tsx:30`; `labels.ts`.
- `tests/unit/educator-dashboard.test.ts`, `tests/db/warning-load.test.ts` ("drill-down read by id").
- `docs/CHANGELOG.md` (two E5 entries), `docs/KNOWN_ISSUES.md` (C06, C09 updated; K11-K13 added).

## 5. Active Decisions & Constraints
- **Reads never compute or write.** Only `pnpm seed` computes warnings. A missing, altered or incomplete snapshot reads as unavailable.
- **Drill-down:** unknown, malformed and other-unit ids give the same `not_found`. A suppressed unit returns `evidence: null`. Stored constants are shown, never `constants.ts`.
- **`GET /api/educator/unit-warnings/:id` stays deferred** (C09).
- **E6:** restore the button label "Review evidence and draft huddle" (K11); guests stay read-only unless Sim approves a sandbox (D11); the huddle insert re-reads its warning under lock and stores its `evidenceHash` (C08); a reseed refuses to change evidence a huddle points at (K07).
- **L2.1:** `DEMO_AS_OF` on Vercel must equal the seed's value (C07). The hosted database starts closed; apply D1, D5, D6 only after Sim has seen the browser results. Use a `SESSION_SECRET` Figma Make never held.
- **Open: D2, D3, D4, D7-D11.** Draft copy awaiting Sim: E5 labels (CHANGELOG E5 entry), notice `typed-1`, limitations page, footer, health response, R02 banner, the "not available yet" message.
- Every route uses `withApi`; every server page uses `requirePageSession`; model calls only through `runModelAction`.
- Commit format: `CLAUDE.md` §9. Never `git add -A`. New schema changes go in `0003_*.sql`.

## 6. Risks & Failing Checks
- No failing checks. Not run: a learner-only cookie and an unaccepted notice on the E5 pages in a browser; the suppressed-own-unit page in a browser (render test only); anything on Vercel.
- Nov 14 gate (Alert on `/educator` locally) is met. Next gate: Sun Nov 15, live URL with guest access; deploy accounts not confirmed. Freeze Tue Nov 17.
- Drill-down lists cues as "Critical cue 1…6" without names; H4 and H5 both show about 75% (K12).
- Display reads current rounding and pairing constants (K13). Banner cooldown never acts (K09). "about over 95%" possible above 95% (K10).
- Role reads "Unit nurse educator"; REQ-FUNC-086 says "unit educator" (left as is).

## 7. Dead Ends (Do Not Retry)
- `postgres` 4.1.0 has no `sql.array()` (use `in ${sql(list)}`); `bigint` comes back as a string.
- Concurrency tests need separate connections and overlap confirmed in `pg_locks`; a `max: 1` client serializes.
- Only `select … for update` on the referenced row blocks a foreign-key insert.
- `load.ts` must not import `lib/api.ts` (the seed loads it). Route files export only `withApi(...)` methods.
- `.env.local` can't be read. For another env value, add a temporary `launch.json` entry (`/usr/bin/env VAR=… pnpm dev`), stop the normal server first, remove it after.
- Vitest includes only `tests/**/*.test.ts`: render with `createElement` and `renderToStaticMarkup`. Strip `<svg>` before asserting "no digits".
- After `git mv`, `git add` of an old path aborts the whole add, and the next commit holds only what was staged.
- Throwaway `tsx` scripts go in `scripts/` and get deleted. `git push --force*` is blocked. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket L2.1 in Plan Mode and wait for my approval."
