---
paths:
  - "app/api/**"
---
Each route checks session and role on the server, validates with Zod, uses the shared error shape from SDD §5, and rate-limits model and voice calls. Each model or embedding call writes `audit_log`. Don't return scoring keys before `submitted`.
