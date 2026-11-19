// POST /api/account/username — ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Logic: lib/account-routes.ts.
import { withApi } from '@/lib/api';
import { usernameHandler, usernameOptions } from '@/lib/account-routes';

export const POST = withApi(usernameOptions, usernameHandler);
