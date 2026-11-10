# 09_Readiness_Resolution.md

How the independent readiness review of Nov 3, 2026 was verified and resolved. **This file overrides older text where they differ.**

---

## 1. Result

The review was right. The earlier "ready to start the build" verdict in `08` was too strong.

**Current status:** setup and spikes can start now. Everything here is specified, not runtime-verified. None of it has run as an application. Clinical teaching and submission readiness aren't established.

| Finding | Verified? | How I checked | Resolution |
|---|---|---|---|
| R01 Model settings | **Confirmed, and wider** | Anthropic migration guides | Sampling parameters removed. Also banned forced `tool_choice`, prefill, and thinking budgets on Sonnet 5.5. SDD §7.5 |
| R02 Cross-unit reads | Confirmed | SDD RLS text | Reviews, patients, and chart lines scoped to unit |
| R03 Scenario JSON leak | Confirmed | SDD RLS and schema | New `scenario_secrets`. Hashing relabeled as obfuscation |
| R04 Replay authenticity | Confirmed | `CallEndReq` had no client state | Server call session, validation, honest timing label |
| R05 Negation and interim text | Confirmed | SDD §6.3 | Finalized utterances, negation, correction, echo, hold state |
| R06 False acuity flags, absence | Confirmed | H1 and SDD §7.3 | `urgency_class`; absence capped at `standard_sample` |
| R07 Parent contamination | Confirmed | SDD §7 | Holds pass to children; exactly one result per key item |
| R08 Retry and lifecycle | Confirmed | SDD §5.2, §7, §14 conflict | `scoring_status`, `/rescore`, linked call attempt |
| R09 Policy approval | Confirmed | Function text | Policy-row lock, unique current version |
| R10 Warning inputs | Confirmed | SDD §9 | Typed signals, feed coverage, timezone, persistence |
| R11 Clinical scripts | **Confirmed** | RCP thresholds; own mock policy | Communication-only demo. See §2 |
| R12 Fast track | Confirmed | SDD, F060 | Deferred, off |
| R13 Huddle after editing | Confirmed | SDD §10 | Revalidate at publish; re-review flag |
| R14 Optional review | Confirmed | B6 was Should | Minimal review is now Must |
| R15 Rate limit races | Confirmed | SDD §13 | Atomic reservation, stream ceiling, kill switch |
| R16 Build plan gaps | **Confirmed, and urgent** | `.claude` setup | See §3 |

**Two corrections to the review.** It says `CLAUDE.md` required temperature 0.0, but only the SRS and `05b` did. It also calls Deepgram `keywords` legacy, which matches the docs I reached, and they confirm `keyterm` works on Nova-3 Medical. The rest stands.

The other corrections in its §4 are applied: the `unavailable` state, retrieval identity, deferred reviewer screens, tester erasure, version fields, the 30.0-second rule, banner wording, back-test metrics, benchmark holdouts, FHIR origin, and team wording. Commercial figures were already labeled as assumptions.

---

## 2. Decisions that change what you approved

| Decision | Before | Now | Why |
|---|---|---|---|
| Bed 12 route | Hospitalist correct, Rapid Response alternate | Both accepted, neither graded as clinical truth | NEWS2 is 7, which RCP places at urgent or emergency response, and pressure hits 88 within 10 seconds, meeting the mock policy's RRT rule |
| Dr. Patel's orders | 40 mEq IV potassium, LR bolus, ECG | No drug, dose, or fluid orders | No licensed review, and the mock policies raise real questions |
| After both cues | Vitals improve, green state | Vitals hold, "Help on the way" | Talking doesn't treat a patient |
| Read-back | Repeat orders | Repeat what Dr. Patel asked | Follows from the above |
| Beds 7 and 21 | Orders included | No orders; restricted demonstration | Same reason |
| Build order | Policy, voice, warning | Policy, warning, voice | The warning is the core of Challenge 06, and voice has fallbacks |

This reverses the hospitalist route as a graded answer. The earlier recommendation looked only at the 90 threshold and missed NEWS2 7.

---

## 3. Do this first

The Phase 7 setup could block you:

