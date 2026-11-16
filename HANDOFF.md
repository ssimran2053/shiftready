# Handoff — Mon Nov 16, 2026 (B1 closed, not pushed; B2 next)

## 1. Current Objective
**B2**, confidence and tiers (0.92 / 0.70; REQ-FUNC-033, 066; `lib/confidence.ts`; depends on B1, done). Verify: `pnpm vitest run tests/unit/confidence.test.ts`. Contract: SDD §7.3, §7.4 last paragraph.

L3 order from the Deps column: B2 → B3 → B4 → B5.

## 2. Repository State
- Branch `main`. B1 code: `bf5314b`, `2bbd483`; HEAD is the records commit after it. A5 code: `e6eb47a` (server), `cf72ff2` (panel), `ab47047` (review fixes), `18790f3` (retry-exception tests). **Nothing since `1117c88` is pushed.** `origin/main` is at `1117c88`. Confirm with `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app` deploys from `main`: it has A3 and A4, not A5 or B1. Hosted guest creation is 0 and 0; kill switch on; no Anthropic key.
- **Hosted database: still the old patient id `synthea-bed12` and the old scenario title** (C21, C20). Not touched.
- Local database: seeded, `synthetic-bed12`, neutral title, guest limits open. It holds a few test attempts from the A5 browser check (one guest learner).

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit`: exit 0, on `2bbd483`.
- [VERIFIED] `pnpm vitest run`: 855 passed, 24 files, on `2bbd483`. `tests/unit/quotes.test.ts`: 79.
- [VERIFIED] `pnpm build`: passed, on `2bbd483`. Timing, three runs: 853, 568, 523 ms for 11 fuzzy quotes of about 200 characters against a 4,000-character hand-off.
- [VERIFIED] Subagent spec review of B1; its one confirmed hole was in an unapproved edge rule, which was removed. Not repeated after the removal.
- [VERIFIED] Browser, local dev server, guest learner, on `ab47047`: start, counter, draft restored after reload, dropped reply then "Try again", conflict then unsent text kept across reload and copied into a new attempt, "Submitted. Scoring is not available yet.", one request on a double click, 375 px, no server errors.
- [VERIFIED] Subagent spec review of A5 on `cf72ff2`; 3 findings fixed in `ab47047`. Not repeated after the fixes.
- [BLOCKED] Scoring. The Mon Nov 16 risk gate ("typed hand-off scores end to end with a real Claude call") is **missed**: B2 to B4 are open and there is no Anthropic key. A5 and B1 being complete are separate results.
- [BLOCKED] Public-access gate: D2, D3, D10, the hosted steps in §5, then Sim reopens hosted guests. Model calls: D7-D9 and a key with a cap.

## 4. Modified & Key Files
- `lib/scoring/quotes.ts` (B1): `checkQuote`, `checkQuoteIn`, `prepareTranscript`, `verifyItemQuotes`, `NEGATION_MARKERS`, types `QuoteCheck`, `QuoteCheckedItem`. Tests: `tests/unit/quotes.test.ts`.
- `lib/attempts.ts`: `startAttempt`, `submitAttempt`, `readOpenAttempt`, route options and handlers. B4 extends `submitAttemptHandler` and the reply type.
- `lib/handoff-text.ts`: `HANDOFF_MAX_CHARS`, `handoffLength`, `validateHandoffText`.
- `app/api/attempts/route.ts`, `app/api/attempts/[id]/submit/route.ts`: one `withApi` line each.
- `components/handoff/`: `HandoffPanel.tsx`, `panel-state.ts` (reducer, `submitAction`, `mergeRecovery`), `draft.ts` (sessionStorage rules), `labels.ts`.
- `app/(learner)/learn/scenarios/[id]/page.tsx`: renders the panel with `readOpenAttempt`.
- `lib/normalize.ts`, `lib/auth.ts` (`attemptOwner`, `getOwnedAttempt`), `lib/api.ts`, `lib/audit.ts` (`runModelAction`).
- Tests: `tests/unit/attempts.test.ts`, `tests/db/attempts.test.ts` (throwaway schema; `createApi` with the real options and handlers).

## 5. Active Decisions & Constraints
- **C28 (Sim, Nov 16):** an exact result means the quote's tokens occur in the hand-off; a fuzzy result means similar enough under the matching rules, **not** that the wording occurs. Neither proves the verdict is right, and agreement inside the window does not establish agreement with the context. `QuoteCheck` is discriminated on `verified`: success has `similarity` and `match` (`tokenStart` inclusive, `tokenEnd` exclusive, normalized-transcript tokens); failure has `bestTextSimilarity` and `reason`, `match: null`. **B2 never reads `bestTextSimilarity` as evidence.** Earliest occurrence is B1's selection only; **B3 must address the context around a match** (negation directly before it, corrections, retractions, repeated quotes) **before B4 can award credit**, and maps positions to the original text. The window-trimming case ("is stable …" against "is not stable …", strings in C28) is a required integration regression test for B3 and B4.
- **Marker set (Sim, Nov 16):** 15 words, the seven of SDD §6.3 and eight approved as a documented extension. Plain `cant` and `wont` are not markers; C16 stays open for downstream handling.
- **C22:** A5 leaves submitted attempts at `scoring_status = 'not_started'`; the submit reply is `{ attemptId, status, scoringStatus }`. B4 restores SDD `SubmitRes` and decides how those attempts get scored (proposal in KNOWN_ISSUES, not approved).
- **C24:** 4,000 characters is a demo default, counted in code points with a line break as 1. Not a token budget; B4 measures its own bounds (C03).
- **C23:** no limit on non-model requests or attempt creation. Sim to decide before hosted guests are reopened.
- **C25:** drafts and unsent text live in `sessionStorage`, keyed by profile id; the notice does not mention it (D10); no logout exists to clear it.
- **C26:** REQ-FUNC-024 is not applicable to the typed-only build and must not be reported as met. REQ-FUNC-023 by inspection only.
- **C27 (Sim, Nov 16):** an exact-text retry of the caller's own submitted, non-seed hand-off attempt is confirmed with `{ attemptId, status, scoringStatus }` even after the scenario is retired or the learner moves. It writes nothing, returns no transcript, feedback or evidence, and **must never start or retry scoring, B4 included**. New submissions and scoring need current scenario and unit access.
- **For Sim to confirm from A5:** the panel wording (`components/handoff/labels.ts`, three sentences in `lib/handoff-text.ts`).
- **C19, C20:** nothing from secrets, keys, `scenario_json` or feedback reaches the browser before `submitted`; the descriptive title only for a submitted attempt owned by the caller (B5).
- **C15, C13, C16:** normalize original text once; B1 compares numbers as whole tokens; B3 maps matches back to the original text; plain `cant`, `wont` carry no `not`.
- **C21 then C20, hosted, a separately reviewed step, before hosted guests are reopened:** rename dry run, `--apply`, then reseed with the same `DEMO_AS_OF` (C07). Commands in KNOWN_ISSUES C21.
- **C18:** `RecentAttempts` deferred to B5; own attempts only.
- Hosted `DATABASE_URL` stays on port 5432 (C10). Every route uses `withApi`; every server page `requirePageSession`; model calls only through `runModelAction`.
- Open: D2, D3, D4, D7-D11. Commit format `CLAUDE.md` §9, with a blank line after the subject. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks.
- Schedule: today's scoring gate is missed. B2, B3, B4 and B5 remain, the freeze is Tue Nov 17, and B4 needs decisions only Sim can make (key, cap, D7-D9). The gate's fallback is "ship dashboard + back-test only; scoring shown as Partial".
- No test drives the panel component itself; its rules are tested as pure functions and in the browser. Storage unavailable and a second guest in one tab were not tried in a browser.
- No database constraint enforces one open attempt per learner and scenario (advisory lock only).
- Pushing A5 deploys it to the live site, where nobody can sign in while hosted guests are closed.

## 7. Dead Ends (Do Not Retry)
- An edge rule in the quote check (reject a fuzzy window with a negation marker just outside it): three versions, each needed an invented reach and still leaked or rejected inconsistently. Removed; do not rebuild without a rule from Sim.
- `console.log` in a vitest test is hidden by the default reporter; use `--reporter=verbose`.
- A source check that greps `lib/attempts.ts` with its comments: the header names the tables it must not read. Strip comments first.
- Importing the route files in a database test: they bind `db()`, which points at the real local schema, not the throwaway one. Use `createApi` with the exported options and handlers.
- `maxLength` on the hand-off box: it truncates a paste silently, which Sim ruled out.
- A commit message without a blank line after the subject: git folds the file lines into the subject.
- Making `normalize` idempotent, or expanding plain `cant`/`wont` without a context rule: rejected by Sim.
- The descriptive title in `scenario_json`. A leak test that searches for real key text; use planted markers.
- Editing `docs/03_SRS.md` or `docs/06a_*`: on the Edit deny list; prepare a patch for Sim.
- A named export other than route config in a `page.tsx` breaks the build.
- In Edit and Write, a `\u` escape is stored as the raw character: build such characters with `String.fromCharCode` or `fromCodePoint`. Never write a commit id into a record before the commit exists.
- Supabase transaction pooler (6543). The Bash hook blocks heredocs with SQL writes. Do not read `.env.local` or `.env.hosted*`. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket B2 in Plan Mode and wait for my approval."
