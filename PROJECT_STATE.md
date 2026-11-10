# ShiftReady Project State & Phase Tracker (`PROJECT_STATE.md`)

**Current Active Phase**: Build Phase 0: Pre-Flight Spec Verification
**Current Active Module**: Setup and day-1 spikes
**Target Tech Stack**: Next.js 16, TypeScript, Supabase + pgvector, Drizzle, XState 5, Claude, Voyage, Deepgram, Vercel
**Last Updated**: Tue Nov 3, 2026, after the Phase 8 audit

**Read `docs/09_Readiness_Resolution.md` first.** **Legend.** Each ticket also owns its own test files. `F025` = REQ-FUNC-025, `N011` = REQ-NONFUNC-011. Ranges include both ends. `SEQ` = sequential, `PAR` = may run in parallel with others in its group. Pri: M, S, or C. Tick a ticket only after its Verify command passes.

---

## Sim-only checklist

| Done | By | Task |
|---|---|---|
| [ ] | Nov 5 | Create Anthropic, Voyage, Deepgram, Supabase, Vercel, and GitHub accounts; set spending caps |
| [ ] | Nov 5 | Read the full Future Health terms, including the right of first refusal |
| [ ] | Nov 8 | Ask the nursing student to join; sign the team agreement |
| [ ] | **Nov 10** | **Register on Hack2skill, solo if needed; confirm formats and deadline time zone** |
| [ ] | Weekly | Stay active on Hack2skill channels and checkpoints; watch Thursday sessions or recordings |
| [ ] | Nov 12 | Watch the NH4H Pitch-A-Thon; review Future Health post-win terms only if selected |
| [ ] | Before reuse | Clean the Google Doc: remove old deadlines, restore MERIT values, replace "FNP" wording. Don't link old Drive docs to judges |
| [ ] | Nov 12-13 | Student reads Bed 12 for language and clarity |
| [ ] | Nov 15-17 | Optional student usability check, per `05a` §7 |
| [ ] | Nov 17-18 | Student records intro, or Sim records it |

## Risk gates

| Date | Check | If failed |
|---|---|---|
| Sat Nov 7 | Deployed shell live | Cut all S and C tickets |
| Tue Nov 10 | Registered | Register solo. This can't slip |
| Wed Nov 11 | Policy refusal works | Fix before voice work |
| Fri Nov 13 | Alert reproduces | Stop other work until it does |
| Sun Nov 15 | Voice call works | Use browser speech or typing; state it in limitations |
| Tue Nov 17 | Feature freeze | Bug fixes only |

---

## Phase Progression Checklist

### [ ] Build Phase 0: Pre-Flight Spec Verification (Nov 3-5) — *Model: `opus` in Plan Mode, one session*

The spec interview is already done through Artifacts 1-6. Each spike writes results to `docs/CHANGELOG.md`. Sim may run that update, since `docs/` is locked for Claude.

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | 0.1 | Create private repo, add `docs/`, `SPEC.md`, `CLAUDE.md`, and this file | N036 | repo root, `docs/` | None | SEQ | `git log --oneline -1` |
| [ ] | 0.1b | Bootstrap: `package.json`, pnpm, `tsx`, TypeScript, `.env.example`, `.gitignore` | N036 | root config | 0.1 | SEQ | `pnpm tsc --version` |
| [ ] | 0.2 | Spike: model IDs, SDK, banned settings, structured output, then pin versions | F025 | `spikes/claude.ts` | 0.1b | PAR-S | `pnpm tsx spikes/claude.ts` |
| [ ] | 0.3 | Spike: citations and structured output, with offsets | F058, F059 | `spikes/citations.ts` | 0.2 | SEQ | `pnpm tsx spikes/citations.ts` |
| [ ] | 0.4 | Spike: Deepgram short-lived token, 60 s stream, term boost, same-attempt tabs, repeated tokens, crash, stream past ceiling, audio timing on finalized results | F049, N043 | `spikes/deepgram/` | 0.1b | PAR-S | Manual Chrome run, logged |
| [ ] | 0.5 | Spike: Voyage 1024-dimension query and document embeddings | F056 | `spikes/voyage.ts` | 0.1b | PAR-S | `pnpm tsx spikes/voyage.ts` |
| [ ] | 0.6 | Spike: browser speech synthesis start time, plus Web Speech abort, late callbacks by generation, cancelled and interrupted speech | F122, F127, N003 | `spikes/tts.html` | 0.1b | PAR-S | Manual Chrome run, logged |
| [ ] | 0.7 | Spike: Synthea base bundle, Vercel plan terms and SSE | N033 | `spikes/synthea/`, `spikes/sse/` | 0.1b | PAR-S | Results logged |

