# Back-test across 10 seeds (full data)

> The generator and alert rule share assumptions. This tests the logic, not real-world prediction.

| Seed | Sensitivity | PPV | False Alerts / 26 control unit-weeks | Flagged by event week | Median lead |
|---|---|---|---|---|---|
| 2026 | 60% | 33% | 0.14 | 9/10 | 1 |
| 1 | 40% | 25% | 0.00 | 7/10 | 1.5 |
| 2 | 50% | 45% | 0.14 | 6/10 | 1 |
| 3 | 20% | 18% | 0.00 | 3/10 | 2.5 |
| 4 | 30% | 27% | 0.00 | 4/10 | 1 |
| 5 | 20% | 18% | 0.00 | 3/10 | 1 |
| 6 | 30% | 19% | 0.00 | 7/10 | 1 |
| 7 | 20% | 20% | 0.29 | 4/10 | 1 |
| 8 | 20% | 15% | 0.14 | 4/10 | 2.5 |
| 9 | 40% | 33% | 0.00 | 4/10 | 1 |
| **Mean** | **33%** (range 20%-60%) | **25%** | **0.07** | **51%** | |
