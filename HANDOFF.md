# Handoff — Mon Nov 16, 2026 (B3 closed and pushed; B4 planning next)

## 1. Current Objective
**B4**, score route, `prompts/handoff-score.v2.md`, storage, one retry, audit row (REQ-FUNC-025 to 027, 129, REQ-NONFUNC-005; `lib/scoring.ts`, `prompts/`, `app/api/attempts/[id]/submit/`; depends on B2, B3, A5, all done). Verify: `pnpm vitest run tests/unit/score-route.test.ts`. Contract: SDD §7, §7.5, §14, C22, C24, C27, C28, C29, C30. L3 order: B4 → B5. **Feature freeze is Tue Nov 17.**

## 2. Repository State
- Branch `main`. B3 code: `3a5bf16`, `bf8d7b9`, `bc3bad0`; then records `3547a40`. **Pushed on Nov 16** (`f609c97..3547a40`); HEAD is the push record after it. Confirm with `git status -sb`.
- No uncommitted project changes. Untracked: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Git-ignored, secret: `.env.local`, `.env.hosted`.
- Live site `https://shiftready-mauve.vercel.app` deploys from `main` and now holds A5, B1, B2 and B3 (B2 and B3 are called by no route). **That deploy was not checked.** Hosted guest creation 0 and 0; kill switch on; no Anthropic key.
- Hosted database: still `synthea-bed12` and the old title (C21, C20). Local database: seeded, `synthetic-bed12`, guest limits open.

## 3. State of Play
- [VERIFIED] `pnpm tsc --noEmit`: exit 0, on `bc3bad0`.
- [VERIFIED] `pnpm vitest run`: 1,056 passed, 26 files, on `bc3bad0`. `pnpm vitest run tests/unit/causal.test.ts`: 118 passed.
- [VERIFIED] `pnpm build`: passed, same 14 routes, on `bc3bad0`.
- [VERIFIED] Each work bound at its boundary: exhaustion gives `priority_review` and no offsets, never a mapping or a `passed` context; verdict and evidence kept.
- [VERIFIED] Both C28 cases end `priority_review` through B1, B3 and B2, verdict and evidence kept, counted as under review.
- [VERIFIED] Timing, three runs: 251 to 283 ms for B1, B3 and B2 on a 4,000-character hand-off with repeats and long quotes. Measured, not a guaranteed maximum.
- [VERIFIED] Subagent spec review of B3 (by reading): one defect fixed with a test (an ellipsis ended the sentence). Not repeated after the fixes; none on `bf8d7b9` or `bc3bad0`.
- [PARTIAL] C28: mitigated by review holds, with known gaps (C30). Contextual meaning is not solved.
- [BLOCKED] Scoring. The Nov 16 gate is **missed**: B4 is open, no Anthropic key. A5, B1, B2, B3 are separate results.
- [BLOCKED] Public access: D2, D3, D10, the hosted C21 then C20 steps, then Sim reopens guests. Model calls: D7-D9 and a key with a cap.

## 4. Modified & Key Files
- `lib/scoring/causal.ts` (B3, whole file): `resolveHandoffItems`, `createSpanMapper`, `splitSentences`, `createContextChecker`, `flagAcuityInversion`, `summarizeCoverage`, `CausalInputError`; types `CausalKeyItem`, `CausalModelItem`, `ResolvedItem`, `ResolvedHandoff`, `Coverage`, `ContextReason`.
- `tests/unit/causal.test.ts`: known gaps are tests named "KNOWN GAP"; expected false holds are named "EXPECTED FALSE HOLD".
- `lib/confidence.ts` (B2), `lib/scoring/quotes.ts` (B1), `lib/normalize.ts` (A4), `lib/config/constants.ts` (locked): unchanged.
- `lib/attempts.ts` (A5): B4 extends `submitAttemptHandler`. `lib/audit.ts`: `runModelAction`, the only path to a provider.