### [ ] Build Phase 1: Scaffolding & Setup (Nov 5-7) — *Model: `opusplan`, fresh chat per layer*

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | 1.1 | Scaffold app; lint, Prettier, Vitest, Playwright, CI with secret and bundle scan | N024, N036 | root config, `.github/` | 0.2 | SEQ | `pnpm lint && pnpm tsc --noEmit` |
| [ ] | 1.2 | Add `constants.ts` and lock test from SRS §3 | N037 | `lib/config/`, `tests/unit/constants.lock.test.ts` | 1.1 | SEQ | `pnpm vitest run tests/unit/constants.lock.test.ts` |
| [ ] | 1.3 | Copy `.claude/settings.locked.json` over `settings.json` to turn on the Stop hook and constant lock; add Context7, TypeScript LSP plugin, `.worktreeinclude`, and `.gitignore` entries for `.claude/worktrees/` and `CLAUDE.local.md`; confirm constant lock | N036 | `.claude/`, `.worktreeinclude`, `.gitignore` | 1.2 | SEQ | Try an edit to `constants.ts`; it's denied. `/context` shows Context7 and LSP |
| [ ] | 1.4 | Database: 29 tables and functions from SDD §12 | F017, F072, N036 | `db/` | 1.3 | SEQ | `pnpm vitest run tests/db/schema.test.ts` |
| [ ] | 1.5 | RLS, audit trigger, and role tests | F002, F003, F004, F114, N025 | `db/rls.sql`, `tests/db/` | 1.4 | SEQ | `pnpm vitest run tests/db/rls.test.ts` |
| [ ] | 1.6 | Auth, role guard, notice acceptance | F001, F008 | `lib/auth.ts`, `app/(auth)/`, `app/api/notice/` | 1.5 | SEQ | `pnpm vitest run tests/unit/auth.test.ts` |
| [ ] | 1.7 | API wrapper, errors, audit with run metadata, rate limit, AI clients, mock-content label | F113, F115, F132, N026, N028, N029 | `lib/audit.ts`, `lib/rate-limit.ts`, `lib/ai/`, `lib/api.ts` | 1.6 | SEQ | `pnpm vitest run tests/unit/api.test.ts` |
| [ ] | 1.8 | Layout, banners, limitations, health, keep-alive | F007, F009, F116, N023, N033, N040, N041, N042 | `app/layout.tsx`, `app/limitations/`, `app/api/health/`, `components/shared/`, `.github/` | 1.7 | SEQ | `pnpm vitest run tests/unit/shell.test.tsx` |
| [ ] | 1.9 | Deploy shell; set environment variables and caps | N039 | Vercel, Supabase | 1.8 | SEQ | Log in on the live URL |

### [ ] Build Phase 2: Core Feature Implementation (Nov 7-16) — *Model: `sonnet`, `opusplan` where noted, 1 chat per module*

B1-B5 and C1-C4 share no files, so they may run in parallel in two worktrees, as group PAR-BC. Module E starts after Module B's verdict types are committed.

#### 2.A Chart and attempts (Nov 7-8) — SEQ

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | A1 | Import FHIR bundles, write Bed 12 lines | F013, F017, N022 | `scripts/synthea-to-chart.ts`, `content/` | 1.9 | SEQ | `pnpm vitest run tests/unit/chart-import.test.ts` |
| [ ] | A2 | Seed units, users, Bed 12 scenarios, keys H and C | F005, F010, F117 | `scripts/seed.ts`, `content/scenarios/` | A1 | SEQ | `pnpm seed && pnpm vitest run tests/db/seed.test.ts` |
| [ ] | A3 | Scenario list and chart view | F011, F012, F014 | `app/(learner)/learn/`, `app/api/scenarios/`, `components/chart/` | A2 | SEQ | `pnpm playwright test tests/e2e/chart.spec.ts` |
| [ ] | A4 | Normalization | F022, F051 | `lib/normalize.ts` | 1.7 | SEQ | `pnpm vitest run tests/unit/normalize.test.ts` |
| [ ] | A5 | Attempt routes, transcript editor, typed input, lock | F018, F019, F020, F021, F023, F024, F037 | `app/api/attempts/`, `components/handoff/` | A3, A4 | SEQ | `pnpm vitest run tests/unit/attempts.test.ts` |

