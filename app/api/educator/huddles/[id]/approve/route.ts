// POST /api/educator/huddles/:id/approve — ticket E6 (F098, F128 lean). Owner only; needs the confirmation.
import { withApi } from '@/lib/api';
import { huddleApproveHandler, huddleApproveOptions } from '@/lib/huddle';

export const POST = withApi(huddleApproveOptions, huddleApproveHandler);
