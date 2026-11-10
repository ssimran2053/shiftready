# ShiftReady changelog

## 2026-11-09 — Lean-core build (approved by Sim)

**Scope.** With 10 days left and no code yet, Sim chose the lean core: typed hand-off and scoring, synthetic incidents, Unit Early Warning, huddle, back-test, guest login. Voice call (2.D) and policy Q&A (2.C) are cut for Nov 20 and shown as roadmap. Policy Q&A comes back only if time allows.

**Stack simplifications** (deviate from `CLAUDE.md` §6 Data and privacy; accepted for time):
- Plain SQL migrations with `postgres` instead of Drizzle.
- Guest judge login with signed cookies and server-side role and unit checks instead of Supabase Auth + RLS. All data is synthetic. RLS returns if the project continues past Nov 20.

**Facts confirmed on the Hack2skill dashboard (Nov 9):**
- Registered; team "ShiftReady", solo. Challenge: Population and Workforce Health Early Warning.
- Submission closes **Fri Nov 20, 10:29 AM Pacific**.
- Deck must use the 16-slide Hack2skill template, PDF ≤ 5 MB. Slide 11 needs judge credentials or "Continue as Guest".
- Demo video under 3 minutes, link viewable by anyone.

## 2026-11-09 — First back-test results (rule uew-1.0, no thresholds changed)

Seed 2026, full data: sensitivity 60%, PPV 33%, false Alerts 0.14 per 26 control unit-weeks, median lead time 1 week, 0 Alerts during a full incident-feed outage.

Across 10 seeds: mean sensitivity 33% (range 20-60%), mean PPV 25%, mean false Alerts 0.07 per 26 control unit-weeks. Seed 2026 is the best of the ten; report the 10-seed mean as the headline.

Finding: the rule is very quiet in controls but usually alerts late. The two-signal Alert waits for incident counts (Signal B), which rise slowly, and the severe event often lands during the ramp. Most "false" Alerts are the right problem alerting in or after the event week. Any rule change is Sim's decision and needs a re-run.
