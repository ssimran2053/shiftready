# Handoff — Wed Nov 18, 2026, night (E6 and B6 are live; S4 and S5 left)

## 1. Current Objective
**Phase L5, Submission: Sim's S4 recording on the live build, then the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. This session built ticket **E6** (educator huddle; REQ-FUNC-093 to 099, 128, 132) and took E6 and B6 (REQ-FUNC-068, 069) live. S1, S2, S3 and E6 are ticked. S4, S5, B4, B5 and B6 are unticked.

## 2. Repository State
- Branch `main`. Pushed through `39d250f`; HEAD is the handoff commit on top, **local only** (a push redeploys production). Confirm with `git status -sb`.
- No uncommitted changes. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json` (now has a second entry, `shiftready-start-3100`). Never read: `.env.local`, `.env.hosted`.
- Hosted database: migration 0004 applied 2026-11-19 04:24 UTC; one private huddle and one review decision from the check; spend about $0.031 of $5.

## 3. State of Play
- [VERIFIED on `76bd8f3`] `pnpm tsc --noEmit` exit 0; `pnpm vitest run` 1,332 passed, 38 files; `pnpm build` exit 0.
- [VERIFIED on hosted build `7b5f5af`, browser, existing guest sessions] Notice `typed-4`; "Review evidence and draft huddle"; review queue 132 items, one decision saved; one "Draft huddle" through the route (105 words, $0.009512); save, confirm, "Approved · private to you."; `/learn` shows none.
- [VERIFIED on `76bd8f3`, local `next start` on `127.0.0.1:3100`, test sessions] Non-guest "Approve & publish to unit"; learner `/learn` shows a real 64-word huddle with no answers; "Policy updated: needs re-review", Revise, re-approve (fake content, `7b5f5af`).
- [VERIFIED after the push of `39d250f`] Live `/api/health` ok; the hosted huddle still loads.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] S4 recording and link; S5 portal submission.

## 4. Modified & Key Files
- `lib/huddle.ts`: policies 75-180; cue mapping 181-259; request 260-360; output checks 361-454; stored record and reads 455-659; generate 660-869; edit, approve, revise 870-970; routes 971-1051.
- `lib/huddle-shared.ts`: types and wording for the browser.
- `content/policies/*.md` (six, verbatim from `06a` §5) and `cue-policy-map.json` (five links Sim reviewed).
- `prompts/huddle-generator.v2.md` (in use; v1 kept).
- `db/migrations/0004_guest_huddle_cleanup.sql`; `next.config.ts` (policy file tracing).
- `app/api/educator/huddle-generate/`, `huddles/[id]/` (`route.ts`, `approve/`, `revise/`).
- `components/educator/HuddleEditor.tsx`, `HuddleList.tsx`; `components/learner/UnitHuddles.tsx`; `app/globals.css` 1903-2041.
- `lib/auth.ts` (notice `typed-4`); `app/limitations/page.tsx`.
- `submission/*` (huddle is Partial; deck rebuilt, 662,633 bytes).
- Tests: `tests/unit/huddle.test.ts`, `huddle-editor.test.ts`, `tests/db/huddle.test.ts`.

## 5. Active Decisions & Constraints
- **Policy text comes from files and a hand-reviewed mapping**, not tables. H5 has no link, so a huddle about H5 alone is refused.
- **A guest's huddle is private**; publishing to learners needs a non-guest educator, which the demo has no sign-in for.
- **Approval is code checks plus the educator's recorded confirmation.** No model support check; `policy_version_ids` stays empty (K14).
- **Prompt v2 asks for 95 words; the code limit stays 110** (locked). With v1, 1 of 3 real drafts was rejected as too long.
- Bounds: 6,000 input, 1,500 output, one attempt. Huddle drafts share the hosted scoring budget (daily $2, total $5).
- `lib/scoring.ts` is pinned by B4: import from it, never edit it.
- Paid calls, hosted changes, every push and any portal action need Sim's approval for that step. Commit format `CLAUDE.md` §9.

## 6. Risks & Failing Checks
- No failing checks known.
- **Prompt v2 has not run on the hosted site**; the next hosted "Draft huddle" is its first. One v2 sample exists (64 words, local).
- A rejected draft shows "Something went wrong. Try again later." and still costs about $0.01.
- Guest sign-up was not re-tested on the new build (existing sessions were used).
- A stale approved huddle shows "Approved · published to the unit." beside the re-review flag; nothing says learners no longer see it.
- A reseed that changes warning evidence stops while a huddle points at the snapshot (K07); one huddle exists on hosted and one locally.
- Deck slide 9 says cues appear as numbers; a huddle's script names the cue to its educator.
- Deadline Fri Nov 20, 10:29 AM Pacific; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- `new URL(..., import.meta.url)` for files read during a page render fails under `next start`; locate them from `process.cwd()`.
- A directory URL does not build under Turbopack.
- Chaining `build | grep && git commit` hides a failed build; check the exit code.
- The fake provider is refused under `next start`; local browser checks of generation need a script that injects it, or a real call.
- Do not run a second dev server; use the `shiftready-start-3100` entry (built app) and `127.0.0.1` for separate cookies.
- A scratch script cannot import `postgres` directly; import `lib/db.ts`.
- Earlier dead ends still hold: `/opt/homebrew/bin/pnpm`; `PROJECT_STATE.md` is over the Read limit; export the deck from a uniquely named PPTX copy.

## 8. Exact Next Step
Sim records S4 on the live build. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md and @HANDOFF.md. Run `git status -sb` and `pnpm vitest run`. Report the test count and the unpushed commits, then wait for my S4 video link before preparing S5."
