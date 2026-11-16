# Handoff — Mon Nov 16, 2026 (B1 accepted and pushed; B2 next)

## 1. Current Objective
**B2**, confidence and tiers (0.92 / 0.70; REQ-FUNC-033, REQ-FUNC-066; `lib/confidence.ts`; depends on B1, done). Verify: `pnpm vitest run tests/unit/confidence.test.ts`. Contract: SDD §7.3 and the last paragraph of §7.4. L3 order: B2 → B3 → B4 → B5.

## 2. Repository State
- Branch `main`. B1 code: `bf5314b`, `2bbd483`; HEAD is the records commit after them. **Pushed on Nov 16 at Sim's instruction:** `1117c88..89f8fb9`, then this records commit. Local `main` and `origin/main` should be level; confirm with `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app` deploys from `main`, so the push sends A5 and B1 to it. **The deploy was not checked** (Vercel status, live pages). Hosted guest creation 0 and 0; kill switch on; no Anthropic key.
- Hosted database: still `synthea-bed12` and the old title (C21, C20). Local database: seeded, `synthetic-bed12`, guest limits open.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit`: exit 0, on `2bbd483`.
- [VERIFIED] `pnpm vitest run`: 855 passed, 24 files, on `2bbd483`. `pnpm vitest run tests/unit/quotes.test.ts`: 79 passed.
- [VERIFIED] `pnpm build`: passed, on `2bbd483`.
- [VERIFIED] Timing on `2bbd483` (`pnpm vitest run tests/unit/quotes.test.ts --reporter=verbose`): 523 to 853 ms over three runs for the tested workload (11 fuzzy quotes of about 200 characters, 4,000-character hand-off). Measured, not a guaranteed maximum.
- [VERIFIED] Subagent spec review of B1 on the pre-`bf5314b` tree: math and bounds clean; one hole confirmed in an unapproved edge rule, which was removed. Not repeated since; none on `2bbd483`.
- [BLOCKED] Scoring. The Nov 16 gate ("typed hand-off scores end to end with a real Claude call") is **missed**: B2 to B4 are open, no Anthropic key. A5 and B1 are separate results.
- [BLOCKED] Public access: D2, D3, D10, the hosted C21 then C20 steps, then Sim reopens guests. Model calls: D7-D9 and a key with a cap.

## 4. Modified & Key Files
- `lib/scoring/quotes.ts` (B1, whole file): `checkQuote`, `checkQuoteIn`, `prepareTranscript`, `verifyItemQuotes`, `NEGATION_MARKERS`; types `QuoteCheck`, `QuoteCheckedItem`. Header states what a result means.
- `tests/unit/quotes.test.ts`: the "LIMIT" block holds the regression strings.
- `lib/normalize.ts` (A4), `lib/config/constants.ts` (locked; `CONF_*`, `CERTAINTY_MAP` for B2).
- `lib/attempts.ts` (A5): B4 extends `submitAttemptHandler`. `lib/audit.ts`: `runModelAction`, the only path to a provider.

## 5. Active Decisions & Constraints
- **C28 (Sim, Nov 16). B1 verification alone must not authorize scoring credit.** `exact`: the quote's tokens occur in the hand-off. `fuzzy`: similar enough under the matching rules, **not** that the wording occurs. Neither proves the verdict. Agreement of numbers and negation markers inside the window does not establish agreement with the context.
- **C28, B3 duty:** address surrounding negation, correction and retraction context, and repeated quotes, **before B4 can award credit**; map token ranges to the original text (C13). Earliest occurrence is B1's selection only.
- **C28, required B3/B4 integration regression:** hand-off "His pressure is not stable and he is resting comfortably in bed with family at the bedside this evening", quote "is stable and he is resting comfortably in bed with family at the bedside this evening". B1 returns verified, fuzzy, 83 of 86, tokens 4 to 19; "not" is the token before `tokenStart`. End to end the item must not earn credit. Second case: "patient is not the patient stablx and resting" against "patient is stable and resting".
- **C28, B2:** `QuoteCheck` is discriminated on `verified`. Success: `similarity`, `match` (`tokenStart` inclusive, `tokenEnd` exclusive). Failure: `bestTextSimilarity`, `reason`, `match: null`. Never read `bestTextSimilarity` as evidence; `quoteFailed` forces `priority_review`.
- **C16 (open):** plain `cant` and `wont` carry no `not` and are not B1 markers (Sim, Nov 16), so "will" for "wont" can verify as fuzzy. Downstream handling (B3, B4) owns the ambiguity. Marker set is 15 words: the seven of SDD §6.3 and eight approved by Sim.
- **C15, C13:** normalize original text once; never normalize a result. B1's parts are done; B3's and B4's are open.
- **C22, C27:** A5 leaves attempts at `not_started`; B4 decides how they are scored. The exact-text retry must never start scoring.
- **C24, C03, C11:** B4 measures its own token bounds and needs a key with a cap.
- **C19, C20:** no key, hint, feedback or descriptive title reaches the browser before `submitted`.
- Open for Sim: A5 panel wording, C23, D2-D4, D7-D11, SRS §6.2 Line #11. Hosted `DATABASE_URL` stays on 5432 (C10).
- Commit format `CLAUDE.md` §9 with a blank line after the subject. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks.
- Schedule: the scoring gate is missed; B2 to B5 remain; freeze is Tue Nov 17; B4 needs Sim's decisions. Fallback: "ship dashboard + back-test only; scoring shown as Partial".
- Nothing enforces the C28 regression end to end until B3 and B4 exist.
- A5 is now deployed against a hosted database that still holds the old patient id and title. Nobody can sign in while hosted guests are closed; C21 then C20 must run before they are reopened.
- Quote-check cost grows with quote length; only the workload above was measured.

## 7. Dead Ends (Do Not Retry)
- An edge rule in the quote check (reject a fuzzy window with a marker just outside it): three versions, each needed an invented reach and still leaked or rejected inconsistently. Do not rebuild without a rule from Sim.
- Making `normalize` idempotent, or treating plain `cant`/`wont` as negatives without an approved context rule.
- `console.log` in a vitest test is hidden by the default reporter; use `--reporter=verbose`.
- Importing route files in a database test (they bind the real schema); use `createApi` with the exported options and handlers.
- Editing `docs/03_SRS.md` or `docs/06a_*` (deny list): prepare a patch for Sim.
- A `\u` escape in Edit or Write is stored as the raw character. Never write a commit id before the commit exists.
- Supabase transaction pooler (6543). Do not read `.env.local` or `.env.hosted*`. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket B2 in Plan Mode and wait for my approval."
