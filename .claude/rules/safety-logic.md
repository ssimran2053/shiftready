---
paths:
  - "lib/escalation/**"
  - "lib/warning/**"
  - "lib/scoring.ts"
  - "lib/confidence.ts"
  - "lib/retrieval.ts"
  - "lib/rules.ts"
---
These files are pure or safety-critical. Don't call a model, read the clock, or read the database inside `evaluate.ts`, the machine, or confidence logic. Test every threshold at its boundary. Import thresholds from `lib/config/constants.ts`.
