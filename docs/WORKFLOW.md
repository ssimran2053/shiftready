# ShiftReady build workflow

`SPEC.md` and `docs/` state intended behavior. Code and tests are evidence of what exists. `PROJECT_STATE.md` records progress. If they disagree, report it and don't assume.

## Status terms

| Term | Meaning |
|---|---|
| Implemented | Code exists |
| Tested | The ticket's command passed on a named commit |
| Accepted | Sim reviewed it against the requirement |

A ticket box is ticked only when it's Tested, with a row in the Evidence Log: ticket, commit, command, result, and open failures. A clean review or empty findings list doesn't prove the product has no defects.

## Build phases

| Phase | Entry | Rule | Exit |
|---|---|---|---|
| 0 Pre-flight | Package unzipped | No application code. Spikes go in `spikes/` | 0.1-0.7 logged; failures become spec changes |
| 1 Scaffolding | Phase 0 logged | One infrastructure layer per session | Login works on the live URL |
| 2 Features | Phase 1 done | One module per session, plan before code | All Must tickets Tested |
| 3 Integration | Modules done | Diagnose from payloads and logs | Full loop passes twice |
| 4 Hardening | Feature freeze | Failing test before each fix | Failures fixed or logged |
| 5 Polish | Phase 4 done | Only documented edge cases and package work | `05b` §11 checklist complete |

Sim saves an approved plan or spec change by editing `docs/` and logging it in `docs/CHANGELOG.md`, since Claude can't edit `docs/`.

## Working limits

- File counts, the 25-turn prompt, and the two-failure rule are guides. A coherent change may need several coordinated edits.
- Start debugging at the failing unit. Widen to callers, configuration, data, or integration boundaries when evidence points there, and say why.
- Build one UI-to-database path early. Run tests and security checks throughout, not only at the end.
- Update state after each milestone, before risky operations, and before ending a session.

## Acceptance checks to keep during the build

- Machine tests cover pause and resume, held vitals, retraction, and the 300-second wall ceiling. Each timing metric states wall or active time.
- `content_revisions` rejects updates, the documented hashes and metadata are required on writes, and an old attempt still resolves its original content.
- RLS tests run as real roles. Lease and approval tests run concurrently.
- Mock and unreviewed labels are visible on screen. A label doesn't validate clinical content.

## What the controls don't do

- The Stop hook gives bounded feedback, and lets Claude stop on its second pass. CI is the gate. Merge to `main` only with passing CI.
- The Bash hook matches a few strings and can be bypassed.
- Permission deny rules apply to Claude's file tools, not to every shell command.
- `/rewind` doesn't cover every shell change or external effect. Commit checkpoints first.
- Prompts and Context7 reduce mistakes, but can't guarantee accuracy. Check versions and test behavior.
- Cache and quota figures vary. Check `/usage` rather than predicting them.
