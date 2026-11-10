---
name: handoff
description: Write current operating state to HANDOFF.md before clearing context.
disable-model-invocation: true
---
Update `PROJECT_STATE.md`, including its Evidence Log, then write a concise state transfer document to `HANDOFF.md` (target under 1,500 tokens). In a worktree, write `.claude/handoffs/handoff-<branch>.md` instead. Skip conversational recap and never paste full file contents. Use these exact sections:

1. **Current Objective**: The exact ticket or module, with `REQ-` IDs.
2. **Repository State**: Branch, commit SHA, and uncommitted changes.
3. **State of Play**: Bullets tagged `[VERIFIED]`, `[IN PROGRESS]`, or `[BLOCKED]`. Each `[VERIFIED]` names the command, its result, and the commit it ran on.
4. **Modified & Key Files**: Paths and line ranges, with a 1-line role description.
5. **Active Decisions & Constraints**: Choices in force, and why.
6. **Risks & Failing Checks**: Anything unresolved.
7. **Dead Ends (Do Not Retry)**: Failed approaches and root causes.
8. **Exact Next Step**: The single command or edit the fresh session must do first.

Then tell Sim to run `/clear`.
