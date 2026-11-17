// POST /api/attempts/:id/rescore — ticket B4 (REQ-FUNC-027, SDD §5.2): scores again from `failed`.
// Logic lives in lib/scoring.ts.
import { withApi } from '@/lib/api';
import { assertScoringConfig, rescoreHandler, rescoreOptions } from '@/lib/scoring';

// SCORING_MAX_DURATION_S in lib/scoring.ts (a demo default). Next needs a literal here.
export const maxDuration = 90;

assertScoringConfig();

export const POST = withApi(rescoreOptions, rescoreHandler);
