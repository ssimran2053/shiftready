// POST /api/account/password — ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Logic: lib/account-routes.ts.
import { withApi } from '@/lib/api';
import { passwordHandler, passwordOptions } from '@/lib/account-routes';

export const POST = withApi(passwordOptions, passwordHandler);