#### 2.B Cognitive scoring (Nov 8-9) — *`opusplan`*

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | B1 | Two-step quote check | F031, F032, F131 | `lib/scoring/quotes.ts` | A4 | PAR-BC | `pnpm vitest run tests/unit/quotes.test.ts` |
| [ ] | B2 | Confidence, absence check, tiers | F033, F066 | `lib/confidence.ts` | B1 | PAR-BC | `pnpm vitest run tests/unit/confidence.test.ts` |
| [ ] | B3 | Causal rules and acuity inversion | F028, F029, F030, F131 | `lib/scoring/causal.ts` | B1 | PAR-BC | `pnpm vitest run tests/unit/causal.test.ts` |
| [ ] | B4 | Score route, prompt, storage, retry | F025, F026, F027, F129, N005 | `lib/scoring.ts`, `prompts/handoff-score.v2.md`, `app/api/attempts/[id]/submit/`, `app/api/attempts/[id]/rescore/` | B2, B3 | PAR-BC | `pnpm vitest run tests/unit/score-route.test.ts` |
| [ ] | B5 | Results page and hidden priority items | F034, F035, F036, F067 | `app/(learner)/learn/attempts/`, `app/api/attempts/[id]/results/`, `components/results/` | B4 | PAR-BC | `pnpm playwright test tests/e2e/results.spec.ts` |
| [ ] | B6 | Minimal educator review queue and resolution | F068, F069 | `app/(educator)/educator/review/`, `app/api/educator/reviews/` | B5 | SEQ | `pnpm playwright test tests/e2e/review.spec.ts` |

#### 2.C Policy Q&A (Nov 9-11)

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | C1 | Policy files, import, chunking, approval route | F063, F064 | `content/policies/`, `scripts/import-policies.ts`, `app/api/educator/approve/` | 1.9 | PAR-BC | `pnpm vitest run tests/unit/import-policies.test.ts` |
| [ ] | C2 | Retrieval, RRF, silence gate | F055, F056, F057, N006 | `lib/retrieval.ts` | C1 | PAR-BC | `pnpm vitest run tests/db/retrieval.test.ts` |
| [ ] | C3 | Pass 1, Pass 2, fail closed | F058, F059, F065, N007, N015 | `lib/policy-answer.ts`, `prompts/policy-answer.v1.md`, `prompts/support-check.v1.md`, `app/api/policy/` | C2 | PAR-BC | `pnpm vitest run tests/unit/policy-answer.test.ts` |
| [ ] | C4 | Ask page, Audit Chip, UI states | F054, F061, F062 | `app/(learner)/policy/`, `components/policy/`, link from `app/(learner)/learn/scenarios/` | C3 | PAR-BC | `pnpm playwright test tests/e2e/policy.spec.ts` |
| [ ] | C5 | Golden sets and eval script | F108, F109, F110, F111, N011, N012, N013, N014 | `eval/`, `scripts/eval.ts` | C3, B4 | SEQ | `pnpm eval` |

#### 2.E Early warning and huddle (Nov 11-13, before 2.D) — *`opusplan` for E2*

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | E1 | Incident generator and seed | F070, F071, F073, F074 | `scripts/incidents.ts`, `content/` | A2 | SEQ | `pnpm vitest run tests/unit/incidents.test.ts` |
| [ ] | E2 | `evaluateUnitWarning` | F075, F076, F077, F078, F079, F080, F081, F082, F083, F091, N009 | `lib/warning/evaluate.ts` | B4 | SEQ | `pnpm vitest run tests/unit/warning.test.ts` |
| [ ] | E3 | Display layer and suppression | F087, F088, F089, N016, N017, N018, N030 | `lib/warning/display.ts` | E2 | SEQ | `pnpm vitest run tests/unit/warning-display.test.ts` |
| [ ] | E4 | Loader, `DEMO_AS_OF`, warning APIs | F125 | `lib/warning/load.ts`, `app/api/educator/unit-warnings/` | E3, E1 | SEQ | `pnpm vitest run tests/db/warning-load.test.ts` |
| [ ] | E5 | Dashboard, banner, drill-down | F084, F085, F086, F090 | `app/(educator)/educator/`, `components/educator/` | E4 | SEQ | `pnpm playwright test tests/e2e/dashboard.spec.ts` |
| [ ] | E6 | Huddle generate, edit, approve | F093, F094, F095, F096, F097, F098, F099, F128 | `lib/huddle.ts`, `prompts/huddle-generator.v1.md`, `app/api/educator/huddle*/`, `components/educator/HuddleEditor.tsx`, `components/learner/PublishedHuddle.tsx`, `app/(learner)/learn/page.tsx` | E5, C3 | SEQ | `pnpm playwright test tests/e2e/huddle.spec.ts` |
| [ ] | E7 | Metrics strip (S) | F092 | `components/educator/MetricsStrip.tsx` | E5 | SEQ | `pnpm playwright test tests/e2e/dashboard.spec.ts` |

