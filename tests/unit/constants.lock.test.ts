import { describe, expect, it } from 'vitest';
import { C } from '@/lib/config/constants';

// Pins every safety constant to docs/03_SRS.md §3. Do not edit to make another test pass.
describe('locked constants', () => {
  it('match the SRS', () => {
    expect(C).toEqual({
      TAU_FUZZY_DEFAULT: 0.86, TAU_FUZZY_NUMERIC: 0.9,
      CONF_AUTO: 0.92, CONF_REVIEW: 0.7,
      CONF_WEIGHTS: { similarity: 0.5, keywordCoverage: 0.3, modelProxy: 0.2 },
      CERTAINTY_MAP: { high: 1.0, medium: 0.7, low: 0.4 },
      RRF_K: 60, RETRIEVAL_TOP_N: 6, SIM_GATE: 0.72, SIM_FAST_TRACK: 0.88, CHUNK_MAX_TOKENS: 500,
      WEIGHT_CRITICAL: 2.0, CVI_THRESHOLD: 1.2, CVI_WINDOW_DAYS: 7, MIN_GROUP_SIZE: 10,
      PERCENT_ROUNDING: 5, INCIDENT_BASELINE_WEEKS: 8, INCIDENT_SD_MULTIPLIER: 2,
      INCIDENT_MIN_SD: 1, INCIDENT_MIN_COUNT: 2, ALERT_PAIRING_DAYS: 7, ALERT_COOLDOWN_DAYS: 7,
      FEED_STALE_DAYS: 14, HUDDLE_MAX_WORDS: 110, RATE_LIMIT_PER_HOUR: 60,
    });
  });
  it('are frozen', () => {
    expect(Object.isFrozen(C)).toBe(true);
    expect(Object.isFrozen(C.CONF_WEIGHTS)).toBe(true);
  });
});
