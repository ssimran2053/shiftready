// GET /api/educator/reviews?unitId= and POST /api/educator/reviews — ticket B6 (F068, F069).
// Logic lives in lib/reviews.ts so it is tested without Next.
import { withApi } from '@/lib/api';
import { reviewPostHandler, reviewPostOptions, reviewQueueHandler, reviewQueueOptions } from '@/lib/reviews';

export const GET = withApi(reviewQueueOptions, reviewQueueHandler);
export const POST = withApi(reviewPostOptions, reviewPostHandler);
