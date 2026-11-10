# 04_SDD_and_Architecture.md: ShiftReady Software Design Document

Version 1.8, Tuesday, November 3, 2026.
Implements the current `03_SRS.md`. Inputs are Artifacts 1-3 and the seven project PDFs. No outside research was used.

Vendor behavior below comes from the project documents or general knowledge. Anything not yet tried is listed in §17 as a day-1 spike.

---

## 1. Design decisions

| ID | Decision | Why | Requirements |
|---|---|---|---|
| DD-01 | One Next.js app on Vercel, with Supabase as the only data store | One deploy and one set of logs suit a 17-day build | REQ-NONFUNC-034 |
| DD-02 | Deterministic core, AI shell. Code owns vitals, routes, quote checks, version filters, tiers, and warnings | Safety logic must be testable | REQ-FUNC-039, 040, 075 |
| DD-03 | Audio goes from browser to Deepgram with a short-lived token | Vercel functions can't hold a WebSocket | REQ-FUNC-049 |
| DD-04 | The call machine runs in the browser on explicit `TICK` events, and the server replays the log at call end | Live feedback within 1 second, plus a trusted stored result | REQ-FUNC-040, 041, 123 |
| DD-05 | Cue tokens reach the browser only as salted hashes | Preserves the attempt-first rule | REQ-FUNC-020, 124 |
| DD-06 | Scripted lines for state changes; Haiku only for free conversation | The model can't drive state or vitals | REQ-FUNC-046 |
| DD-07 | Exact vector scan in a SQL function, not an HNSW index | Filters must run before ranking, and about 50 chunks don't need an approximate index | REQ-FUNC-055, 056 |
| DD-08 | User-facing reads use `supabase-js` with the user's JWT. Drizzle is for migrations and scripts | A direct Drizzle connection would bypass row-level security | REQ-FUNC-002, REQ-NONFUNC-025 |
| DD-09 | `evaluateUnitWarning` takes plain data, so the dashboard and back-test run the same code | Back-test results then describe the shipped rule | REQ-FUNC-075 |
| DD-10 | The demo unit is evaluated at `DEMO_AS_OF` | Keeps the Alert stable while judges review | REQ-FUNC-125 |

---

## 2. System architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (Chrome desktop)"]
    UI["Next.js pages"]
    FSM["Escalation machine + cue matcher"]
    MIC["AudioWorklet 16 kHz PCM"]
    TTS["speechSynthesis + Web Audio"]
  end
  subgraph Vercel["Vercel (Next.js route handlers)"]
    API["REST and SSE routes"]
    CORE["lib: scoring, retrieval, rules, warning, replay"]
    AUDIT["lib/audit"]
  end
  subgraph Supabase["Supabase"]
    AUTH["Auth"]
    DB[("Postgres + pgvector, RLS")]
  end
  subgraph Providers["External providers"]
    CL["Claude: Sonnet and Haiku"]
    VO["Voyage: voyage-4"]
    DG["Deepgram: nova-3-medical"]
  end
  subgraph Offline["Offline scripts on Sim's laptop"]
    SY["Synthea v4.0.0"]
    SC["seed, import, eval, backtest"]
  end
  UI --> API
  UI --> AUTH
  MIC -->|"short-lived token"| DG
  DG -->|"interim transcripts"| FSM
  FSM --> TTS
  API --> CORE
  CORE --> CL
  CORE --> VO
  CORE --> DB
  CORE --> AUDIT
  AUDIT --> DB
  SY --> SC
  SC --> DB
