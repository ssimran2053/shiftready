# Handoff — Thu Nov 19, 2026, about 7:45 PM Pacific (submitted on the portal)

## 1. Current Objective
**Phase L5, Submission: submitted.** Sim submitted the portal form on Nov 19 at about 7:40 PM Pacific; the saved form was read back and two screenshots are in `submission/` (CHANGELOG 2026-11-19, S5). The form can be resubmitted until **Fri Nov 20, 2026, 10:29 AM Pacific**. S1, S2, S3, S5 and E6 are ticked. S4 has its video and link but is not ticked until Sim confirms the captions against the audio. B4, B5 and B6 are unticked.

## 2. Repository State
- Branch `main`, pushed through the commit that carries this handoff; confirm with `git status -sb`.
- Production: `1132c40` (named cues) was checked on the live site. `3f80618` (login error address) is live: Vercel reported the deployment of `f0ed798` complete, and `/login?error=guest_limit` showed the new message and cleared its address (Nov 19, about 7:35 PM).
- Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- Hosted database: migrations 0001 to 0006; scoring open (daily $2, total $5). **`guest_creates_per_addr_per_hour` is 30, raised from 10 by Sim on Nov 19 for the recording; decide whether to restore 10.** New on Nov 19: several guest profiles, one scored hand-off, one approved private huddle, one review decision.
- Local database: kill switch on, budgets 0, not changed on Nov 19. Two new local guest educators from browser checks.

## 3. State of Play
- [VERIFIED on `3f80618`] `pnpm tsc --noEmit` exit 0; `pnpm test` 1,417 passed, 42 files; `pnpm build` passed.
- [VERIFIED on the live site, `1132c40`] The evidence page names six cues, three with "Depends on"; no console errors.
- [VERIFIED] Video: `https://youtu.be/uPHFjbYAt80`, Unlisted, plays signed out, 173.1 s (2:53). Title and description set.
- [VERIFIED by page compare] Deck: 16 pages, 663,888 bytes; pages 3, 7 and 9 changed on Nov 19; approved by Sim.
- [VERIFIED by script] Form answers: summary 1,992 of 2,000; built 1,486 of 1,500; video link filled in.
- [VERIFIED] Portal: the reloaded form holds all ten answers, with the "None" conflict box ticked.
- [BLOCKED on Sim] Confirm the captions against the audio (then S4 can be ticked); decide the guest limit (30 or back to 10).

## 4. Modified & Key Files (Nov 19)
- `lib/warning/load.ts` (`readWarningDetail`, `cueNames`), `components/educator/AlertDrilldown.tsx`, `components/educator/labels.ts`: named cues (K12).
- `components/auth/ClearLoginError.tsx`, `app/(auth)/login/page.tsx`: the error leaves the login address after load; message points to demo accounts.
- Tests: `tests/unit/warning.test.ts`, `tests/unit/educator-dashboard.test.ts`, `tests/unit/account-rules.test.ts`, `tests/db/warning-load.test.ts`.
- `submission/video-script.md` section 0 (the video as recorded), `submission/feature-status.md` section 2.1 (third live result), `submission/form-answers.md`, `submission/deck-content.md`, `submission/build-deck.py`, the deck files.
- `docs/KNOWN_ISSUES.md`: K12 closed; R08, R09, K07 added; R06 updated.

## 5. Active Decisions & Constraints
- **Reviewer's four findings are deferred until after Nov 20** (R08 timestamp tie, R06 episode count, R09 latency, K07 rejected output). Tie rule agreed: latest `submitted_at` at full precision, then the greatest attempt id. K07: digest and length until D4 is settled (Sim).
- **The video does not follow the approved script** (Sim's decisions): improvised narration; two inaccurate spoken lines kept without notes; huddle approved on camera; a faint second voice at the start. See `submission/video-script.md` section 0.
- **Texts keep dated measurements:** 1,416 tests on `1132c40` (the suite is now 1,417); two live results dated Nov 18 (there is now a third, Nov 19).
- A blocked cue counts as a miss in the warning rule (proved by test); the evidence page says so.
- Paid calls, hosted changes, every push and any portal action need Sim's approval for that step. Claude does not type passwords into the live site, and its writes to the hosted database are refused by the session's permission check.

## 6. Risks & Failing Checks
- No failing checks known.
- The summary is exactly 2,000 characters if the portal counts a line break as two; revert "For each unit … two kinds of signal:" to "Per unit … two signal types:" if the counter shows over.
- Judges on one network share the per-address guest limit (now 30 per hour); the six judge accounts are the fallback.
- Captions came from an automatic transcript corrected by reading; Claude did not hear the audio.
- The six hosted judge passwords are in an earlier chat transcript.

## 7. Dead Ends (Do Not Retry)
- Removing the second voice from the opening by filtering: noise reduction and a gate do not separate speech from speech. Only a re-recorded opening would fix it; Sim chose to keep it.
- Uploading the video through the browser tool: the file is over the tool's 10 MB limit; Sim uploads files.
- Deleting guest profiles to reset the sign-in limit: destructive and refused; raise the limit instead.
- Earlier dead ends still hold (see Git history of this file).

## 8. Exact Next Step
Nothing is required before the deadline. Optional, with Sim: watch the video with sound and tick S4; decide the hosted guest limit; run one incognito judge flow on the live site. After Nov 20: the deferred reviewer findings (R08, R06, R09, K07) and the RLS revisit. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md and @HANDOFF.md. Run `git status -sb` and `pnpm vitest run`. Report the test count and what is still open."
