// POST /api/educator/huddle-generate — ticket E6 (F093 to F096, F099). Logic lives in lib/huddle.ts.
// One provider request at most; the same ceiling as scoring covers the 30 s provider timeout.
import { withApi } from '@/lib/api';
import { huddleGenerateHandler, huddleGenerateOptions } from '@/lib/huddle';

export const maxDuration = 90;
export const POST = withApi(huddleGenerateOptions, huddleGenerateHandler);
