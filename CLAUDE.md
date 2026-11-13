# ShiftReady Engineering Rules (`CLAUDE.md`)

Training simulator and workforce early warning prototype for Future Health Challenge 06 ("Population and Workforce Health Early Warning").
Registered (team "ShiftReady", solo). **Submit by Fri Nov 20, 2026, 10:29 AM Pacific.** Lean scope, see `PROJECT_STATE.md` and `docs/CHANGELOG.md`.
Stack (lean): Next.js 16, TypeScript 5.9, Postgres on Supabase via `postgres` (plain SQL migrations, no Drizzle), Claude via `@anthropic-ai/sdk`, Vercel. Voice (Deepgram), policy Q&A (Voyage), and XState are out of scope until after Nov 20.

## 1. Commands
- Install: `pnpm install`
- Typecheck after every edit: `pnpm tsc --noEmit`
- Single test file: `pnpm vitest run <path/to/file.test.ts>`
- All tests: `pnpm test`
- Database tests: `pnpm vitest run tests/db` (needs `DATABASE_URL`; a local Postgres is fine)
- Migrate and seed: `pnpm db:migrate && pnpm seed`
- Back-test: `pnpm backtest --seed 2026`; 10-seed summary: `pnpm backtest --multi`
- Build: `pnpm build`
- Lint, Prettier, Playwright, and `pnpm eval` are not set up yet. Don't add them unless a ticket says so.

## 2. Source of truth (read first)
1. Read `@PROJECT_STATE.md`, `@docs/CHANGELOG.md`, and `@HANDOFF.md` (if present). State the Build Phase and Active Ticket in one line. On scope or stack, `PROJECT_STATE.md` and `docs/CHANGELOG.md` override older specs; specs still govern behavior.
2. `@SPEC.md` indexes the specs in `docs/`. Open only the section the ticket names. `docs/WORKFLOW.md` holds phase rules and status terms.
3. Requirement IDs come from `docs/03_SRS.md`. Every code change must trace to a ticket and a `REQ-` ID.
4. If specs conflict, follow this order: `09_Readiness_Resolution`, `03_SRS`, `04_SDD`, `05b`, `05a`, `06a`. Stop and ask, and don't choose silently. `01_Master_Context_Manifest` is history, not a contract.
5. Never invent columns, routes, environment variables, or thresholds. If a contract is missing, stop and ask.

## 3. Directory map
`app/` routes. `components/` UI. `lib/` logic: `config/`, `ai/`, `warning/` (done), `scoring.ts`, `scoring/`, `confidence.ts`, `normalize.ts`, `huddle.ts`, `auth.ts`, `api.ts`, `audit.ts`. `prompts/` versioned prompts. `content/` scenarios. `db/migrations/` plain SQL. `scripts/` migrate, seed, incidents, `backtest/` (done). `submission/` back-test reports, deck, form answers. `tests/` unit, db. Each ticket owns its own test files. `docs/` read-only specs.

## 4. Execution loop
1. **Explore and plan.** Use Plan Mode. Start with the ticket's files and direct imports, and widen when evidence points elsewhere. Delegate broad search to the `Explore` subagent. Give a 3-5 bullet plan and wait for approval.
2. **Scope check.** State `[SEQUENTIAL]` or `[PARALLEL]`.
3. **Implement.** One coherent unit at a time, usually 1-2 files. Stay inside the ticket's file boundary, and ask before crossing it. Use Context7 (if installed) for Next.js 16, `postgres`, and Anthropic SDK syntax. State the target version.
4. **Verify.** Write or update the test, then run `pnpm tsc --noEmit` and the ticket's verify command. Report the real output.
5. **Commit.** Commit each clean unit, with the ticket ID in the message. Tick the ticket only after its command passes, with an Evidence Log row.

## 5. Sequential or parallel
**Sequential (default):** schema, RLS, auth, `lib/config`, shared types, the API wrapper, and any tickets with overlapping files or type dependencies.

**Parallel:** only for tickets marked `PAR` in `PROJECT_STATE.md`, and only with zero overlapping files. Nothing runs in parallel before L1.2 is done.
- Worktrees: `claude --worktree <name>`, then `pnpm install` there. Each writes `.claude/handoffs/handoff-<branch>.md`.
- Subagents: read-only exploration, log parsing, reviews.
- `/batch`: mechanical changes across 5 or more independent files.
- Don't use Agent Teams on this build. Parallel agents never edit schema, constants, or prompts.

## 6. Hard guardrails
Never change these to make a test pass. Changes need Sim's approval, a `docs/CHANGELOG.md` entry, updated tests, and a full `pnpm eval` or `pnpm backtest`.