#### 2.D Voice escalation (Nov 13-16, after 2.E) — *`opusplan` for D1-D4*

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | D1 | Vitals and NEWS2 | F045 | `lib/escalation/vitals.ts`, `lib/escalation/news2.ts` | E6 | SEQ | `pnpm vitest run tests/unit/news2.test.ts` |
| [ ] | D2 | State machine, active clock, held vitals | F040, F042, F043, F044, F130, N021 | `lib/escalation/machine.ts` | D1 | SEQ | `pnpm vitest run tests/unit/machine.test.ts` |
| [ ] | D3 | Hashed cue matcher | F041, F124, F127 | `lib/escalation/cues.ts`, `app/api/attempts/route.ts` | A4, D2 | SEQ | `pnpm vitest run tests/unit/cues.test.ts` |
| [ ] | D4 | Server replay with echo filter, and call end | F053, F123, F127, F130 | `lib/escalation/replay.ts`, `app/api/attempts/[id]/call/start/`, `app/api/attempts/[id]/call/end/` | D3 | SEQ | `pnpm vitest run tests/unit/replay.test.ts` |
| [ ] | D5 | Route picker and rule check | F038, F039 | `lib/rules.ts`, `app/api/attempts/[id]/decision/`, `components/call/RoutePicker.tsx` | C1, A2 | SEQ | `pnpm vitest run tests/unit/rules.test.ts` |
| [ ] | D6 | Token and lease routes, recording lease, Deepgram stream, fallbacks, voice input on the hand-off screen | F049, F050, N001, N035, N043 | `lib/ai/deepgram.ts`, `app/api/voice/`, `components/handoff/VoiceRecorder.tsx` | 0.4 | SEQ | `pnpm vitest run tests/unit/voice-fallback.test.ts` |
| [ ] | D7 | Call screen, ticker, alarm, live regions | F047, F048, N004, N032 | `components/call/`, `app/(learner)/learn/attempts/[id]/call/` | D3, D5, D6 | SEQ | `pnpm playwright test tests/e2e/call.spec.ts` |
| [ ] | D8 | Dr. Patel lines, SSE, speech, number check | F046, F122, N003 | `app/api/attempts/[id]/call/`, `prompts/oncall-persona.v1.md` | D7 | SEQ | `pnpm vitest run tests/unit/patel.test.ts` |
| [ ] | D9 | Call key scoring C1-C3 and call results | F126 | `lib/scoring.ts`, `app/api/attempts/[id]/call/end/` | B4, D4 | SEQ | `pnpm vitest run tests/unit/call-score.test.ts` |
| [ ] | D10 | Read-back scoring C4 (S) | F052 | `lib/scoring.ts` | D8, D9 | SEQ | `pnpm vitest run tests/unit/readback.test.ts` |

#### 2.F Back-test (Nov 16-17)

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | G1 | Timeline generator with hidden truth | F100, F101, F103 | `scripts/backtest/generate.ts` | E2 | SEQ | `pnpm vitest run tests/unit/backtest-generate.test.ts` |
| [ ] | G2 | Week replay and missing-data modes | F102, F104, N020 | `scripts/backtest/replay.ts` | G1 | SEQ | `pnpm vitest run tests/unit/backtest-replay.test.ts` |
| [ ] | G3 | Report and saved run | F105, F106, F107, N010, N019 | `scripts/backtest.ts` | G2 | SEQ | `pnpm backtest --seed 2026` |

