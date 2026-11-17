# Handoff — Mon Nov 16, 2026 (B2 closed, committed locally; B3 planning next)

## 1. Current Objective
**B3**, causal rules and acuity inversion, code only (REQ-FUNC-028 to 030, REQ-FUNC-131; `lib/scoring/causal.ts`; depends on B1, done). Verify: `pnpm vitest run tests/unit/causal.test.ts`. Contract: SDD §7.4, `05a` §4, C13, C28, C29. L3 order: B3 → B4 → B5.

## 2. Repository State
- Branch `main`. B2 code: `f2491bc`, `77f834d`; HEAD is the records commit after them. **Not pushed** (4 local commits). `origin/main` is at `f609c97` (the Nov 16 push record). Confirm with `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app` deploys from `main` and holds A5 and B1. **That deploy was not checked.** Hosted guest creation 0 and 0; kill switch on; no Anthropic key.
- Hosted database: still `synthea-bed12` and the old title (C21, C20). Local database: seeded, `synthetic-bed12`, guest limits open.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit`: exit 0, on `77f834d`.
- [VERIFIED] `pnpm vitest run`: 938 passed, 25 files, on `77f834d`. `pnpm vitest run tests/unit/confidence.test.ts`: 83 passed.
- [VERIFIED] `pnpm build`: passed, same 14 routes, on `77f834d`.
- [VERIFIED] The result of `computeConfidence` is frozen: changing a hold flag on the original object throws, and the tier stays `priority_review` (test on `77f834d`).
- [VERIFIED] Seeded tiers, measured (31 items, context `passed`, nothing tuned): high 8 auto / 23 sample; medium 6 / 25; low 0 / 25 / 6 priority.
- [VERIFIED] Subagent spec review of B2 before the commit: formula, bounds and caps clean; four findings fixed in `f2491bc`. Findings were confirmed by reading, not run against the earlier code. Not repeated after the fixes; none on `77f834d`.
- [BLOCKED] Scoring. The Nov 16 gate ("typed hand-off scores end to end with a real Claude call") is **missed**: B3 and B4 are open, no Anthropic key. A5, B1 and B2 are separate results.
- [BLOCKED] Public access: D2, D3, D10, the hosted C21 then C20 steps, then Sim reopens guests. Model calls: D7-D9 and a key with a cap.

## 4. Modified & Key Files
- `lib/confidence.ts` (B2, whole file): `prepareKeywords`, `computeConfidence`, `confidenceBand`, `assignTier`, `InconsistentScoringInputError`; types `ConfidenceResult`, `TierResult`, `TierReason`, `ContextStatus`, `ItemVerdict`, `Certainty`.
- `tests/unit/confidence.test.ts`: the C28 block pins what B2 alone returns.
- `lib/scoring/quotes.ts` (B1): `verifyItemQuotes`, `prepareTranscript`. `lib/normalize.ts` (A4). `lib/config/constants.ts` (locked).
- `lib/attempts.ts` (A5): B4 extends `submitAttemptHandler`. `lib/audit.ts`: `runModelAction`, the only path to a provider.

## 5. Active Decisions & Constraints
- **C29 (Sim, Nov 16). A B2 tier is provisional and awards no credit.** `assignTier` needs `context`: `passed`, `held` or `not_checked`. Only `passed` allows `auto_approved`. **B4 must not store a final `auto_approved` when B3's context checks are incomplete, failed or unavailable.**
- **C29, holds beat the number:** failed quote, missing keywords, `existingHold`, context hold → `priority_review` with `needsReview`. B3 passes inherited holds as `existingHold`.
- **C29, provenance:** `assignTier` accepts only the object `computeConfidence` returned. The result is frozen. **B3 and B4 must keep the original object: never spread, copy, rebuild or serialize a result and pass it back.** A blocked child uses the parent's result with verdict `blocked_by_unrecognized_cue`.
- **C29, keywords:** counted only inside B1's `[tokenStart, tokenEnd)`. A failed quote's number is confidence in the downgraded `missed` result, not in the quote.
- **C28 (Sim, Nov 16). B1 verification alone must not authorize scoring credit.** B3 must address surrounding negation, correction, retraction and repeated quotes before B4 awards credit, and map token ranges to the original text (C13).
- **Required B3/B4 regression (C28):** hand-off "His pressure is not stable and he is resting comfortably in bed with family at the bedside this evening", quote "is stable and he is resting comfortably in bed with family at the bedside this evening". B1: verified, fuzzy, tokens 4 to 19, "not" at token 3. B2 with context `passed` and keyword "stable": `auto_approved`. End to end the item must not earn credit; the B2 test that pins this changes when B3 lands. Second case: "patient is not the patient stablx and resting" against "patient is stable and resting".
- **C16 (open):** plain `cant` and `wont` carry no `not`. **C15:** normalize original text once.
- **C22, C27:** A5 leaves attempts at `not_started`; B4 decides how they are scored. The exact-text retry must never start scoring.
- **C24, C03, C11:** B4 measures its own token bounds and needs a key with a cap. B4 stores confidence without rounding it across a threshold.
- **C19, C20:** no key, hint, feedback or descriptive title reaches the browser before `submitted`.
- **Keyword lists stay unchanged (Sim, Nov 16).** C28 is resolved through B3/B4 integration tests; B2's test for a wrongly `passed` context stays.
- Open for Sim: A5 panel wording, C23, D2-D4, D7-D11, SRS §6.2 Line #11. Hosted `DATABASE_URL` stays on 5432 (C10).
- Commit format `CLAUDE.md` §9 with a blank line after the subject. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks.
- Schedule: the scoring gate is missed; B3 to B5 remain; freeze is Tue Nov 17; B4 needs Sim's decisions. Fallback: "ship dashboard + back-test only; scoring shown as Partial".
- Nothing enforces the C28 regression end to end until B3 and B4 exist. Until then a caller that reports context as `passed` without checking gets `auto_approved` from B2.
- Exact-tie behavior is tested for similarity 0 or 1 with up to 30 keywords; a fuzzy value within about 1e-15 of a threshold is not resolved.
- The provenance check uses a module-level set: a result made by one loaded copy of `lib/confidence.ts` is refused by another copy. It fails closed (an error, no tier).
- A5 is deployed against a hosted database that still holds the old patient id and title; C21 then C20 must run before guests are reopened.

## 7. Dead Ends (Do Not Retry)
- Rounding confidence before choosing a tier (it can promote a value just below 0.92). Checking a result's flags against each other in place of provenance (a copy passes).
- An edge rule in the quote check (reject a fuzzy window with a marker just outside it): three versions failed. Do not rebuild without a rule from Sim.
- Making `normalize` idempotent, or treating plain `cant`/`wont` as negatives without an approved context rule.
- `console.log` in a vitest test is hidden by the default reporter; use `--reporter=verbose`.
- Importing route files in a database test; use `createApi` with the exported options and handlers.
- Editing `docs/03_SRS.md` or `docs/06a_*` (deny list): prepare a patch for Sim.
- A `\u` escape in Edit or Write is stored as the raw character. Never write a commit id before the commit exists.
- Supabase transaction pooler (6543). Do not read `.env.local` or `.env.hosted*`. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket B3 in Plan Mode and wait for my approval."
