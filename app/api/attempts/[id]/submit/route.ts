// POST /api/attempts/:id/submit — ticket A5 (REQ-FUNC-021): stores the transcript and locks the attempt.
// No scoring and no model call yet; ticket B4 extends this route. Logic lives in lib/attempts.ts.
import { withApi } from '@/lib/api';
import { submitAttemptHandler, submitAttemptOptions } from '@/lib/attempts';

export const POST = withApi(submitAttemptOptions, submitAttemptHandler);