```

### 2.1 Deployment

| Item | Choice |
|---|---|
| App | Vercel, `maxDuration = 300` on model routes |
| Database and login | Supabase project with pgvector |
| CI | GitHub Actions: lint, typecheck, Vitest, secret scan, bundle scan |
| Keep-alive | GitHub Actions calls `/api/health` every 48 hours through Dec 15, 2026 |
| Local stack | Supabase CLI on OrbStack as backup |

### 2.2 Environment variables

| Name | Scope | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | Server | Claude |
| `VOYAGE_API_KEY` | Server | Embeddings |
| `DEEPGRAM_API_KEY` | Server | Minting short-lived tokens |
| `NEXT_PUBLIC_SUPABASE_URL` | Client and server | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client and server | Public key, limited by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server and scripts | Audit inserts and service writes |
| `DATABASE_URL` | Scripts | Migrations and seed |
| `DEMO_MODE` | Server | Replay recorded responses |
| `DEMO_AS_OF` | Server | Fixed evaluation timestamp, `2026-11-18T23:59:00-08:00` |
| `MODEL_KILL_SWITCH` | Server | `true` stops new model, voice, and embedding actions |

### 2.3 Repository

```text
shiftready/
  app/
    (auth)/login/  (auth)/notice/
    (learner)/learn/  (learner)/policy/
    (educator)/educator/
    limitations/
    api/
  components/
    chart/ChartView.tsx
    handoff/VoiceRecorder.tsx  handoff/TranscriptEditor.tsx
    results/FeedbackList.tsx  results/DiagnosticCard.tsx
    call/CallScreen.tsx  call/VitalsTicker.tsx  call/AlarmPlayer.ts
    policy/PolicyAsk.tsx  policy/CitationChip.tsx  policy/RefusalShield.tsx
    educator/WarningBanner.tsx  educator/WarningList.tsx
    educator/AlertDrilldown.tsx  educator/HuddleEditor.tsx
    educator/MetricsStrip.tsx  educator/ReviewQueue.tsx
    shared/SyntheticBanner.tsx  shared/NotReviewedBadge.tsx
  lib/
    config/constants.ts
    ai/claude.ts  ai/voyage.ts  ai/deepgram.ts
    escalation/machine.ts  escalation/vitals.ts  escalation/news2.ts
    escalation/cues.ts  escalation/replay.ts
    normalize.ts  scoring.ts  confidence.ts  rules.ts  retrieval.ts
    warning/evaluate.ts  warning/load.ts  warning/display.ts
    huddle.ts  audit.ts  rate-limit.ts  auth.ts
  prompts/
    handoff-score.v2.md  oncall-persona.v1.md  policy-answer.v1.md
    support-check.v1.md  huddle-generator.v1.md
  content/  policies/*.md  scenarios/*.json  overlays/*.json
  db/       schema.ts  migrations/  rls.sql
  scripts/  synthea-to-chart.ts  import-policies.ts  seed.ts  eval.ts  backtest.ts
  eval/     golden-questions.json  golden-transcripts.json
  tests/    unit/  db/  e2e/
```

Also allowed by `PROJECT_STATE.md`: `lib/api.ts` (route wrapper), `lib/policy-answer.ts`, `lib/scoring/` (quote and causal helpers), `scripts/incidents.ts`, `scripts/backtest/`, `spikes/`, and `submission/`.

---

## 3. Frontend component trees

```text
RootLayout
├─ TrainingFooter
├─ /login → LoginForm
├─ /notice → NoticeAccept
├─ /limitations → LimitationsPage
├─ (learner) layout
│  ├─ /learn → ScenarioList, RecentAttempts
│  ├─ /learn/scenarios/:id
│  │  ├─ SyntheticBanner, NotReviewedBadge
│  │  ├─ ChartView → ChartLine (FhirBadge)
│  │  └─ HandoffPanel → VoiceRecorder, TranscriptEditor, SubmitButton
│  ├─ /learn/attempts/:id/call
│  │  ├─ RoutePicker → RouteResult (policy citation)
│  │  └─ CallScreen → VitalsTicker, TranscriptLive, PatelReply, AlarmPlayer,
│  │                  MuteButton, TypedFallback, LiveRegion
│  ├─ /learn/attempts/:id/results
│  │  ├─ CountsHeader, DiagnosticCard (max 2 first)
│  │  ├─ FeedbackList → FeedbackItem, UnderReviewNote
│  │  ├─ CexComments (max 3)
│  │  └─ ChartView (highlight sync)
│  └─ /policy → PolicyAsk → AnswerSentence (CitationChip), RefusalShield
└─ (educator) layout
   ├─ /educator
   │  ├─ DisciplinaryNotice, DemoDateLabel
   │  ├─ WarningBanner (max 2), WarningList, SuppressedGroupNote, MetricsStrip
   ├─ /educator/alerts/:id
   │  ├─ AlertDrilldown → SignalPanel, BaselineChart, AssumptionsList
   │  └─ HuddleEditor → HuddleScript, QuizQuestions, ApproveButton
   └─ /educator/review → ReviewQueue → ReviewItem
```

Server components load data. Client components are limited to voice, call, policy ask, and editors.

---

## 4. Main flow

```mermaid
sequenceDiagram
  actor M as Maya
  actor D as Dana
  participant A as App
  participant C as Claude
  participant DB as Postgres
  M->>A: Read Bed 12 chart, give hand-off
  A->>C: Score transcript
  A->>DB: Save verified feedback
  M->>A: Pick route, make call
  A->>DB: Save replayed call result
  M->>A: Ask policy question
  A->>DB: Save answer and citations
  D->>A: Open dashboard
  A->>DB: Load attempts and incidents
  A->>A: evaluateUnitWarning
  A-->>D: Alert with evidence
  D->>A: Draft huddle
  A->>C: Generate from missed lines and approved policy
  D->>A: Edit, approve and publish
  A->>DB: status = approved_published
```

---

## 5. API schemas

All JSON routes need a valid session, check role on the server, validate input with Zod, and return the error shape below. Model and voice routes also run the rate limiter.

```ts
type ApiError = {
  error: {
    code: 'unauthorized'|'forbidden'|'not_found'|'validation'|'rate_limited'|'upstream'|'conflict';
    message: string;
  }
};
```

### 5.1 Route table

| Method and path | Role | Model | Requirements |
|---|---|---|---|
| `GET /api/health` | Public | None | REQ-FUNC-116 |
| `POST /api/notice/accept` | Any | None | REQ-FUNC-008 |
| `GET /api/scenarios?type=` | Learner | None | REQ-FUNC-010 |
| `POST /api/attempts` | Learner | None | REQ-FUNC-018, 037 |
| `POST /api/attempts/:id/submit` | Owner | Sonnet | REQ-FUNC-021, 025-033 |
| `POST /api/attempts/:id/decision` | Owner | None | REQ-FUNC-038, 039 |
| `POST /api/voice/token` | Learner | None, takes a voice lease; another recording gets `stream_active` | REQ-FUNC-049, REQ-NONFUNC-043 |
| `POST /api/voice/lease` | Learner | None, renews or releases a lease | REQ-NONFUNC-043 |
| `POST /api/attempts/:id/rescore` | Owner | Sonnet | REQ-FUNC-129 |
| `POST /api/attempts/:id/call/start` | Owner | None | REQ-FUNC-130 |
| `POST /api/attempts/:id/call` | Owner | Haiku | REQ-FUNC-046, 122 |
| `POST /api/attempts/:id/call/end` | Owner | Sonnet | REQ-FUNC-052, 053, 123 |
| `GET /api/attempts/:id/results` | Owner, educator | None | REQ-FUNC-034, 035, 067 |
| `POST /api/policy/ask` | Learner, educator | Voyage, Sonnet | REQ-FUNC-054-062 |
| `GET /api/educator/dashboard?unitId=` | Educator | None | REQ-FUNC-092 |
| `GET /api/educator/unit-warnings?unitId=` | Educator | None | REQ-FUNC-082-091 |
| `GET /api/educator/unit-warnings/:id` | Educator | None | REQ-FUNC-085, 086 |
| `POST /api/educator/huddle-generate` | Educator | Sonnet | REQ-FUNC-093-096, 099 |
| `PATCH /api/educator/huddles/:id` | Educator | None | REQ-FUNC-097 |
| `POST /api/educator/huddles/:id/approve` | Educator | None | REQ-FUNC-098 |
| `GET /api/educator/reviews?unitId=` | Educator | None | REQ-FUNC-068 |
| `POST /api/educator/reviews` | Educator | None | REQ-FUNC-069 |
| `POST /api/educator/approve` | Educator | None | REQ-FUNC-063 |

The manifest's `GET /api/fhir/Patient/$everything` is deferred with REQ-FUNC-120.

### 5.2 Attempt and hand-off

```ts
// POST /api/attempts
type StartReq = { scenarioId: string };
type StartRes = {
  attemptId: string;
  kind: 'handoff'|'escalation';
  cueMatcher?: CueMatcher;   // escalation only; see §6.3
};

// POST /api/attempts/:id/submit
type SubmitReq = { transcript: string; inputMode: 'voice'|'typed'|'mixed' };
type SubmitRes = {
  feedbackId: string;
  status: 'submitted';
  coverage: { covered: number; partial: number; missed: number; blocked: number;
              total: number; criticalGaps: number };
  acuityInversionFlagged: boolean;
};
```

The transcript locks at submit. Scoring is a separate step tracked in `scoring_status`.

| Case | Behavior |
|---|---|
| Second submit, same text | Returns the existing attempt, with no new scoring |
| Second submit, different text | `conflict` |
| Scoring fails | One automatic retry, then `failed`. The transcript stays saved |
| `POST /rescore` | Allowed only from `failed`. Claims `running` with a conditional update, so double clicks score once |

**Full flow.** A hand-off attempt finishes first, and its feedback is visible before the call on purpose. "Continue to the call" creates a new escalation attempt with `parent_attempt_id` set. Call feedback appears after `call/end`, and the call transcript locks there. `END` is valid from every call state and leads to `DEBRIEF`. If the page closes mid-call, that attempt stays `in_progress`, is excluded from warnings, and the learner starts a new one.

### 5.3 Results

```ts
type ResultsRes = {
  coverage: SubmitRes['coverage'];
  items: Array<{
    id: string; label: string;
    verdict: 'covered'|'partial'|'missed'|'blocked_by_unrecognized_cue';
    evidence: string|null; comment: string;
    chartLineId: string|null; ncjmmStep: string; sbarSection: string;
    critical: boolean; analysisOmitted: boolean;
  }>;
  underReviewCount: number;   // hidden priority_review items
  cexComments: string[];      // max 3
};
```

### 5.4 Escalation

```ts
// POST /api/attempts/:id/decision
type DecisionReq = { optionId: 'hospitalist'|'rrt'|'routine' };
type DecisionRes = {
  result: 'accepted'|'incorrect';
  callOpens: boolean;
  citation: { policyTitle: string; version: string; effectiveDate: string;
              chunkId: string; passage: string };
};

// POST /api/voice/token
// recordingId comes from crypto.randomUUID() once per recorder instance, kept in
// memory only, so each tab differs. A reload is a new recording.
type VoiceTokenReq = { attemptId: string; recordingId: string;
                       purpose: 'handoff'|'call' };
type VoiceTokenRes = {
  token: string; expiresInSec: number; model: 'nova-3-medical';
  sampleRate: 16000; keyterms: string[]; leaseExpiresAt: string;
};
// The route checks attempt ownership. 'handoff' needs an unsubmitted attempt.
// 'call' needs an accepted route and call_ended_at null.

// POST /api/voice/lease (release may use navigator.sendBeacon on pagehide)
type VoiceLeaseReq = { recordingId: string; action: 'renew'|'release' };
type VoiceLeaseRes = { active: boolean };  // false means stop streaming now
// Renew returns false after CALL_MAX_WALL_SEC for a call.

// POST /api/attempts/:id/call (SSE response)
type CallReq = { learnerTurn: string; state: MachineState; tMs: number };
// data: {"type":"delta","text":"Go ahead, what's"}
// data: {"type":"done","auditId":"...","firstTokenMs":640}
// data: {"type":"error","fallback":"Say again, I lost you for a second."}

// POST /api/attempts/:id/call/end
// POST /api/attempts/:id/call/start → creates call_session_id once.
// Repeated start returns the same session; after call_ended_at it returns conflict.
type CallStartRes = { callSessionId: string; serverStartedAt: string;
                      maxActiveSec: 120; maxWallSec: 300 };

type CallEndReq = {
  callSessionId: string;
  clientFinalState: MachineState;
  sttSource: 'deepgram'|'webspeech'|'typed';
  events: Array<CallEvent & { seq: number }>;
};
type CallEvent =
  | { type: 'TICK'; tMs: number }
  | { type: 'TRANSCRIPT'; tMs: number; text: string;
      source: 'deepgram'|'webspeech'|'typed';
      audioStartMs: number|null; audioEndMs: number|null;
      recognizerGen: number|null }                           // finalized only
  | { type: 'SPEECH'; tMs: number }        // learner activity, never during echo guard
  | { type: 'TTS_START'; tMs: number }
  | { type: 'TTS_END'; tMs: number }
  | { type: 'RECOGNIZER_RESTART'; tMs: number; gen: number }
  | { type: 'STT_LOST'; tMs: number }
  | { type: 'STT_RESTORED'; tMs: number }
  | { type: 'END'; tMs: number };
type CallEndRes = { feedbackId: string; finalState: MachineState;
                    timeToCriticalCuesMs: number|null; replayMismatch: boolean };
```

### 5.5 Policy

```ts
// POST /api/policy/ask
type AskReq = { question: string; attemptId?: string };
type AskRes =
  | { status: 'not_covered'; unitName: string; auditId: string }
  | { status: 'unavailable'; auditId: string }
  | { status: 'answered'|'held_for_review'; sentences: AnswerSentence[];
      withheldCount: number; auditId: string };

type AnswerSentence = {
  text: string;
  chip: {
    policyTitle: string; slug: string; version: string; versionStatus: 'approved';
    supersededBy: null; effectiveDate: string; unitScope: string[];
    chunkId: string; sectionPath: string; charStart: number; charEnd: number;
    cosine: number; rrfScore: number; rank: number;
    method: 'sonnet_nli_pass2';
    model: string; promptVersion: string; auditId: string;
  };
};
```

### 5.6 Educator

```ts
type UnitWarningsRes = {
  asOf: string; isDemoDate: boolean; suppressed: boolean;
  banners: WarningSummary[];  // max 2
  others: WarningSummary[];
};
type WarningSummary = {
  id: string; cueFamily: CueFamily; level: 'none'|'watch'|'alert';
  displayPercent: string|null;   // "about 75%", "under 5%", "over 95%"
  incidentTrend: { current: number; baselineMean: number }|null;
  limitedBy: Array<'simulation_feed'|'incident_feed'>;
};

// POST /api/educator/huddle-generate
type HuddleReq = { warningId: string };
type HuddleRes =
  | { status: 'draft'; huddleId: string; script: string;
      questions: [QuizQuestion, QuizQuestion]; citations: HuddleCitation[] }
  | { status: 'refused'; reason: 'no_approved_policy'|'citation_inactive' };
```

---

## 6. Real-time voice escalation

### 6.1 State machine

```mermaid
stateDiagram-v2
  [*] --> CALL_CONNECTED_BASELINE: call starts
  CALL_CONNECTED_BASELINE --> STABILIZING_VERIFIED: both cues spoken
  CALL_CONNECTED_BASELINE --> HESITATION_DECOMPENSATING: t >= 15 s
  HESITATION_DECOMPENSATING --> STABILIZING_VERIFIED: both cues spoken
  HESITATION_DECOMPENSATING --> CRITICAL_ALARM_STATE: t >= 30 s, cue missing
  state STABILIZING_VERIFIED {
    [*] --> ACKNOWLEDGED
    ACKNOWLEDGED --> REPEAT_BACK_PENDING
    REPEAT_BACK_PENDING --> REPEAT_BACK_DONE: repeat-back given
  }
  state CRITICAL_ALARM_STATE {
    [*] --> RRT_ACTIVATED
    RRT_ACTIVATED --> FLOOR_REACHED: t >= 45 s
  }
  CALL_CONNECTED_BASELINE --> DEBRIEF: END
  HESITATION_DECOMPENSATING --> DEBRIEF: END
  STABILIZING_VERIFIED --> DEBRIEF: END
  CRITICAL_ALARM_STATE --> DEBRIEF: END
  DEBRIEF --> [*]
```

Guards run on each `TICK`, every 500 ms, in this order:

1. If `state` is critical, stay.
2. If `cues.potassium && cues.bp`, go to stabilizing. This wins at exactly t = 30.0 s, since no cue remains unspoken.
3. If `activeMs >= 30000`, go to critical.
4. If `activeMs >= 15000`, go to hesitation.

Within REQ-FUNC-042, the 4.5-second silence limit can't add a separate transition, since the state is already reached at t = 15 s whenever a cue is missing. Silence therefore triggers one scripted Dr. Patel re-prompt during hesitation.

There are no `after` timers. Time enters only as event `tMs`, which is **wall** milliseconds since `serverStartedAt`, so the same machine replays exactly (DD-04).

| Event | Effect on the clock |
|---|---|
| `TICK` | `activeMs = tMs − pausedMs`. Ignored while held |
| `STT_LOST` | `holdStartedMs = tMs` |
| `STT_RESTORED` | `pausedMs += tMs − holdStartedMs`, then clear the hold |
| `END` during a hold | Closes the hold first |

Example: speech fails at active 25 s and returns 20 wall seconds later. The next tick at wall 45 s gives active 25 s, so no penalty applies. A restore with no open hold, or a second loss during a hold, fails validation. The 120-second ceiling is active time, and a 300-second wall limit also ends the call.

`END` is valid in every state and leads to `DEBRIEF`.

```ts
type MachineState = 'CALL_CONNECTED_BASELINE'|'HESITATION_DECOMPENSATING'
                  | 'STABILIZING_VERIFIED'|'CRITICAL_ALARM_STATE'|'DEBRIEF';
type Ctx = {
  wallMs: number;            // since server start, including holds
  activeMs: number;          // simulation clock; stops during holds
  pausedMs: number;          // total held time
  holdStartedMs: number|null;
  heldVitals: Vitals|null;   // captured once on entering STABILIZING_VERIFIED
  lastSpeechMs: number;
  cues: { potassium: boolean; bp: boolean; recommendation: boolean };
  firstAllCriticalMs: number|null; rePrompted: boolean;
  history: Array<{ state: MachineState; tMs: number }>;
};
```

### 6.2 Vitals

`vitalsFor(state, activeMs, heldVitals)` is a pure lookup using SRS §4.5.1. Critical moves linearly from 74/42 at entry to 68/38 at active 45 s. On entering stabilizing, the machine stores the vitals shown at that moment in `heldVitals` and returns them from then on: 90/58 at 8 s, 88/54 at 12 s, 84/50 at 20 s. Replay rebuilds the same value.

`news2(vitals)` computes the score. Bed 12 assumes room air, alert, and normal temperature:

| Parameter | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Systolic BP | 111-219 | 101-110 | 91-100 | ≤ 90 or ≥ 220 |
| Heart rate | 51-90 | 41-50, 91-110 | 111-130 | ≤ 40 or ≥ 131 |
| Respiratory rate | 12-20 | 9-11 | 21-24 | ≤ 8 or ≥ 25 |
| SpO₂ scale 1 | ≥ 96 | 94-95 | 92-93 | ≤ 91 |

Unit tests fix the baseline, hesitation, and critical outputs at 7, 10, and 12. Other scenarios read their vitals, temperature, and consciousness from `scenario_json` (`06a`), and generic `cueA` and `cueB` replace `potassium` and `bp` in code.

### 6.3 Cue matcher

A cue is an AND of groups, and each group is an OR of normalized phrases.

| Cue | Group 1 | Group 2 |
|---|---|---|
| `potassium` | potassium, k, k plus, serum potassium | 3.1 |
| `bp` | blood pressure, bp, systolic, pressure | 90, 88, 84, dropping, down, low, hypotensive |
| `recommendation` | Scored after the call, not live | |

Bed 12 phrases live in the scenario file, so Phase 6 owns the final list.

`POST /api/attempts` returns the phrases as hashes:

```ts
type CueMatcher = {
  salt: string;  // random per attempt
  maxNgram: 4;
  cues: { potassium: string[][]; bp: string[][] };  // SHA-256(salt + phrase)
};
```

Every 500 ms, the browser checks **finalized utterances only**. Interim text is displayed but never sets a cue. For each new utterance, it normalizes the text (§7.1), hashes 1-4 word n-grams with Web Crypto, and checks each group.

| Rule | Behavior |
|---|---|
| Value association | All groups must match in the same utterance |
| Negation | Conservative: no live credit if not, no, never, denies, unsure, unknown, or without appears anywhere earlier in the same utterance. This can miss real credit, and post-call scoring still reviews meaning |
| Correction | A later "actually", "sorry", or "I mean" discards the earlier value in that utterance |
| Retraction | In the next finalized utterance, wrong patient, wrong chart, scratch that, disregard, or that was wrong clears cues from the prior utterance. After acknowledgement, state doesn't reverse: the event is logged, and post-call scoring decides |
| Echo | `isEcho` in §6.7 ignores recognized speech that overlaps Dr. Patel's, including late arrivals. Headphones are recommended |
| Speech lost | With no working speech path, `STT_LOST` pauses ticks and shows "Call on hold". Typing or a restored path resumes the clock |
 Hashing keeps cues out of plain view in page source and API responses. It's obfuscation, not secrecy: with a visible salt, a motivated learner could guess short phrases. That's accepted for a practice tool, and nothing may claim otherwise. Check authenticated REST reads, browser responses, the bundle, and source maps for plain cue text.

These rules reduce false credit, but don't solve negation. Live cues only drive the simulation. Meaning is judged in post-call scoring.

### 6.4 Call sequence

```mermaid
sequenceDiagram
  actor M as Maya
  participant B as Browser machine
  participant DG as Deepgram
  participant API as Route handlers
  participant H as Haiku
  participant DB as Postgres
  M->>API: POST /decision
  API->>DB: Read escalation_rules
  API-->>M: Route result and citation
  B->>API: POST /api/voice/token (attempt, recording, purpose)
  API-->>B: Short-lived token and keyterms
  B->>API: POST /call/start
  API-->>B: Call session and server start
  B->>DG: Open stream
  loop Every 20 s
    B->>API: POST /api/voice/lease renew
  end
  loop Every 500 ms
    M->>DG: Audio
    DG-->>B: Interim transcript
    B->>B: Normalize, match, TICK, update vitals
  end
  B->>API: POST /call with final turn
  API->>H: Scenario facts and state line
  H-->>API: Streamed reply
  API-->>B: SSE, checked sentence by sentence
  B->>M: Text and speech
  M->>B: End call
  B->>API: POST /call/end with event log
  API->>DB: close_attempt_leases
  API->>API: Replay log through machine
  API->>DB: Store server result, score call
  API-->>B: feedbackId
```

### 6.5 Dr. Patel

| Trigger | Line source |
|---|---|
| Call start | Scripted |
| Entering hesitation | Scripted interruption |
| Silence re-prompt | Scripted |
| SBP falls below 90 during baseline | Scripted: Dr. Patel activates Rapid Response |
| Entering stabilizing | Scripted acknowledgement and repeat-back request, with no orders |
| Entering critical | Scripted RRT activation |
| All other turns | Haiku |

The server ignores any vitals sent by the client. It builds the prompt from the `state` enum and approved scenario facts. Because `state` comes from the client, it only selects tone, and the stored result always comes from replay.

Haiku's prompt forbids treatment orders. Each sentence is checked before release, but an allowlist can't catch every unsafe statement, so free conversation stays limited to asking for facts. A sentence containing a number not in the scenario's allowed set, or a treatment word from a blocked list, is replaced by "Stay with me. What's the patient doing right now?", and the event is logged.

Scripted lines reach `speechSynthesis` with no network delay. REQ-NONFUNC-003 is measured from the learner's final turn to the first speech start.

### 6.6 Speech path

| Step | Primary | Fallback 1 | Fallback 2 |
|---|---|---|---|
| Capture | AudioWorklet, 16 kHz linear PCM | Browser recognizer | Typing |
| Recognition | Deepgram nova-3-medical, `interim_results=true`, `endpointing=300` | Web Speech API | None |
| Trigger | Socket open | Socket error or no transcript in 3 s | Web Speech error |

`keyterms` come from all chart labels and values on the scenario, not only scored items, so the list doesn't reveal which facts matter.

The fallback keeps the transcript and machine running, and `sttSource` records the change (REQ-NONFUNC-035). Raw audio is never written to storage (REQ-FUNC-023).

**Hand-off to call.** The recorder stops and releases its lease before Submit is enabled. The call token is requested before `/call/start`, so the call clock doesn't run while waiting. If a release was lost, the old lease clears within `VOICE_LEASE_SEC`, and the screen says another recording is active.

**Backup if short-lived tokens fail:** run a small WebSocket relay on a separate Node host. This is the spec's original proxy design, moved off Vercel.

### 6.7 Replay

`replay(events, cueHashes)` feeds the log through the same machine with no timers. It's deterministic recomputation, **not tamper detection**. A fabricated but consistent log would replay cleanly, so timing is labeled client-reported.

**Echo.** The log keeps every finalized result, and client and replay run the same filter over events in `seq` order, using only earlier events. So a live decision and its replay match. A replay can't prove the timestamps are true, for the same reason as above.

```ts
const GUARD = 500;
type EchoState = {
  tts: Array<{ start: number; end: number|null }>;  // from earlier TTS events
  currentGen: number; genStartMs: number;           // 0 and 0 until the first restart
};
function isEcho(e: Transcript, s: EchoState) {
  if (e.source === 'typed') return false;
  if (e.audioStartMs !== null && e.audioEndMs !== null)
    return s.tts.some(({ start, end }) =>
      e.audioStartMs < (end === null ? Infinity : end + GUARD) && e.audioEndMs > start);
  // No audio timing: only input from a recognizer started after all speech ended counts.
  return e.recognizerGen !== s.currentGen ||
    s.tts.some(({ end }) => end === null || s.genStartMs < end + GUARD);
}
```

**Timed results.** Audio times use the `tMs` clock: Deepgram's `start` and `duration` plus the stream's open time, re-based on reconnect.

**Untimed results.** Arrival time can't separate a late echo from new speech, so Web Speech runs half-duplex. On `TTS_START`, the client calls `abort()` and raises its generation. At least 500 ms after `TTS_END`, it starts a new recognizer and logs `RECOGNIZER_RESTART`. Each callback carries the generation of the instance that produced it, so a late one from an older instance gets no credit, however late it arrives. Learner speech during Dr. Patel's speech is lost on this path. A result with no timing and no generation gets no credit.

If spike 0.6 shows Chrome can't isolate old callbacks, the fallback goes straight to typing.

**`TTS_END` must always arrive.** The client logs it on `end`, `error`, and `cancel`, and after `TTS_WATCHDOG_MS`, because an open interval blocks all voice credit.

**What this doesn't cover.** Speech played aloud can still be picked up as learner audio outside these windows, for example from another device. Headphones reduce this. Post-call scoring reads the logged transcript with echo results removed.

Echo results get no cue credit, aren't sent as learner turns, don't count as the next utterance for retraction, and are left out of the scored transcript. `audioStartMs` above `audioEndMs`, `audioEndMs` above `tMs`, or a restart generation that doesn't increase fails validation. The client sends no `SPEECH` event from speech start until 500 ms after speech ends.

The server rejects a log with `validation` if `callSessionId` doesn't match the attempt, sequence numbers repeat or skip, `tMs` is negative or decreasing, hold events are malformed, or the last `tMs` exceeds server-observed elapsed time plus 5 seconds. A second `END` returns `conflict`. The route comes from the stored decision, never the request. If the replayed final state differs from `clientFinalState`, `replayMismatch = true`, and the attempt goes to review.

---

## 7. Scoring pipeline

```mermaid
flowchart TD
  A[Transcript submitted and locked] --> B[Load approved key, chart lines]
  B --> C[Normalize transcript]
  C --> D[Sonnet structured output]
  D --> E{Valid JSON?}
  E -- No --> R[One retry, then scoring_status failed]
  E -- Yes --> F[Two-step quote check]
  F --> G[Absence check on missed items]
  G --> H[Causal rules: blocked, analysis omitted]
  H --> I[Acuity inversion from quote positions]
  I --> J[Compute C_item and tier]
  J --> K[Store feedback, items, audit row]
```

### 7.1 Normalization

`normalize(text)` first expands contractions (isn't to is not, can't and cannot to can not, n't to not), then lowercases, strips punctuation except the decimal point, collapses spaces, converts number words ("three point one" to "3.1"), and maps listed variants ("k plus" to "k", "milliequivalents" to "meq"). The same function serves live cues, scoring, and quote checks.

### 7.2 Quote check

1. Exact substring match on normalized text.
2. Sliding window of 0.8 to 1.2 times the quote length, using normalized Levenshtein similarity.
3. Pass at 0.86, or 0.90 if the quote contains a number. The numeric token must also match exactly, since a single wrong digit could otherwise pass.
4. On failure, set `verdict = missed` and `needs_review = true`.

### 7.3 Confidence

```text
C_item = 0.50·Similarity + 0.30·Keyword_Coverage + 0.20·Model_Certainty_Proxy
```

| Input | Item has a quote | Item is `missed` with no quote |
|---|---|---|
| Similarity | Best quote-match score | 1.0 if no item keyword is in the transcript, otherwise 0.0 |
| Keyword_Coverage | Share of item keywords found near the quote | Share of item keywords **absent** from the transcript |
| Model_Certainty_Proxy | high 1.0, medium 0.7, low 0.4 | Same mapping |

The model returns a `certainty` field for each item, because the API doesn't provide a usable probability. The mapping is fixed in `constants.ts`.

C_item is an uncalibrated routing heuristic, not a probability. Keyword absence doesn't prove a cue is missing, because paraphrases exist. So a `missed` item with no quote is capped at `standard_sample`: the learner sees it, and it stays in the spot-check queue. If the model says `missed` while keywords are present, the score falls and a person looks at it. Keywords never give credit on their own, because a wrong statement can contain them.

| Example | Similarity | Keywords | Proxy | C_item | Tier |
|---|---|---|---|---|---|
| Absent, high certainty | 1.0 | 1.0 | 1.0 | 1.00 | standard_sample (capped) |
| Keyword present, says missed, medium | 0.0 | 0.5 | 0.7 | 0.29 | priority_review |
| Exact quote, medium | 1.0 | 1.0 | 0.7 | 0.94 | auto_approved |
| Fuzzy quote 0.88, some keywords, medium | 0.88 | 0.5 | 0.7 | 0.73 | standard_sample |

### 7.4 Causal rules

These run in code after model output:

- If a parent is `missed`, each child becomes `blocked_by_unrecognized_cue`.
- If a parent is `covered` or `partial` and an `analyze_cues` child is `missed`, set `analysis_omitted = true`.
- Blocked children don't count as separate gaps in `coverage.criticalGaps`.

If a parent is `needs_review` or `priority_review`, every descendant inherits that hold, so an invented H4 quote can't produce counted H5 or H11 failures. Held items count as "under review" in coverage, and warnings exclude them until resolved. Blocked children get the parent's confidence.

Tier assignment then runs for parent and child. Quote failure forces `priority_review`, and `partial` is capped at `standard_sample`.

### 7.5 Structured output

```ts
const HandoffScore = z.object({
  items: z.array(z.object({
    keyItemId: z.string().uuid(),
    verdict: z.enum(['covered','partial','missed']),
    evidence: z.string(),
    comment: z.string().max(200),
    certainty: z.enum(['high','medium','low']),
  })),
  sbarOrderComment: z.string().max(200),
  cexComments: z.array(z.object({
    domain: z.enum(['setting','organization','communication','content',
                    'clinical_judgment','professionalism']),
    comment: z.string().max(200),
  })).max(3),
});
```

**Request settings (checked against Anthropic's migration guides, Nov 3, 2026).** Confirm in spike 0.2.

| Setting | Sonnet 5.5 | Haiku 5.5 |
|---|---|---|
| `temperature`, `top_p`, `top_k` | Never send. Sonnet returns 400 | Omit |
| Forced `tool_choice` | Never send. Returns 400 | Don't use, since it drops thinking |
| `thinking` | Leave unset. Adaptive is the default; budgets and `disabled` return 400 | Leave unset or `adaptive` |
| Effort | Pin in `output_config.effort`: `medium` for scoring and support check | Pin to `low` for Dr. Patel's latency |
| `max_tokens` | Allow for thinking tokens | Allow for thinking tokens |
| Response parsing | Skip `thinking` blocks | Skip `thinking` blocks |
| Prefill | Don't use | Don't use |

**Run metadata.** `audit_log.request_config` and `feedback.run_metadata` use one shape, written only by `lib/audit.ts`:

```ts
type RunMetadata = { schema: 1; model: string; sdkVersion: string;
  effort: string; thinking: string; maxTokens: number;
  promptVersion: string; promptHash: string };
```

Each scenario, key, config, and prompt revision is stored once in `content_revisions`, keyed by SHA-256. `attempts` holds `scenario_hash`, `key_hash`, and `config_hash` from the start of the attempt, so old results stay traceable after content changes.

A unit test fails if any request builder includes a banned setting. Identical inputs may still give different output, so determinism comes from code, not the model.

**Output validation.** After parsing, code requires exactly one result per expected key item. Duplicate, missing, or unknown IDs fail the run, which goes to the retry path in §14.

The model never returns `blocked_by_unrecognized_cue`, because code sets it. The transcript goes inside `<transcript>` tags, and the prompt says to treat it only as data (REQ-NONFUNC-029).

---

## 8. RAG pipeline

```mermaid
flowchart TD
  Q[Question] --> E[Voyage query embedding]
  E --> S["SQL: filter approved, current, unit, then rank"]
  S --> G{Best cosine below 0.72?}
  G -- Yes --> N[not_covered, no Claude call]
  G -- No --> P1[Pass 1: Sonnet with native citations]
  P1 --> NC{NOT_COVERED?}
  NC -- Yes --> N
  NC -- No --> SP[Split sentences, embed in batch]
  SP --> U{Has citation?}
  U -- No --> X[Unsupported]
  U -- Yes --> P2[Pass 2: Sonnet support check]
  P2 --> V{Verdict}
  V -- supported --> OK[Supported]
  V -- partial or unsupported --> X
  OK --> R[Build Audit Chips]
  X --> H{Any supported sentences?}
  R --> H
  H -- None --> N
  H -- Some, none withheld --> A[answered]
  H -- Some, some withheld --> W[held_for_review, supported text only]
```

Stages:

1. **Filter and rank.** `match_policy_chunks` (§12.3) filters first, computes cosine for all eligible chunks, ranks by `ts_rank_cd` and cosine, then applies RRF(d) = 1/(60 + r_fts) + 1/(60 + r_vec). Chunks absent from full-text results get only the vector term.
2. **Silence gate.** Uses the highest cosine among eligible chunks, not the RRF score.
3. **Pass 1.** Each of the top 6 chunks is a document block titled "Policy title · v3.0 · effective 2026-03-01 · 4 West".
4. **Support.** Every cited sentence goes to Pass 2. Fast track (REQ-FUNC-060) is deferred and isn't built.
5. **Numeric rule.** A regular expression extracts doses, units, and intervals. Each must appear verbatim in the cited chunk.

**Fail closed (REQ-NONFUNC-015):** timeouts, API errors, invalid JSON, or missing citation offsets lead to the `unavailable` state for Pass 1 and to `unsupported` for Pass 2. No unverified text is ever returned.

Chunking (`scripts/import-policies.ts`): split on Markdown headers, one chunk per leaf section, up to 500 tokens, keep `section_path`, `char_start`, and `char_end`. The short mock policies produce about 30 chunks. Offsets refer to `policy_versions.source_md`.

---

## 9. Unit Early Warning

### 9.1 Pure function

```ts
type CueFamily = 'deterioration_recognition'|'handoff_completeness'
               | 'fall_safety'|'medication_safety';

type UnitWarningInputs = {
  unitId: string;
  cues: Array<{
    cueItemId: string; cueFamily: CueFamily; critical: boolean;
    latestByLearner: Array<{ pseudonymId: string; submittedAt: string;
      verdict: Verdict; pendingReview: boolean }>;
  }>;
  incidents: Array<{ reportedAt: string; occurredAt: string; cueFamily: CueFamily }>;
  timezone: string;  // IANA zone of the unit
  feeds: {
    simulationLastAt: string|null;
    incident: { coverageStart: string|null; lastHeartbeatAt: string|null };
  };
  priorSignals: Array<{ cueFamily: CueFamily; signal: 'A'|'B'; firedAt: string }>;
  priorBanners: Array<{ cueFamily: CueFamily; level: 'watch'|'alert'; shownAt: string }>;
};

type SignalState = 'fires'|'quiet'|'insufficient_baseline'|'unavailable';

function evaluateUnitWarning(i: UnitWarningInputs, asOf: Date): UnitWarningResult;
```

It has no database, clock, or model access.

### 9.2 Algorithm

```text
for each cue family F:
  A = false
  for each critical cue c in F:
    rows = latest verdict per learner in (asOf-7d, asOf], excluding pendingReview
    active = count(rows)
    misses = count(verdict in {missed, blocked_by_unrecognized_cue})
    cvi = (misses / active) × 2.0
    if active >= 10 and cvi > 1.20: A = true
  week = unit week containing asOf
  count = incidents in F with reportedAt inside week and <= asOf
  prior = 8 complete weeks before week
  if incident feed stale or no heartbeat: B = unavailable
  else if coverage holds under 8 complete weeks: B = insufficient_baseline
  else if count >= 2 and count > mean(prior) + 2 × max(SD(prior), 1): B = fires
  else B = quiet
  stale = no feed, or feed older than 14 days
  aRecent = A fires, or priorSignals has A for F within 7 days
  bRecent = B fires, or priorSignals has B for F within 7 days
  if not stale and aRecent and bRecent: level = alert
  else if A fires or B fires: level = watch
  else: level = none
  if stale: level = min(level, watch)
  banner = level = alert and no same-level banner for F within 7 days
```

Only `state === 'fires'` counts. Zero incidents in a covered week is a real zero, and coverage comes from feed metadata, not from incident rows. Windows are (asOf − 7 days, asOf], using full timestamps. Unit weeks use the unit's IANA timezone, so daylight-saving changes don't shift them. `priorSignals` and `priorBanners` load from `unit_warnings`, which stores signal states and `banner_shown_at`.

SD is the population standard deviation of the 8 weekly counts. An `active` count under 10 suppresses output for that cue.

### 9.3 Loading and display

`lib/warning/load.ts` builds inputs from the database for a unit. `asOf` is `DEMO_AS_OF` for units with `is_demo = true`, and the current time otherwise. For demo units, it reads only attempts with `is_synthetic_seed = true`, so judge and tester practice can't change the Alert.

Results are saved to `unit_warnings` with inputs summary, thresholds, and rule version.

`lib/warning/display.ts` applies:

- Suppression under 10 active learners
- Rounding to the nearest 5%, with "under 5%" and "over 95%"
- A maximum of 2 banners, with the rest in the list

Only aggregates leave this layer. The early warning API response has no learner IDs (REQ-FUNC-089). The review queue is a separate route, for training oversight only.

### 9.4 Demo check

With 9 of 12 synthetic learners missing the pending-potassium cue: 0.75 × 2.0 = 1.50, above 1.20. Seed the current week's `deterioration_recognition` reports above the threshold. 3 North has fewer than 10 learners, which shows suppression.

---

## 10. Huddle generator

1. Load the warning, then the cue item, its chart lines, and the top approved chunks for that cue.
2. If no eligible chunk passes the 0.72 gate, return `refused`.
3. Call `huddle-generator.v1` on Sonnet with structured output.
4. Verify each citation points to an active policy version. Any failure returns `refused`.
5. Reject output if the script exceeds 110 words, about 45 seconds of speech.
6. Save to `preceptor_weekly_digests` with `kind = 'huddle'`, `status = 'draft'`.
7. Editing marks the draft as changed. `approve` is educator-only. It re-runs the support check on the script and answer keys, confirms each cited version is still current, then stores `content_hash` and `policy_version_ids`, and sets `approved_published`, `approved_by`, and `approved_at`. Any failure blocks publishing.
8. When a cited policy is replaced, `reviewed_needed` is set, and the huddle shows "Policy updated: needs re-review" until an educator republishes it.

```ts
const Huddle = z.object({
  script: z.string(),
  citations: z.array(z.object({ policyVersionId: z.string().uuid(), chunkId: z.string().uuid() })).min(1),
  questions: z.tuple([Question('recognize_analyze'), Question('act')]),
});
```

---

## 11. Back-test

`pnpm backtest --seed 2026` runs in memory, without the database or models.

```mermaid
flowchart LR
  G[Generate 20 timelines] --> M[Apply missing-data mode]
  M --> W[Replay weeks 1 to 26]
  W --> E[evaluateUnitWarning]
  E --> S[Score against hidden truth]
  S --> R[Report and backtest_runs row]
```

| Item | Definition |
|---|---|
| Timeline | 26 weeks, 12 learners, base miss rate about 30%, base incidents about 1 per week per family |
| Injected | Starts between weeks 10 and 18; miss rate and incidents rise over 3-5 weeks; severe event 2-4 weeks after onset |
| True positive | First Alert for the injected family between onset and the event |
| False alarm | Any Alert in a control, or outside that window in an injected timeline |
| Sensitivity | Detected injected timelines / 10 |
| PPV | True positive Alerts / all Alerts |
| False alarm rate | Control Alerts / eligible control weeks × 26. Eligible weeks exclude the 8-week warm-up, so 180, and also report the raw 260 |
| Episodes | Repeat Alerts in one injected problem count once for sensitivity and PPV |
| No Alerts | PPV is reported as not applicable |
| Lead time | Event week minus first Alert week |
| Data latency | Median and maximum of `reported_at - occurred_at` |
| Modes | Full, 10% removed, 30% removed, full Signal B outage |

The generator exports truth separately, and replay passes only `UnitWarningInputs`, so `evaluateUnitWarning` can't see it (REQ-FUNC-103). A test also confirms changing a future week doesn't change an earlier result (REQ-FUNC-102).

The report prints this statement: "The generator and alert rule share assumptions. This tests the logic, not real-world prediction."

---

## 12. Database design

### 12.1 Entity relationships

```mermaid
erDiagram
  units ||--o{ profiles : has
  units ||--o{ scenarios : runs
  units ||--o{ incident_reports : reports
  units ||--o{ unit_warnings : receives
  policies ||--o{ policy_versions : versions
  policy_versions ||--o{ policy_chunks : chunks
  patients ||--o{ chart_lines : contains
  patients ||--o{ scenarios : used_by
  scenarios ||--o{ scoring_keys : scored_by
  scoring_keys ||--o{ scoring_key_items : lists
  scenarios ||--o{ escalation_rules : checks
  scenarios ||--o{ attempts : practiced_in
  profiles ||--o{ attempts : makes
  attempts ||--o{ feedback : yields
  feedback ||--o{ feedback_items : contains
  scoring_key_items ||--o{ feedback_items : judged_by
  feedback_items ||--o{ educator_reviews : reviewed_in
  unit_warnings ||--o{ preceptor_weekly_digests : prompts
  competency_frameworks ||--o{ learner_skill_snapshots : tracks
  profiles ||--o{ qa_answers : asks
```

### 12.2 Schema

This DDL has 29 tables. Drizzle definitions must match it.

```sql
create extension if not exists vector;

create type user_role as enum ('learner','educator','clinical_reviewer','admin');
create type content_status as enum ('draft','approved','retired');
create type verdict as enum ('covered','partial','missed','blocked_by_unrecognized_cue');
create type triage_tier as enum ('auto_approved','standard_sample','priority_review');
create type cue_family as enum ('deterioration_recognition','handoff_completeness','fall_safety','medication_safety');
create type incident_category as enum ('delayed_escalation','missed_lab_followup','handoff_omission','fall','medication_event');
create type warning_level as enum ('none','watch','alert');

create table units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  timezone text not null default 'America/Los_Angeles',
  is_demo boolean not null default true
);

create table profiles (
  id uuid primary key,
  display_name text not null,
  role user_role not null,
  unit_id uuid references units(id),
  notice_accepted_at timestamptz,
  is_synthetic boolean not null default true
);

create table policies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null
);

create table policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references policies(id),
  version text not null,
  effective_date date not null,
  unit_ids uuid[] not null,
  status content_status not null default 'draft',
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  superseded_by uuid references policy_versions(id),
  source_md text not null,
  unique (policy_id, version)
);

create table policy_chunks (
  id uuid primary key default gen_random_uuid(),
  policy_version_id uuid not null references policy_versions(id),
  section_path text not null,
  text text not null,
  char_start int not null,
  char_end int not null,
  tsv tsvector generated always as (to_tsvector('english', text)) stored,
  embedding vector(1024) not null,
  check (char_end > char_start)
);
create index policy_chunks_tsv on policy_chunks using gin (tsv);
create index policy_chunks_version on policy_chunks (policy_version_id);

create table patients (
  id uuid primary key default gen_random_uuid(),
  synthea_id text not null unique,
  display_name text not null,
  fhir_bundle_json jsonb not null,
  chart_json jsonb not null,
  is_synthetic boolean not null default true check (is_synthetic)
);

create table chart_lines (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  line_no int not null,
  section text not null,
  label text not null,
  value text not null,
  fhir_resource_ref text,
  loinc_code text,
  is_abnormal boolean not null default false,
  unique (patient_id, line_no)
);

create table scenarios (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('handoff','escalation')),
  title text not null,
  patient_id uuid not null references patients(id),
  unit_id uuid not null references units(id),
  version text not null,
  status content_status not null default 'draft',
  scenario_json jsonb not null default '{}'
);

create table scenario_secrets (
  scenario_id uuid primary key references scenarios(id),
  cue_json jsonb not null,
  script_json jsonb not null,
  allowed_numbers text[] not null default '{}'
);

create table competency_frameworks (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid references units(id),
  title text not null,
  domains_json jsonb not null
);

create table scoring_keys (
  id uuid primary key default gen_random_uuid(),
  scenario_id uuid not null references scenarios(id),
  purpose text not null check (purpose in ('handoff','escalation_call')),
  version text not null,
  status content_status not null default 'draft'
);

create table scoring_key_items (
  id uuid primary key default gen_random_uuid(),
  key_id uuid not null references scoring_keys(id),
  label text not null,
  sbar_section text not null check (sbar_section in ('S','B','A','R','READBACK')),
  chart_line_id uuid references chart_lines(id),
  critical boolean not null default false,
  urgency_class text not null default 'routine' check (urgency_class in ('intro','routine','urgent')),
  weight numeric not null default 1,
  ncjmm_step text not null check (ncjmm_step in ('recognize_cues','analyze_cues','prioritize_hypotheses','generate_solutions','take_action','evaluate_outcomes')),
  cex_domain text not null check (cex_domain in ('setting','organization','communication','content','clinical_judgment','professionalism')),
  aacn_code text not null,
  cue_family cue_family not null,
  parent_cue_item_id uuid references scoring_key_items(id),
  keywords text[] not null default '{}'
);

create table escalation_rules (
  id uuid primary key default gen_random_uuid(),
  scenario_id uuid not null references scenarios(id),
  decision_point text not null,
  accepted_option_ids text[] not null,
  policy_chunk_id uuid not null references policy_chunks(id)
);

create table attempts (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references profiles(id),
  scenario_id uuid not null references scenarios(id),
  kind text not null check (kind in ('handoff','escalation')),
  status text not null default 'in_progress' check (status in ('in_progress','submitted')),
  scoring_status text not null default 'not_started'
    check (scoring_status in ('not_started','pending','running','succeeded','failed')),
  parent_attempt_id uuid references attempts(id),
  scenario_version text not null default '1.0',
  config_version text not null default '1',
  route_option text,
  call_session_id uuid,
  scenario_hash text,
  key_hash text,
  config_hash text,
  call_started_at timestamptz,
  call_ended_at timestamptz,
  transcript text,
  decisions_json jsonb not null default '{}',
  call_log_json jsonb,
  call_result_json jsonb,
  stt_source text,
  is_synthetic_seed boolean not null default false,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index attempts_scenario_time on attempts (scenario_id, submitted_at);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references attempts(id),
  model text not null,
  prompt_version text not null,
  key_version text not null,
  coverage_json jsonb not null,
  run_metadata jsonb not null default '{}',
  cex_comments_json jsonb not null default '[]',
  acuity_inversion_flagged boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index one_feedback_per_attempt on feedback (attempt_id);

create table feedback_items (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references feedback(id),
  key_item_id uuid not null references scoring_key_items(id),
  verdict verdict not null,
  evidence text,
  evidence_char_start int,
  chart_line_id uuid references chart_lines(id),
  comment text,
  confidence numeric not null check (confidence between 0 and 1),
  triage_tier triage_tier not null,
  analysis_omitted boolean not null default false,
  needs_review boolean not null default false,
  reviewed_at timestamptz
);

create table educator_reviews (
  id uuid primary key default gen_random_uuid(),
  feedback_item_id uuid not null references feedback_items(id),
  educator_id uuid not null references profiles(id),
  override_verdict verdict,
  note text,
  created_at timestamptz not null default now()
);

create table learner_skill_snapshots (
  id uuid primary key default gen_random_uuid(),
  framework_id uuid references competency_frameworks(id),
  learner_id uuid not null references profiles(id),
  ncjmm_step text not null,
  window_days int not null,
  coverage numeric not null,
  taken_at timestamptz not null default now()
);

create table qa_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  question text not null,
  status text not null check (status in ('answered','not_covered','held_for_review','unavailable')),
  verification_method text check (verification_method in ('silence_gate','sonnet_nli_pass2')),
  answer_json jsonb,
  support_json jsonb,
  created_at timestamptz not null default now()
);

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null default gen_random_uuid(),
  actor_id uuid,
  flow text not null,
  model text,
  prompt_version text,
  input_ref text,
  retrieved_chunk_ids uuid[] not null default '{}',
  policy_version_ids uuid[] not null default '{}',
  key_version text,
  verification_method text,
  request_config jsonb not null default '{}',
  output_json jsonb,
  input_tokens int,
  output_tokens int,
  latency_ms int,
  created_at timestamptz not null default now()
);
create index audit_rate on audit_log (actor_id, created_at);

create table incident_reports (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references units(id),
  occurred_at timestamptz not null,
  reported_at timestamptz not null,
  category incident_category not null,
  cue_family cue_family not null,
  severity text not null check (severity in ('no_harm','minor','moderate','severe')),
  shift text not null check (shift in ('day','night')),
  is_synthetic boolean not null default true check (is_synthetic),
  generator_seed int not null,
  source text not null check (source in ('seed','backtest')),
  check (reported_at >= occurred_at),
  check (
    (category in ('delayed_escalation','missed_lab_followup') and cue_family = 'deterioration_recognition')
    or (category = 'handoff_omission' and cue_family = 'handoff_completeness')
    or (category = 'fall' and cue_family = 'fall_safety')
    or (category = 'medication_event' and cue_family = 'medication_safety')
  )
);
create index incidents_unit_time on incident_reports (unit_id, reported_at);

create table action_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null,
  created_at timestamptz not null default now()
);
create index reservations_user_time on action_reservations (user_id, created_at);

create table voice_leases (
  recording_id uuid primary key,   -- one row per recording, kept after it closes
  user_id uuid not null,
  attempt_id uuid not null,
  purpose text not null check (purpose in ('handoff','call')),
  expires_at timestamptz not null,
  closed_at timestamptz
);
create unique index voice_leases_one_open on voice_leases (user_id) where closed_at is null;

create table content_revisions (
  hash text primary key,
  kind text not null check (kind in ('scenario','key','config','prompt')),
  body jsonb not null,
  created_at timestamptz not null default now()
);

create table incident_feed_status (
  unit_id uuid primary key references units(id),
  coverage_start timestamptz not null,
  last_heartbeat_at timestamptz not null
);

create table unit_warnings (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references units(id),
  cue_family cue_family not null,
  level warning_level not null,
  as_of timestamptz not null,
  rule_version text not null,
  summary_json jsonb not null,
  signal_a text not null default 'quiet',
  signal_b text not null default 'quiet',
  banner_shown_at timestamptz,
  responsible_role text not null default 'unit educator',
  created_at timestamptz not null default now(),
  unique (unit_id, cue_family, as_of, rule_version)
);

create table preceptor_weekly_digests (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references units(id),
  warning_id uuid references unit_warnings(id),
  kind text not null default 'huddle' check (kind in ('huddle','weekly_digest')),
  status text not null default 'draft' check (status in ('draft','approved_published')),
  summary_json jsonb not null,
  content_hash text,
  policy_version_ids uuid[] not null default '{}',
  reviewed_needed boolean not null default false,
  created_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (status = 'draft' or (approved_by is not null and approved_at is not null))
);

create table backtest_runs (
  id uuid primary key default gen_random_uuid(),
  seed int not null,
  rule_version text not null,
  config_json jsonb not null,
  metrics_json jsonb not null,
  report_md text not null,
  created_at timestamptz not null default now()
);

create table reviewer_signoffs (
  id uuid primary key default gen_random_uuid(),
  reviewer_id uuid not null references profiles(id),
  license_state text not null,
  item_type text not null,
  item_id uuid not null,
  item_version text not null,
  signed_at timestamptz not null default now()
);
```

### 12.3 Search and approval functions

```sql
create or replace function match_policy_chunks(
  q_embedding vector(1024), q_text text, p_unit uuid, n int default 6
) returns table (
  chunk_id uuid, policy_version_id uuid, section_path text, text text,
  char_start int, char_end int, cosine double precision,
  r_fts bigint, r_vec bigint, rrf double precision
) language sql stable as $$
  with eligible as (
    select c.* from policy_chunks c
    join policy_versions v on v.id = c.policy_version_id
    where v.status = 'approved' and v.superseded_by is null
      and v.unit_ids @> array[p_unit]
  ), vec as (
    select id, 1 - (embedding <=> q_embedding) as cosine,
           row_number() over (order by embedding <=> q_embedding) as r
    from eligible
  ), fts as (
    select id, row_number() over (
             order by ts_rank_cd(tsv, plainto_tsquery('english', q_text)) desc) as r
    from eligible where tsv @@ plainto_tsquery('english', q_text)
  )
  select e.id, e.policy_version_id, e.section_path, e.text, e.char_start, e.char_end,
         v.cosine, f.r, v.r,
         1.0/(60 + v.r) + coalesce(1.0/(60 + f.r), 0) as rrf
  from eligible e join vec v on v.id = e.id left join fts f on f.id = e.id
  order by rrf desc limit n;
$$;

create or replace function best_policy_cosine(q_embedding vector(1024), p_unit uuid)
returns double precision language sql stable as $$
  select max(1 - (c.embedding <=> q_embedding)) from policy_chunks c
  join policy_versions v on v.id = c.policy_version_id
  where v.status = 'approved' and v.superseded_by is null
    and v.unit_ids @> array[p_unit];
$$;

create unique index one_current_version on policy_versions (policy_id)
  where status = 'approved' and superseded_by is null;

create or replace function approve_policy_version(p_version uuid, p_user uuid)
returns void language plpgsql as $$
declare v policy_versions%rowtype;
begin
  select * into v from policy_versions where id = p_version;
  if not found then raise exception 'unknown version'; end if;
  perform 1 from policies where id = v.policy_id for update;
  select * into v from policy_versions where id = p_version;
  if v.status = 'approved' and v.superseded_by is null then return; end if;
  if v.superseded_by is not null or v.status = 'retired' then
    raise exception 'version is superseded or retired';
  end if;
  if v.effective_date > current_date then
    raise exception 'effective date is in the future';
  end if;
  update policy_versions set superseded_by = p_version
   where policy_id = v.policy_id and id <> p_version
     and status = 'approved' and superseded_by is null;
  update policy_versions
     set status = 'approved', approved_by = p_user, approved_at = now()
   where id = p_version;
end $$;

create or replace function reserve_action(p_user uuid, p_kind text)
returns uuid language plpgsql as $$
declare n int; rid uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  select count(*) into n from action_reservations
   where user_id = p_user and created_at > now() - interval '1 hour';
  if n >= 60 then raise exception 'rate_limited'; end if;
  insert into action_reservations (user_id, kind) values (p_user, p_kind) returning id into rid;
  return rid;
end $$;

-- Every lease change takes the same per-user lock. Closure is terminal.
create or replace function acquire_voice_lease(
  p_user uuid, p_attempt uuid, p_recording uuid, p_purpose text)
returns timestamptz language plpgsql as $$
declare cur voice_leases%rowtype; exp timestamptz := now() + interval '60 seconds';
begin
  perform pg_advisory_xact_lock(hashtext('voice' || p_user::text));
  select * into cur from voice_leases where recording_id = p_recording;
  if found then
    if cur.user_id <> p_user or cur.attempt_id <> p_attempt or cur.purpose <> p_purpose then
      raise exception 'lease_mismatch';
    end if;
    if cur.closed_at is not null then
      raise exception 'lease_closed';
    end if;
  end if;
  update voice_leases set closed_at = now()
  where user_id = p_user and recording_id <> p_recording
    and closed_at is null and expires_at <= now();
  if exists (select 1 from voice_leases
             where user_id = p_user and recording_id <> p_recording and closed_at is null) then
    raise exception 'stream_active';
  end if;
  insert into voice_leases (recording_id, user_id, attempt_id, purpose, expires_at)
  values (p_recording, p_user, p_attempt, p_purpose, exp)
  on conflict (recording_id) do update set expires_at = exp;
  return exp;
end $$;

create or replace function renew_voice_lease(p_user uuid, p_recording uuid)
returns boolean language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('voice' || p_user::text));
  update voice_leases set expires_at = now() + interval '60 seconds'
  where user_id = p_user and recording_id = p_recording
    and closed_at is null and expires_at > now();
  return found;
end $$;

-- Only the matching recording closes a lease, so a stale close can't end a newer one.
create or replace function release_voice_lease(p_user uuid, p_recording uuid)
returns boolean language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('voice' || p_user::text));
  update voice_leases set closed_at = now()
  where user_id = p_user and recording_id = p_recording and closed_at is null;
  return found;
end $$;

-- call/end closes by attempt, since a reload gives a call a new recording.
create or replace function close_attempt_leases(p_user uuid, p_attempt uuid)
returns void language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('voice' || p_user::text));
  update voice_leases set closed_at = now()
  where user_id = p_user and attempt_id = p_attempt and closed_at is null;
end $$;

create or replace function deny_audit_change() returns trigger language plpgsql as $$
begin raise exception 'audit_log is append-only'; end $$;
create trigger audit_no_change before update or delete on audit_log
  for each row execute function deny_audit_change();
```

Versions are global to a policy, and `unit_ids` sets their scope. Locking the `policies` row serializes approvals, and the unique index allows one current version per policy. Reapproving the current version does nothing, and reapproving an old one raises an error.

`match_policy_chunks` and `best_policy_cosine` run with the **service role**, since users can't read `policy_chunks`. The route passes the caller's unit from the verified session, never from the request.

### 12.4 Row-level security

```sql
create or replace function app_role() returns user_role language sql stable security definer as $$
  select role from profiles where id = auth.uid() $$;
create or replace function app_unit() returns uuid language sql stable security definer as $$
  select unit_id from profiles where id = auth.uid() $$;

do $$ declare t text; begin
  foreach t in array array['units','profiles','policies','policy_versions','policy_chunks',
    'patients','chart_lines','scenarios','competency_frameworks','scoring_keys',
    'scoring_key_items','escalation_rules','attempts','feedback','feedback_items',
    'educator_reviews','learner_skill_snapshots','preceptor_weekly_digests','qa_answers',
    'audit_log','incident_reports','unit_warnings','backtest_runs','reviewer_signoffs',
    'scenario_secrets','action_reservations','incident_feed_status',
    'voice_leases','content_revisions']
  loop execute format('alter table %I enable row level security', t); end loop;
end $$;

create policy read_units on units for select to authenticated using (true);
create policy self_profile on profiles for select to authenticated
  using (id = auth.uid() or (app_role() = 'educator' and unit_id = app_unit()));

create policy read_policies on policies for select to authenticated using (true);
create policy read_versions on policy_versions for select to authenticated
  using (status = 'approved' and superseded_by is null and app_unit() = any(unit_ids));
create policy read_patients on patients for select to authenticated
  using (exists (select 1 from scenarios s where s.patient_id = patients.id
    and s.status = 'approved' and s.unit_id = app_unit()));
create policy read_lines on chart_lines for select to authenticated
  using (exists (select 1 from scenarios s where s.patient_id = chart_lines.patient_id
    and s.status = 'approved' and s.unit_id = app_unit()));
create policy read_scenarios on scenarios for select to authenticated
  using (status = 'approved' and unit_id = app_unit());

create policy own_attempts on attempts for select to authenticated
  using (learner_id = auth.uid() or (app_role() = 'educator' and exists (
    select 1 from scenarios s where s.id = scenario_id and s.unit_id = app_unit())));
create policy own_feedback on feedback for select to authenticated
  using (exists (select 1 from attempts a where a.id = attempt_id));
create policy visible_items on feedback_items for select to authenticated
  using (exists (select 1 from feedback f where f.id = feedback_id)
    and (triage_tier <> 'priority_review' or reviewed_at is not null or app_role() = 'educator'));
create policy educator_reviews_read on educator_reviews for select to authenticated
  using (app_role() = 'educator' and exists (
    select 1 from feedback_items i
    join feedback f on f.id = i.feedback_id
    join attempts a on a.id = f.attempt_id
    join scenarios s on s.id = a.scenario_id
    where i.id = feedback_item_id and s.unit_id = app_unit()));
create policy own_answers on qa_answers for select to authenticated
  using (user_id = auth.uid());
create policy own_snapshots on learner_skill_snapshots for select to authenticated
  using (learner_id = auth.uid());

create policy unit_incidents on incident_reports for select to authenticated
  using (app_role() = 'educator' and unit_id = app_unit());
create policy unit_warnings_read on unit_warnings for select to authenticated
  using (app_role() = 'educator' and unit_id = app_unit());
create policy unit_digests on preceptor_weekly_digests for select to authenticated
  using ((app_role() = 'educator' and unit_id = app_unit())
    or (status = 'approved_published' and unit_id = app_unit()));
```

`scenario_json` holds display data only. Cues, scripts, and allowed numbers live in `scenario_secrets`.

No `authenticated` policy exists for `scenario_secrets`, `action_reservations`, `incident_feed_status`, `voice_leases`, `content_revisions`, `policy_chunks`, `scoring_keys`, `scoring_key_items`, `escalation_rules`, `audit_log`, `backtest_runs`, `competency_frameworks`, or `reviewer_signoffs`. Those are server-only, which keeps scoring keys out of browser reach (REQ-FUNC-020). All writes go through route handlers with the service role. RLS doesn't protect those writes, so each route must check the caller's ownership and unit in code, and tests must use two educators and two learners against direct database and API calls.

---

## 13. Security design

| Threat | Control |
|---|---|
| Key exposure | Server-only variables; CI scans repo and client bundle |
| Learner reads key before submitting | No RLS read; hashed cues only; results route requires `submitted` |
| Prompt injection in a transcript or question | Delimited data, fixed prompts, schema output, code-owned verdict rules, no model tools |
| Patel invents vitals | Sentence check against allowed numbers |
| Real PHI entered | Notice on first sign-in and warning text on inputs. The system can't guarantee detection, so this stays a stated limitation |
| Runaway spend | Rate limiter plus provider caps |
| Misuse for discipline | No employer export, aggregate-only warnings, and an on-screen notice |

**Rate limit.** Route handlers call `reserve_action(user, kind)` before any provider call. It inserts into `action_reservations` under a per-user advisory lock, so concurrent requests can't exceed 60 in the hour. Failed actions still count; an automatic retry reuses the same action ID. Audit rows keep per-call detail through `request_id`. `acquire_voice_lease` admits one active **recording** per user before any token is issued. A different `recordingId` is refused, even on the same attempt, so two tabs can't both stream. The same `recordingId` is a reconnect or a duplicate token request, and renews. A recording is bound to its attempt and purpose, and a change returns `lease_mismatch`. The client renews every 20 s, and a crashed browser's lease expires after `VOICE_LEASE_SEC`.

Each recording keeps its own row, so closure outlasts later recordings: a closed ID can never reopen, and an expired one that lost its place is closed too. All four lease functions take the same per-user lock. `release_voice_lease` closes only a matching recording. `call/end` uses `close_attempt_leases`, because a reload gives the call a new `recordingId`. Rows stay as long as the attempt.

**Limit of this design.** Deepgram's token only has to be valid when the socket opens, and an open connection continues after it expires. So the lease limits new streams, and the browser closes the socket at the ceiling, but a modified client could keep streaming. That's not a hard server limit. Provider spend caps are the backstop. If a hard limit is needed, use the relay in §6.6, and confirm behavior in spike 0.4.

 `MODEL_KILL_SWITCH=true` stops new provider work, for cases where a vendor lacks a hard cap.

---

## 14. Failure handling

| Failure | Behavior |
|---|---|
| Deepgram down | Web Speech, then typing, with the attempt kept |
| Haiku timeout or error | Scripted fallback line; call continues |
| Sonnet scoring fails or returns invalid output | One automatic retry, then `scoring_status = failed`. The page shows "Scoring delayed", with a retry through `/rescore` |
| Voyage down | `unavailable` state; no text generated |
| Pass 1 fails | `unavailable` state, no text |
| Pass 2 fails | Sentence withheld (§8) |
| Incident feed missing | Maximum level Watch, with a notice |
| Supabase paused | `/api/health` fails; keep-alive prevents this |
| `DEMO_MODE=true` | Recorded model responses, and a visible "Replay" label |

---

## 15. Testing

| Layer | Tool | Covers |
|---|---|---|
| Unit | Vitest | Normalization, quote boundaries (0.8599, 0.86, 0.90), confidence, causal rules, machine at 14.5, 15, 29.5, 30 s, vitals, NEWS2, cue hashes, CVI at 1.20, Signal B, Watch and Alert, suppression at 9 and 10, rounding |
| Database | Vitest on local Supabase | RLS for each role, audit immutability, supersede transaction, `is_synthetic` checks, search filters |
| Model | `pnpm eval` | Golden questions and transcripts, reported as an engineering benchmark |
| Back-test | `pnpm backtest` | §11 report |
| End-to-end | Playwright | Learner loop, refusal, Alert to approved huddle, in demo mode |
| Performance | `pnpm eval --latency` | REQ-NONFUNC-001 to 010, from audit log timing |
| Security | CI | Secret scan, bundle scan |

---

## 16. Requirement coverage

| Requirements | Design section |
|---|---|
| REQ-FUNC-001 to 009 | §3, §5.1, §12.4 |
| REQ-FUNC-010 to 017 | §3, §12.2 |
| REQ-FUNC-018 to 024 | §3, §5.2, §6.6, §7.1 |
| REQ-FUNC-025 to 037 | §5.3, §7 |
| REQ-FUNC-038 to 053 | §5.4, §6 |
| REQ-FUNC-054 to 065 | §5.5, §8, §12.3 |
| REQ-FUNC-066 to 069 | §7.3, §7.4, §12.4 |
| REQ-FUNC-070 to 074 | §9, §12.2 |
| REQ-FUNC-075 to 092 | §5.6, §9 |
| REQ-FUNC-093 to 099 | §5.6, §10 |
| REQ-FUNC-100 to 107 | §11 |
| REQ-FUNC-108 to 112 | §15 |
| REQ-FUNC-113 to 121 | §2, §12, §14 |
| REQ-FUNC-122 to 131 | §5.2, §6, §7, §9.3, §10 |
| REQ-NONFUNC-001 to 010 | §6, §8, §15 |
| REQ-NONFUNC-011 to 015 | §8, §15 |
| REQ-NONFUNC-016 to 021 | §6, §9 |
| REQ-NONFUNC-022 to 030 | §7.5, §12, §13 |
| REQ-NONFUNC-031 to 033 | §3, §6.5 |
| REQ-NONFUNC-034 to 042 | §2, §14, §15 |

---

## 17. Day-1 spikes

Run each before building on it. Any failure comes back as a design change.

| Spike | Pass condition | If it fails |
|---|---|---|
| Model IDs and SDK | Sonnet and Haiku respond; pin the SDK. The docs name 0.137.0 as the fallback | Pin the fallback |
| Citations plus structured output | Confirm the two-call need, and that citations return usable offsets | Use chunk-level citations |
| Deepgram short-lived token | Browser streams for 60 s with nova-3-medical, and term boosting works on that model. Also try same-attempt tabs, repeated tokens, a crash, and a stream past the ceiling, and confirm `start` and `duration` on finalized results | Use the relay in §6.6 |
| Voyage embeddings | 1024-dimension output, with query and document modes | Adjust the client |
| Browser speech synthesis | Speech starts under 1.5 s from a scripted line | Show text first |
| Web Speech isolation | After `abort()` during speech, old callbacks can be identified by generation and a restart hears new input. Check late callbacks, cancelled speech, and interrupted speech | Skip Web Speech, and fall back to typing |
| Vercel plan | Confirm the free plan's terms allow this use, and SSE streams work | Move plan or host |
| Synthea | Generates Bed 12 base bundle | Use a hand-built synthetic bundle, tagged the same way |

---

## 18. Items left for Phase 6

| Item | Note |
|---|---|
| Bed 12 route data | Both call routes are accepted, per `09` §2 and `06a` §6 |
| 11-item scoring key | Drafted in `05a` §2; Phase 6 seeds it |
| Remaining chart lines | Lines #8, #9, #11, and #14 are the only fixed ones |
| Cue phrases and allowed numbers | Needed by §6.3 and §6.5 |