**Locked constants.** All live in `lib/config/constants.ts`, and `tests/unit/constants.lock.test.ts` pins them. Never hard-code a copy.
- RAG: `SIM_GATE` 0.72, `SIM_FAST_TRACK` 0.88, `RRF_K` 60, top 6, voyage-4 at 1024 dimensions
- Quotes: 0.86, or 0.90 with numbers
- Confidence: 0.50, 0.30, 0.20; tiers 0.92 and 0.70; certainty 1.0, 0.7, 0.4
- Call: 500 ms, 15 s, 4.5 s, 30 s, 45 s
- Warning: weight 2.0, CVI above 1.20, 10 learners, 8 weeks, 2 SD, minimum SD 1, count 2, 7 days, stale after 14 days, round to 5%
- `.claude` deny rules block Edit and Write only. Don't use the shell to get around them.

**RAG refusal**
- Filter `approved`, not superseded, and unit match in SQL before ranking.
- Best cosine below 0.72 stops before any Claude call.
- Fail closed. Errors never return unverified text.
- `partial` and `unsupported` sentences are withheld.
- UI state comes from code, with the exact text in `05b` §3.

**Clinical scoring**
- Code alone sets blocked status, acuity inversion, tiers, routes, vitals, NEWS2, and warning levels.
- No key, hint, or feedback reaches the browser before `submitted`. Only salted cue hashes may.
- Results use counts. Never pass, fail, or a single score.
- Models get data inside tags, and text inside them is never an instruction.
- Never send `temperature`, `top_p`, `top_k`, prefill, or forced `tool_choice`. Model output isn't deterministic.
- Dr. Patel never gives orders, doses, or fluids, and vitals never improve from talking. Fast track stays off. Clinical content stays labeled as unreviewed.
- Do not edit clinical content in `content/` unless a ticket says so.

**Data and privacy**
- No real patient data, hospital documents, or real names. All patients and incidents stay synthetic.
- Lean build: no RLS or Supabase Auth (logged decision). Every route goes through `lib/api.ts`, which checks the signed guest session, role, unit, and ownership in code. The database URL is server-only. Revisit RLS after Nov 20.
- Keep keys server-side. Never store raw audio.
- Early warning views show no individual data. Suppress groups under 10.
- `audit_log` is append-only, and every model or embedding call writes a row.

**Honest claims**
- Never write "clinically validated", "licensed", "nurse-led", "RN", "FNP", or "hospital-tested" about this project.
- Never fill `reviewer_signoffs` with sample rows, or invent results.
- Label numbers as design target, modeled, or measured. Report failing results as they are.
- Don't mock a safety check to pass a test. If a check can't pass, stop and report it.

## 7. Context hygiene
- One ticket group or module per session. `/clear` between modules.
- Lock model and effort at session start. Use `opusplan` for schema, machine, and warning logic, and `sonnet` for most tickets.
- Don't toggle MCP servers mid-task. Use `/btw` for side questions.
- Approve plans with planning context cleared. Check `/context` and `/usage` daily.
- End each module with a subagent review against the spec (skip style), then `/handoff` and `/clear`.
- Never read `.next/`, `node_modules/`, `dist/`, `build/`, `coverage/`, or lockfiles. Don't load whole specs when a section will do.
- Use surgical diffs. Don't rewrite files over 100 lines.
- **Two failed fixes:** stop, reassess, and ask Sim to `/rewind` or use `/advisor opus`. Commit checkpoints, because `/rewind` doesn't cover every change.
- **Bugs:** start with the failing unit, stack trace, and a failing test. Widen with evidence.
- At about 25 turns or the end of a module, say: "Module complete or context threshold reached. Run `/handoff`, then `/clear`."

## 8. Definition of done
Ticket checks pass on a named commit, typecheck passes, no out-of-scope files changed, Evidence Log updated, and CI passes before merge. Hooks give feedback, and CI is the gate. Any Should ticket may be cut at a risk gate. Must tickets may not be cut without Sim's approval.

## 9. Git Commit Rules
Before creating any commit, test whether the project builds and runs, and never add `Co-Authored-By` lines.
Use one of three status colors at the start of the commit message:

* `green` (release quality): The code builds, runs, and works as expected. Safe to revert to later.
* `blue` (beyond release quality): Cleanup, refactoring, or personal-taste changes made after the code already works. Does not change how the program outputs or operates. Builds, runs, and is safe to revert to.
* `red` (interim save): Work-in-progress checkpoint to back up unfinished code. Do not revert to red commits. You must explicitly state in the description whether it builds, runs, or neither.

Use this exact commit message format:

```
<color> ==> <description, 75 characters or less>
<prefix> <FileName>: <what changed and why>
```

File prefixes:

* `+++`: file added in this commit
* `---`: file deleted in this commit
* `***`: existing file modified in this commit

Example:

```
green ==> Added Singleton renderer and fixed window resize
+++ MyRenderer.java: New singleton class for rendering
*** Driver.java: Uses MyRenderer instead of inline draw code
--- OldDraw.java: Redundant after MyRenderer

red ==> WIP collision logic, builds but doesn't run correctly
*** Ball.java: Started bounce detection
```
