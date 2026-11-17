// POST /api/attempts/:id/submit — tickets A5 (REQ-FUNC-021) and B4 (REQ-FUNC-025, 026, 027, 129).
// Stores and locks the transcript, then scores it. Logic lives in lib/attempts.ts and lib/scoring.ts.
import { withApi } from '@/lib/api';
import { submitAttemptHandler, submitAttemptOptions } from '@/lib/attempts';
import { assertScoringConfig } from '@/lib/scoring';

// SCORING_MAX_DURATION_S in lib/scoring.ts (a demo default). Next needs a literal here.
export const maxDuration = 90;

assertScoringConfig();

export const POST = withApi(submitAttemptOptions, submitAttemptHandler);