## 5. Active Decisions & Constraints
- **B4 calls `resolveHandoffItems` once, in the request that scores,** with the submitted text and the model items as returned (`keyItemId`, `verdict`, `evidence`, `certainty`), and key items as `{ id, parentId, urgencyClass, ncjmmStep, critical, keywords }` from `scoring_key_items`. It stores the outputs. It does not call B1 or B2 itself and never rebuilds a confidence object (C29).
- **A hold never changes a verdict or erases evidence.** B4 stores `needs_review` and `triage_tier` as returned. An item with `needsReview` counts only as under review; B4 maps `Coverage` (five exclusive categories plus `criticalGaps`) onto SDD §5.2 `SubmitRes.coverage` and `underReviewCount`, and that mapping is B4's to state.
- **`context = 'not_checked'` on a verified quote means review was forced,** not that the item is fine. Only `passed` items can be `auto_approved`.
- **`CausalInputError`** (not exactly one result per key item, unknown id) is B4's retry trigger (SDD §7.5).
- **C28 regression must be repeated on B4's stored rows.** Strings in C28 and in `tests/unit/causal.test.ts`.
- **Offsets are UTF-16, start inclusive, end exclusive** (`evidenceCharStart` → `feedback_items.evidence_char_start`; there is no end column, so B5 derives the end or B4 asks Sim).
- **`analysisOmitted` is a model-reported omission without a review hold (Sim, Nov 16), not a verified fact:** model-missed `analyze_cues` child, not under review, parent covered or partial and not under review. A failed quote or a held child or parent is unresolved; the review reasons carry it.
- **Approved by Sim (C30):** same-sentence retraction, dots as a pause, blocked descendants, acuity participants, under review before blocked. **The four work bounds are approved as documented demo work limits** (3, 4, 400, 8; engineering defaults, not spec requirements or validated linguistic limits). Their exhaustion behavior must be preserved: force review, no offsets, verdict and evidence kept, out of credited coverage and acuity inversion. **Awaiting Sim:** the acuity rule against SBAR order (a strict S-B-A-R hand-off is flagged). Nothing in `content/` was tuned.
- **C16:** mitigated through review only. **C15:** normalize original text once; B3 normalizes only substrings of the submitted text.
- **C22, C27:** A5 leaves attempts at `not_started`; B4 decides how they are scored. The exact-text retry must never start scoring.
- **C24, C03, C11:** B4 measures its own token bounds and needs a key with a cap. Confidence is stored without rounding across a threshold.
- **C19, C20:** no key, hint, feedback or descriptive title reaches the browser before `submitted`.
- Open for Sim: A5 panel wording, C23, D2-D4, D7-D11, SRS §6.2 Line #11. Hosted `DATABASE_URL` stays on 5432 (C10).
- Commit format `CLAUDE.md` §9 with a blank line after the subject. Never `git add -A`. Ask Sim before every push.

## 6. Risks & Failing Checks
- No failing checks.
- Schedule: the scoring gate is missed; B4 and B5 remain; freeze is Tue Nov 17; B4 needs Sim's decisions and a key. Fallback: "ship dashboard + back-test only; scoring shown as Partial".
- Known gaps in the context check (C30): abbreviations, "!", "?" or a line break mid-sentence, a repeated fuzzy quote, negation outside the 15 words.
- False holds are expected (C30), and with B6 possibly cut nothing resolves a held item.
- `mapping_ambiguous` and `context_error` are guards no test reaches.
- A held item may have `evidenceCharStart = null` (unmapped, or a work bound reached) while its evidence text is kept: B4 stores null and B5 must show the quote without a position.
- The review's findings were by reading; it was not repeated after the fixes.
- A5 is deployed against a hosted database that still holds the old patient id and title; C21 then C20 must run before guests are reopened.

## 7. Dead Ends (Do Not Retry)
- A fixed search window for span cuts: a long number phrase was unmapped and a punctuation run gave a loose span. The window widens now.
- Accepting a span because its own text normalizes to the quote's tokens: it does not show which occurrence it is. The prefix and suffix must match too.
- Treating "..." as a sentence end ("He is not... stable" passed).
- Rounding confidence before choosing a tier. Checking a result's flags against each other in place of provenance.
- An edge rule in the quote check (B1): three versions failed. Do not rebuild without a rule from Sim.
- Making `normalize` idempotent, or expanding plain `cant`/`wont`.
- `console.log` in a vitest test is hidden by the default reporter; use `--reporter=verbose`.
- Importing route files in a database test; use `createApi` with the exported options and handlers.
- Editing `docs/03_SRS.md` or `docs/06a_*` (deny list): prepare a patch for Sim.
- A `\u` escape in Edit or Write is stored as the raw character; build such characters with `String.fromCodePoint`. Never write a commit id before the commit exists.
- Supabase transaction pooler (6543). Do not read `.env.local` or `.env.hosted*`. Use `/opt/homebrew/bin/pnpm`.

## 8. Exact Next Step
In a fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md, @docs/CHANGELOG.md and @HANDOFF.md. Verify git status and run `pnpm vitest run`. Then plan ticket B4 in Plan Mode and wait for my approval."