- `settings.json` denied the constants file that ticket 1.2 must create.
- The Stop hook ran `pnpm tsc` before a project existed, which could stop Claude from finishing a turn.

**Fix:** `.claude/settings.json` now has neither. `.claude/settings.locked.json` has both, and ticket 1.3 swaps it in. Ticket 0.1b adds the missing bootstrap.

---

## 4. New or changed contracts

| Type | Items |
|---|---|
| New requirements | REQ-FUNC-127 to 131, REQ-NONFUNC-043 |
| Now Must | REQ-FUNC-068, 069 |
| Now Deferred | REQ-FUNC-060, REQ-NONFUNC-008 |
| New tables | `scenario_secrets`, `action_reservations`, `incident_feed_status`, `voice_leases`, `content_revisions` (29 total) |
| New routes | `POST /attempts/:id/rescore`, `POST /attempts/:id/call/start` |
| New tests | TS-34 to TS-51 |
| Tickets | 69: added 0.1b, removed C6 |
| New requirement | REQ-FUNC-132 |

---

## 5. Verification after the fixes

| Check | Result |
|---|---|
| Requirements | See §7 for current counts |
| Requirements without a ticket | None |
| Ticket dependencies | All exist |
| Schema on Postgres with pgvector (PGlite) | See §7 |
| Sequential approval tests | One current version; repeat approval is a no-op; old and future versions rejected |
| Reservation test | 61st action rejected |

**Not tested:** real concurrency, since PGlite has one connection. RLS as real user roles. Any provider call, app flow, or browser behavior. The Anthropic overview pages named in the review were blocked here, so I used the official migration guides.

---

## 6. Still open

| Risk | Note |
|---|---|
| No licensed clinical review | Stays communication practice until then |
| Schedule | 69 tickets in about 88 hours, about 76 minutes each |
| Competition terms | Right of first refusal unverified. Portal says Nov 10 and Nov 20; a press release says Nov 15. Use the portal, and ask for clarification |
| Challenge 06 fit | Partial. Compare the other statements at registration |
| Pitch statistics | Keep a primary-source list before publishing |
| FHIR records | Hand-built, structural checks only |
| Student | Invited, not confirmed |

---

## 7. Second recheck, Nov 3

All eight findings were confirmed against the files.

| Finding | Verified? | Resolution |
|---|---|---|
| U01 Pause clock | Confirmed | Wall and active time separated, session bound to the attempt, replay uses the same rule |
| U02 Held vitals | Confirmed | `heldVitals` captured on entry; substates renamed; `END` from all states |
| U03 Negation | Confirmed. `isn't` wouldn't survive normalization | Contractions expand first; retraction rule added. Negation isn't claimed as solved |
| U04 Stream limits | **Confirmed, and worse** | Deepgram's docs say a token only needs to be valid at open, and connections stay open after expiry. Added a lease. N043 now says it isn't a hard limit |
| U05 Tickets and bootstrap | Confirmed | `.env.example` allowed, next step fixed, routes owned, B6 and D9 before integration, D1 after E6 |
| U06 Clinical boundary | Confirmed. "Communication practice only" overstated it | Renamed a restricted technical demonstration. Label added (REQ-FUNC-132) |
| U07 Metadata | Confirmed | `RunMetadata` shape, `content_revisions`, attempt hashes |
| U08 Stale text | Confirmed, including my date error: Nov 13 is a Friday | Active text updated in SDD, 02a, and the tracker |

### Workflow review applied to this repo

The review covers your original blueprint files. These items affected the repo's setup:

| Item | Verified? | Change |
|---|---|---|
| H2 Stop hook | Confirmed in the hooks docs: `stop_hook_active` is real, and exit 2 sends stderr to Claude | Described as feedback. CI is the gate |
| H3 Destructive filter | Confirmed | Moved to a script, documented as limited |
| H4 `/handoff` | Already installed | Added repo state, risks, evidence |
| H5 Evidence | Accepted | Evidence Log and status terms added |
| M1, M2, M5, M6 | Accepted | `docs/WORKFLOW.md`; rules softened to start narrow and widen with evidence |
| M3 Formatter | Confirmed | `format.sh` handles spaces, uses the local Prettier, skips unsupported files, reports failures |
| M4 Agents | **Confirmed, and my error** | `omitClaudeMd` isn't in the subagent docs, and Explore now inherits the main model. Replaced `explorer` with a custom `Explore` on Haiku |
| C1-C5 | Claims are in the blueprint, not this repo | `CLAUDE.md` makes no such promises. Limits noted in `WORKFLOW.md` |

