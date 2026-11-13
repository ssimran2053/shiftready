# Unit Early Warning back-test

> The generator and alert rule share assumptions. This tests the logic, not real-world prediction.

Run `2026-11-13T02-32-22-853Z-seed2026` · seed 2026 · rule uew-1.0 · generator bt-gen-1.0

Setup: 20 synthetic units × 26 weeks × 12 learners. 10 units get an injected rising problem (onset week 10-18, 3-5-week ramp, severe event 2-4 weeks after onset); 10 are controls. Base miss rate 30%, about 1 incident per family per week.

| Mode | Sensitivity | PPV | False Alerts per 26 control unit-weeks | Median lead time | Alert episodes |
|---|---|---|---|---|---|
| Full data | 60% (6/10) | 33% (6/18) | 0.14 (1/180 weeks; raw 0.10) | 1 wk | 18 |
| 10% of inputs removed | 40% (4/10) | 40% (4/10) | 0.00 (0/180 weeks; raw 0.00) | 1 wk | 10 |
| 30% of inputs removed | 0% (0/10) | 0% (0/1) | 0.00 (0/180 weeks; raw 0.00) | n/a | 1 |
| Incident feed (Signal B) fully down | 0% (0/10) | n/a (0/0) | 0.00 (0/180 weeks; raw 0.00) | n/a | 0 |

## Against design targets (full data)

| Metric | Design target | Measured | Met? |
|---|---|---|---|
| Sensitivity | ≥ 80% | 60% | No |
| PPV | ≥ 60% | 33% | No |
| False Alerts per 26 control unit-weeks | ≤ 1 | 0.14 | Yes |
| Median lead time | ≥ 1 week | 1 | Yes |
| Alerts during full incident-feed outage | 0 | 0 | Yes |

## Where the false Alerts came from (full data)

The strict definitions above are the headline. This breakdown explains them.

| Source | Episodes |
|---|---|
| Control units (no injected problem) | 1 |
| Injected units, other family or before onset | 0 |
| Right problem, but alerted in the severe-event week (lead time 0) | 3 |
| Right problem, re-alerting after the event (problem still running) | 8 |

Injected units flagged for the right family by the event week: 9/10.

## Data latency (incident occurred → reported)

Median 36.00 h, maximum 72.00 h. Weekly counts use the reported time.

## Definitions

- **True positive:** first Alert episode for the injected cue family that starts on or after onset and before the severe-event week. Repeat Alerts for the same problem count once.
- **False Alert:** any Alert episode in a control unit, or in an injected unit outside that window or in another family.
- **False-alarm rate:** control weeks with an Alert ÷ control weeks after the 8-week warm-up × 26. Raw rate over all weeks shown in brackets.
- **Lead time:** severe-event week minus first true Alert week.
- **Missing-data modes:** inputs dropped at random with a fixed seed; the outage mode removes every incident report and the feed heartbeat.

## Per unit (full data)

| Unit | Kind | Alert episodes | Detected | Lead time |
|---|---|---|---|---|
| T01 | injected | handoff_completeness wk 14; handoff_completeness wk 23; handoff_completeness wk 25 | yes | 1 |
| T02 | injected | fall_safety wk 20; fall_safety wk 23 | yes | 1 |
| T03 | injected | medication_safety wk 13; medication_safety wk 24 | no | - |
| T04 | injected | medication_safety wk 20-21 | yes | 1 |
| T05 | injected | fall_safety wk 16; fall_safety wk 20 | yes | 1 |
| T06 | injected | handoff_completeness wk 15-16 | yes | 1 |
| T07 | injected | fall_safety wk 15 | yes | 3 |
| T08 | injected | handoff_completeness wk 15; handoff_completeness wk 20; handoff_completeness wk 23 | no | - |
| T09 | injected | fall_safety wk 18 | no | - |
| T10 | injected | handoff_completeness wk 16 | no | - |
| T11 | control | none | - | - |
| T12 | control | none | - | - |
| T13 | control | none | - | - |
| T14 | control | fall_safety wk 9 | - | - |
| T15 | control | none | - | - |
| T16 | control | none | - | - |
| T17 | control | none | - | - |
| T18 | control | none | - | - |
| T19 | control | none | - | - |
| T20 | control | none | - | - |

_All data is synthetic. Numbers are modeled, not measured on real units._