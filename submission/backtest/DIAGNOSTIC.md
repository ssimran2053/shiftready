# Back-test diagnostic: missed units and false Alert episodes

> The generator and alert rule share assumptions. This tests the logic, not real-world prediction.

Command: `pnpm tsx scripts/backtest/diagnose.ts` · seeds 2026, 1, 2, 3, 4, 5, 6, 7, 8, 9 · full data · rule uew-1.0 · generator bt-gen-1.0 · code revision `1d78122`

Counts are pooled over the seeds, from the same weekly replay and strict definitions as `MULTI_SEED.md`. The script stops if they do not add up to the back-test scores. All data is synthetic; numbers are modeled.

Affected units: 100. First Alert before the event week: 33. Missed: 67. Flagged for the correct family by the event week (includes that week): 51.

## Why 67 affected units were missed

Which signal fired for the affected cue family at a weekly check, from onset to the week before the event.

| What fired before the event | Units |
|---|---|
| Only practice misses (Signal A) | 28 |
| Neither signal | 20 |
| Only incident reports (Signal B) | 8 |
| Both, in adjacent weeks | 8 |
| Both, two or more weeks apart | 3 |

At most one of the two signals fired in 56 of 67 missed units.

## Where 96 false Alert episodes came from

| Kind | Episodes |
|---|---|
| First Alert for the correct problem, in the event week | 18 |
| First Alert for the correct problem, after the event week | 35 |
| Repeat after an earlier Alert for the same problem | 35 |
| Control unit | 5 |
| Affected unit, other family or before onset | 3 |

Late first Alerts for the correct problem: 53 of 96.
