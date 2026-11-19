// POST /api/educator/huddles/:id/revise — ticket E6 (F128 lean; plan revision 2). Owner only, no model call:
// returns an approved or stale huddle to draft with the excerpts the policy files give today.
import { withApi } from '@/lib/api';
import { huddleReviseHandler, huddleReviseOptions } from '@/lib/huddle';

export const POST = withApi(huddleReviseOptions, huddleReviseHandler);
