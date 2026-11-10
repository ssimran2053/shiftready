// Types for the Unit Early Warning. Source: docs/04_SDD_and_Architecture.md §9.1.

export const CUE_FAMILIES = [
  'deterioration_recognition',
  'handoff_completeness',
  'fall_safety',
  'medication_safety',
] as const;
export type CueFamily = (typeof CUE_FAMILIES)[number];

export type Verdict = 'covered' | 'partial' | 'missed' | 'blocked_by_unrecognized_cue';

export type IncidentCategory =
  | 'delayed_escalation'
  | 'missed_lab_followup'
  | 'handoff_omission'
  | 'fall'
  | 'medication_event';

/** Fixed category-to-family map. SRS §6.4, REQ-FUNC-073. */
export const CATEGORY_FAMILY: Readonly<Record<IncidentCategory, CueFamily>> = Object.freeze({
  delayed_escalation: 'deterioration_recognition',
  missed_lab_followup: 'deterioration_recognition',
  handoff_omission: 'handoff_completeness',
  fall: 'fall_safety',
  medication_event: 'medication_safety',
});

export type UnitWarningInputs = {
  unitId: string;
  cues: Array<{
    cueItemId: string;
    cueFamily: CueFamily;
    critical: boolean;
    latestByLearner: Array<{
      pseudonymId: string;
      submittedAt: string;
      verdict: Verdict;
      pendingReview: boolean;
    }>;
  }>;
  incidents: Array<{ reportedAt: string; occurredAt: string; cueFamily: CueFamily }>;
  /** IANA zone of the unit, e.g. "America/Los_Angeles". */
  timezone: string;
  feeds: {
    simulationLastAt: string | null;
    incident: { coverageStart: string | null; lastHeartbeatAt: string | null };
  };
  priorSignals: Array<{ cueFamily: CueFamily; signal: 'A' | 'B'; firedAt: string }>;
  priorBanners: Array<{ cueFamily: CueFamily; level: 'watch' | 'alert'; shownAt: string }>;
};

export type SignalState = 'fires' | 'quiet' | 'insufficient_baseline' | 'unavailable';
export type WarningLevel = 'none' | 'watch' | 'alert';
export type FeedName = 'simulation' | 'incident';

export type CueResult = {
  cueItemId: string;
  /** Learners whose latest attempt in the window counts toward CVI. */
  active: number;
  misses: number;
  partials: number;
  /** Learners left out because their result is still waiting for educator review. */
  excludedPendingReview: number;
  /** (misses / active) × WEIGHT_CRITICAL, or null when active is 0. */
  cvi: number | null;
  fires: boolean;
  /** True when active < MIN_GROUP_SIZE, so the cue can't fire and must not be displayed. */
  belowMinGroup: boolean;
};

export type SignalBResult = {
  state: SignalState;
  weekStart: string; // ISO instant of the unit week start (local Monday 00:00)
  count: number;
  baselineWeeklyCounts: number[]; // oldest first; empty when not computed
  baselineMean: number | null;
  baselineSd: number | null;
  /** count must be strictly above this, and ≥ INCIDENT_MIN_COUNT, to fire. */
  threshold: number | null;
};

export type FamilyResult = {
  cueFamily: CueFamily;
  level: WarningLevel;
  signalA: { state: SignalState; cues: CueResult[] };
  signalB: SignalBResult;
  aRecent: boolean;
  bRecent: boolean;
  /** True when this evaluation should raise a new banner (Alert, not in cooldown). */
  banner: boolean;
};

export type UnitWarningResult = {
  unitId: string;
  asOf: string;
  ruleVersion: string;
  stale: boolean;
  missingFeeds: FeedName[];
  families: FamilyResult[];
};