Your blueprint PDF and Markdown files weren't changed.

### Current checks

| Check | Result |
|---|---|
| Requirements | 175 (132 functional, 43 non-functional), no numbering gaps |
| Must requirements | 157, none resting only on an optional ticket |
| Requirements without a ticket | None |
| Ticket dependencies | All exist, and none point forward |
| Schema on PGlite | 29 tables, all with RLS |
| Approval, reservation, and voice lease functions | Passed sequentially |
| Hook scripts | Tested with stubbed inputs, including a filename with spaces |
| Mermaid diagrams | 8 render |

**Still not tested:** real concurrency, RLS as real users, provider calls, hooks inside Claude Code, and any app flow.

---

## 8. Third recheck, Nov 3

The recheck's counts match. Its three findings were confirmed against the files.

| Finding | Verified? | Resolution |
|---|---|---|
| V01 Same-attempt tabs | Confirmed, and my error. My lease test passed the same-attempt case as a renewal, and I still wrote "second tab refused" | Leases now belong to a `recordingId`. Added token and lease request contracts, 60 s heartbeat expiry, matching release, no reopening after close, and a hand-off-to-call rule |
| V02 Echo replay | Confirmed | Logs now carry audio and speech timing. Client and replay share `isEcho`, using only earlier events, with a conservative path for Web Speech |
| V03 Hooks in worktrees | Confirmed. The hooks docs say `CLAUDE_PROJECT_DIR` stays on the original root in a worktree | Hooks now find the active checkout. Tested with a real `git worktree` both ways |

The recheck's implementation notes are in `WORKFLOW.md`.

| Check | Result |
|---|---|
| Requirements | 175, 157 Must, unchanged |
| Lease functions on PGlite (replaced by §9) | Same-attempt tab, different attempt, reconnect, expiry, stale release, close, no reopen: all sequential |
| `isEcho` sample cases | Passed as a standalone script, not in app code |
| Worktree hooks | Main passes and worktree fails blocks; inverse passes. Stubbed compiler, shell level |

Still not tested: real concurrency, Deepgram's timing fields, hooks inside Claude Code, and any app flow.

---

## 9. Fourth recheck, Nov 3

Both findings were confirmed, and the race was reproduced on real PostgreSQL, using local PostgreSQL binaries.

| Finding | Verified? | Resolution |
|---|---|---|
| W01 Closure not durable | Confirmed. A closed ID reopened after replacement. A reconnect could reopen a closed lease in 40 of 300 runs | One row per recording, so closure is permanent. All lease functions share one lock. Recordings are bound to attempt and purpose. `call/end` closes by attempt |
| W02 Untimed late echo | Confirmed | The 2-second window is gone. Web Speech is half-duplex, with recognizer generations. F127 is narrowed to what can be checked. Spike 0.6 decides whether this fallback stays |

| Check | Result |
|---|---|
| Requirements | 175, 157 Must, unchanged |
| Acquire and release race, real PostgreSQL | 0 of 1,000 reopened, against 40 of 300 before the fix |
| Eight tabs at once, real PostgreSQL | One admitted in all 100 runs |
| Lease lifecycle, real PostgreSQL | Tabs, duplicates, reconnect, expiry, stale release, closed IDs, attempt change, and call end all behaved as specified |
| `isEcho` sample cases | 9 passed as a standalone script, not in app code |
| Schema on PGlite | 29 tables, all with RLS |

The lease tests ran only the lease table and functions copied from this SDD. The full schema can't run on that server because it lacks pgvector.

**Still not tested:** Chrome's Web Speech behavior, Deepgram's timing fields, RLS as real users, hooks inside Claude Code, and any app flow.
