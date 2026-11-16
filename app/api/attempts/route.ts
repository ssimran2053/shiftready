// POST /api/attempts — ticket A5 (REQ-FUNC-018, 037). Logic lives in lib/attempts.ts so it is tested without Next.
import { withApi } from '@/lib/api';
import { startAttemptHandler, startAttemptOptions } from '@/lib/attempts';

export const POST = withApi(startAttemptOptions, startAttemptHandler);
