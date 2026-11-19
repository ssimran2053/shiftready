# Handoff — Wed Nov 18, 2026, near midnight (SBAR sections and private preview are live; S4 and S5 left)

## 1. Current Objective
**Phase L5, Submission: Sim's S4 recording on the live build, then the S5 portal submission.** REQ-NONFUNC-022, 027, 041, 042. This session built and released two follow-ups: **A5 follow-up, SBAR sections** (REQ-FUNC-018, 019) and **E6 follow-up, private preview of the learner view** (REQ-FUNC-098, 132). S1, S2, S3 and E6 are ticked. S4, S5, B4, B5 and B6 are unticked.

## 2. Repository State
- Branch `main`. Production serves `11d1163` (pushed `1699df8..11d1163`). The records and handoff commits above it are pushed with this handoff; confirm with `git status -sb`.
- No uncommitted changes. Untracked, leave alone: `.DS_Store` files, `.idea/`, `.claude/launch.json`. Never read: `.env.local`, `.env.hosted`.
- Hosted database: unchanged this session (migrations 0001 to 0006; scoring open, daily $2, total $5). Two new guests from the live check; the learner has one open, unsubmitted attempt.
- Local database: kill switch on, budgets 0 (read back). One guest learner (one submitted attempt) and one guest educator were added by the check.

## 3. State of Play
- [VERIFIED on `df8dd5d`] `pnpm tsc --noEmit` exit 0; `pnpm build` passed. [VERIFIED on `11d1163`] `pnpm test`: 1,410 passed, 42 files.
- [VERIFIED locally, dev server, fresh guests] SBAR sections: style switch, reload in each style, "Assessment:" typed inside Background stays there; a 4,000-character free text shows 4,011 / 4,000 in sections and loses nothing; a submit locks the joined text with its headings. Private preview on a test row: label, script, questions without answers, citations.
- [VERIFIED on the live site, `11d1163`] Vercel status `success`; `/api/health` and `/login` 200; guest learner: notice, chart, SBAR sections typed and restored after a reload, nothing submitted; guest educator: Alert, Watch, drill-down, "Draft huddle" button. No console errors.
- [VERIFIED by page text compare and by viewing pages 3 and 7] Deck rebuilt for the test count only: 16 pages, 663,731 bytes; nothing else differs from the approved PDF.
- [IN PROGRESS] Nothing.
- [BLOCKED on Sim] Approval of `submission/video-script.md` section 5 (the two feature-status sentences were approved late on Nov 18); the S4 recording and link; S5 and any personal attestation.

## 4. Modified & Key Files
- `components/handoff/sbar.ts` (123 lines): join, exact split, kept boxes (`SbarPair`), stored style.
- `components/handoff/HandoffPanel.tsx`: style state, then `sections`, the two effects, `editSection` and `chooseStyle` just before `start`; the style fieldset and four boxes in the editor block.
- `components/handoff/draft.ts`: `sr:style:v1:` entry, kept and deleted with the draft; `sr:handoff-style:v1`.
- `components/educator/HuddleEditor.tsx`: `LearnerPreview`, `canPreview`. `components/learner/UnitHuddles.tsx`: `LearnerHuddleCard`. `lib/huddle-shared.ts`: `learnerHuddleContent`, preview wording.
- Tests: `tests/unit/handoff-sbar.test.ts`, `tests/unit/huddle-editor.test.ts`.
- `submission/video-script.md` section 5; `submission/feature-status.md` rows for the hand-off and the huddle.

## 5. Active Decisions & Constraints
- **One text.** The four boxes are joined with their headings; that text is counted, saved, submitted once and locked. No route, schema, prompt or scoring change.
- **SBAR sections is guided practice** (Sim): the interface supplies the order, so the model's order comment says little there.
- **D11 stands.** A guest or demo educator's huddle is private; the preview is drawn in the browser and publishes nothing. A unit huddle gets no preview button.
- **Learner policy practice is deferred**; policy Q&A stays on the roadmap.
- **Watch and second scenario skipped (Sim).** Signal A counts only critical key items, and all six critical Bed 12 items are in the Alert's family.
- Paid calls, hosted changes, every push and any portal action need Sim's approval for that step. Claude does not type passwords into the live site.

## 6. Risks & Failing Checks
- No failing checks known.
- Not checked on the live site: the private preview (needs a paid draft), a submit or a scored result in SBAR sections, demo-account sign-in on this build.
- No hand-off typed in sections has been scored by a model.
- The preview shot in the video needs a huddle owned by the recording session.
- Draft wording not yet confirmed: "Hand-off style", "Free text", "SBAR sections", the guided-practice hint.
- The texts and the deck (pages 3 and 7, rebuilt, 663,731 bytes) now say 1,410 tests; Sim approved that change late on Nov 18.
- The six hosted judge passwords are in an earlier chat transcript.
- Deadline Fri Nov 20, 10:29 AM Pacific; submit Thu Nov 19.

## 7. Dead Ends (Do Not Retry)
- A training-only Watch from seed data alone: impossible while every critical Bed 12 item is in recognizing deterioration.
- Splitting the joined text to recover the boxes is ambiguous when a heading is typed as its own paragraph; the boxes are stored instead.
- A local huddle draft with the kill switch on is refused; a preview check used a copied test row, then deleted it.
- Earlier dead ends still hold (see Git history of this file).

## 8. Exact Next Step
Sim reads `submission/video-script.md` section 5 and approves or drops the two shots, then records S4. Fresh session: "Read @PROJECT_STATE.md, @CLAUDE.md and @HANDOFF.md. Run `git status -sb` and `pnpm vitest run`. Report the test count, then wait for my S4 video link before preparing S5."
