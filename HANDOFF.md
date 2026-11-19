# Handoff — Wed Nov 18, 2026, late (frontend session: six UI commits local, not pushed; S4 and S5 left)

## 1. Current Objective
**Phase L5, Submission: Sim's S4 recording, then the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. This session did UI-only work with no ticket, after the feature freeze, on Sim's instruction (screens of REQ-FUNC-010 to 014, 018, 034, 068, 069, 085, 086). S4, S5, B4, B5 and B6 are unticked.

## 2. Repository State
- Branch `main`, HEAD = the handoff commit on top of `4e23a61`. `origin/main` = `c5778eb`. Local is ahead by the B6 commits and this session's commits, **none pushed**. Confirm with `git status -sb`.
- No uncommitted changes. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- Hosted site and hosted database: unchanged this session and not re-read (last state: CHANGELOG 2026-11-18, hosted scoring entries).

## 3. State of Play
- [VERIFIED on `4e23a61`] `pnpm tsc --noEmit` exit 0; `pnpm vitest run --project unit` 947 passed, 24 files; `pnpm build` passed.
- [VERIFIED on `ed65ddd`, local browser, existing guest sessions, 1360 px] Sidebar with the right link marked on `/educator`, `/educator/review`, the drill-down, `/learn` and the chart page; drill-down shows nine incident bars; review queue 2 / 132, filter counts 132, 9, 1, 104, 18, Missed leaves 9 visible; no console errors.
- [VERIFIED on `4e23a61`, local browser] Chart page side by side at 1360, 1150 and 950 px; stacked at 1100 and 610 px; no sideways scroll.
- [VERIFIED on `eafef58`, earlier session] Full `pnpm vitest run`: 1,252 passed. **Database tests were not run this session.**
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] Whether the six UI commits go live before S4 and S5; the S4 recording and link; any push; the portal submission.

## 4. Modified & Key Files
- `app/globals.css` lines 1320-1901: this session's styles, in four commented blocks (sign-in and chart; logo and sidebar; flows and filter; container query at 1864).
- `components/shared/AppSidebar.tsx`, `AppFrame.tsx`, `Logo.tsx`; `app/(learner)/layout.tsx`, `app/(educator)/layout.tsx`: per-role side navigation.
- `components/educator/IncidentChart.tsx`; `AlertDrilldown.tsx` (chart in the Signal B card).
- `components/educator/ReviewQueue.tsx` lines 33-45 and 153-220: filter helpers, header and filter buttons.
- `app/(learner)/learn/scenarios/[id]/page.tsx`, `app/(learner)/learn/page.tsx`, `components/learner/ScenarioList.tsx`, `app/(auth)/login/page.tsx`, `app/error.tsx`, `app/not-found.tsx`, `app/icon.svg`.
- Tests: `tests/unit/incident-chart.test.ts`, `app-sidebar.test.ts`, `review-queue.test.ts`.

## 5. Active Decisions & Constraints
- **Sidebar links are fixed per route group and read no session**; every page still calls `requirePageSession`. No sidebar on `/login`, `/notice`, `/limitations`, 404 or the error page.
- **Current palette kept.** Not taken from either zip: their sidebar, palette, and the drill-down redesign that replaces `lib/warning/display.ts` wording.
- **Review filter is browser-only**: hides items, sends nothing, changes no row; the reviewed count covers the whole queue.
- **Sign-in headline** is "Hand-off practice. Unit early warning." (Sim chose plain wording over "More confident care.").
- **Side by side** needs a page area of 56rem; a window of 1000 to about 1136 px stacks.
- K12 (cue names on the drill-down) is still Sim's decision; the review queue already shows key item labels to guest educators.
- Earlier decisions stand: hosted scoring open for judging, portal answers, huddle sentence, labels (CHANGELOG 2026-11-18). Paid calls, hosted changes, every push and any portal action need Sim's approval for that step. Commit format `CLAUDE.md` §9.

## 6. Risks & Failing Checks
- No failing checks known.
- **Every learner and educator screen differs from the deck screenshots and the approved video script's footage.** Record and re-screenshot after a push, or keep these commits off the live site until after Nov 20.
- The deck, form answers and feature status say 1,252 tests; the count would be 1,263 if the database tests still pass (not run).
- B6 and the six UI commits are undeployed while the submission texts describe B6.
- Not checked: the hand-off editor in the side column ("Start hand-off" not clicked); saving a decision with a filter on; the error page; the narrow layouts beyond measurement.
- A push redeploys production; re-confirm the site before submitting.
- Deadline Fri Nov 20, 10:29 AM Pacific; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- Reading the zips' `.env.local` or `.claude/` files was refused by the permission classifier; extract source folders only.
- The browser pane cannot screenshot `file://` pages; use headless Chrome on a rendered HTML file, or the dev server.
- To view a zip's version live, overlay its changed files on its base commit in the working tree, look, then `git checkout -- .` and `git switch main`. Do not run a second dev server.
- `tsc` right after switching commits reads stale `.next/types`; wait for the dev server to regenerate.
- Earlier dead ends still hold: use `/opt/homebrew/bin/pnpm`; `PROJECT_STATE.md` is over the Read limit; export the deck from a uniquely named PPTX copy.

## 8. Exact Next Step
Sim decides: push the UI commits before recording, or keep them local. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md and @HANDOFF.md. Run `git status -sb` and `pnpm vitest run`. Report the full test count, then wait for my decision on pushing the frontend commits before S4 and S5."
