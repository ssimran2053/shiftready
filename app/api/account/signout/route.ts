// POST /api/account/signout — ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Logic: lib/account-routes.ts.
import { withApi } from '@/lib/api';
import { signoutHandler, signoutOptions } from '@/lib/account-routes';

export const POST = withApi(signoutOptions, signoutHandler);
