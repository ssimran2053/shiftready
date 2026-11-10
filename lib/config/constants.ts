/**
 * Locked system constants. Source: docs/03_SRS.md §3.
 * Changing any value needs Sim's approval, a docs/CHANGELOG.md entry,
 * an update to tests/unit/constants.lock.test.ts, and a full back-test run.
 */
export const C = Object.freeze({
  // Scoring
  TAU_FUZZY_DEFAULT: 0.86,
  TAU_FUZZY_NUMERIC: 0.9,
  CONF_AUTO: 0.92,
  CONF_REVIEW: 0.7,
  CONF_WEIGHTS: Object.freeze({ similarity: 0.5, keywordCoverage: 0.3, modelProxy: 0.2 }),
  CERTAINTY_MAP: Object.freeze({ high: 1.0, medium: 0.7, low: 0.4 }),
  // Policy retrieval
  RRF_K: 60,
  RETRIEVAL_TOP_N: 6,
  SIM_GATE: 0.72,
  SIM_FAST_TRACK: 0.88,
  CHUNK_MAX_TOKENS: 500,
  // Unit Early Warning
  WEIGHT_CRITICAL: 2.0,
  CVI_THRESHOLD: 1.2,
  CVI_WINDOW_DAYS: 7,
  MIN_GROUP_SIZE: 10,
  PERCENT_ROUNDING: 5,
  INCIDENT_BASELINE_WEEKS: 8,
  INCIDENT_SD_MULTIPLIER: 2,
  INCIDENT_MIN_SD: 1,
  INCIDENT_MIN_COUNT: 2,
  ALERT_PAIRING_DAYS: 7,
  ALERT_COOLDOWN_DAYS: 7,
  FEED_STALE_DAYS: 14,
  // Huddle
  HUDDLE_MAX_WORDS: 110,
  // Limits
  RATE_LIMIT_PER_HOUR: 60,
});
export type Constants = typeof C;