### [ ] Build Phase 3: MVP Integration & First Working Build (Nov 16-17) — *Model: `sonnet`*

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | 3.1 | Full demo seed with judge logins, including §7 of `06a` | F005, F117 | `scripts/seed.ts` | E6, D8, D9, C4, B6 | SEQ | `pnpm seed`, then TS-21 and TS-22 |
| [ ] | 3.2 | End-to-end loop: TS-01 to TS-51, except S and C items not built | N034 | `tests/e2e/` | 3.1 | SEQ | `pnpm playwright test` twice |
| [ ] | 3.3 | Tester accounts and sign-off table screen (S) | F006, F119 | `scripts/`, `app/(educator)/` | 3.1 | PAR-3 | `pnpm vitest run tests/db/testers.test.ts` |
| [ ] | 3.4 | `DEMO_MODE` replay with label (S) | F118 | `lib/ai/` | 3.2 | PAR-3 | `pnpm playwright test tests/e2e/demo-mode.spec.ts` |
| [ ] | 3.5 | Bed 7 scenario, restricted demonstration (S) | F015 | `content/scenarios/`, `lib/escalation/` | 3.2 | SEQ | TS-28 |
| [ ] | 3.6 | Bed 21 scenario, restricted demonstration (C) | F016 | `content/scenarios/` | 3.5 | SEQ | TS-29 |

### [ ] Build Phase 4: Critical & High Bug Fixing (Nov 17-18) — *Model: `sonnet` + `/advisor opus`*

Feature freeze applies. Every fix starts with a failing test.

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | 4.1 | Permission boundaries: TS-25, TS-26, TS-40, TS-41 | N025 | Failing file only | 3.2 | SEQ | `pnpm vitest run tests/db/rls.test.ts` |
| [ ] | 4.2 | Provider failures: TS-13, TS-20 | N015, N035 | Failing file only | 3.2 | SEQ | `pnpm vitest run tests/unit/failures.test.ts` |
| [ ] | 4.3 | Adversarial prompts and injected text: TS-19 | N029 | Failing file only | 3.2 | SEQ | `pnpm eval` |
| [ ] | 4.4 | Latency and word-error run; report real numbers | N001, N002, N003, N005, N006, N007, N038 | `scripts/eval.ts` | 3.2 | SEQ | `pnpm eval --latency` |

### [ ] Build Phase 5: Final Stability Polish (Nov 18-20) — *Model: `sonnet` / `haiku`*

| Done | ID | Ticket | Reqs | File boundary | Deps | Run | Verify |
|---|---|---|---|---|---|---|---|
| [ ] | 5.1 | Empty, loading, error states; keyboard and contrast pass | N031 | Failing UI only | 4.1 | PAR-5 | `pnpm playwright test` |
| [ ] | 5.2 | `/code-review high` against spec, then `/security-review` | N024, N028 | Findings only | 4.2 | SEQ | Findings fixed or logged |
| [ ] | 5.3 | Tag features Built, Partial, or Planned; run `05b` §11 and §10 | N022, N027, N041 | `docs/` by Sim | 5.2 | SEQ | Attestation checks pass |
| [ ] | 5.4 | Build technical document, deck, and back-test appendix | N042 | `submission/` | 5.3 | SEQ | `06b` §6 list complete |
| [ ] | 5.5 | Record 3-minute video with captions, using real numbers | N041 | `submission/` | 5.4 | SEQ | No `[RESULT` left |
| [ ] | 5.6 | Re-test live URL, submit early, save confirmation | None | Portal | 5.5 | SEQ | Confirmation saved |

### Deferred past Nov 20

| ID | Item | Reqs |
|---|---|---|
| D-1 | Licensed reviewer kappa | F112 |
| D-2 | SMART on FHIR | F120 |
| D-3 | Weekly digest | F121 |
| D-4 | Fast track, off until an extractive check exists | F060, N008 |
| D-5 | Clinical reviewer screens. The role and sign-off table exist; content access doesn't | F119 notes |

---

## Evidence Log

Add a row before ticking a ticket. See `docs/WORKFLOW.md`.

| Ticket | Commit | Command | Result | Open failures |
|---|---|---|---|---|

## Latest Session Handoff Summary
* **Last Completed Step**: Specs, scenarios, and control files finished (Artifacts 1-7).
* **Exact Next Step**: Do ticket 0.1, then 0.1b, then run spikes 0.2-0.7 in Plan Mode. Opening prompt: "Read @PROJECT_STATE.md and @SPEC.md, verify git status, and execute the Exact Next Step."
* **Known Blockers / Dead Ends**: No licensed reviewer. Student not yet confirmed. Not registered on Hack2skill yet.
