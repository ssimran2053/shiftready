// GET /api/health — ticket L1.3 (F116). Public. Reports service status with no secrets or detail.
// It runs one trivial query so a paused database shows as a failure (SDD §14).
import { ApiFailure, withApi } from '@/lib/api';

export const GET = withApi({ role: 'public' }, async ({ sql }) => {
  try {
    await sql`select 1`;
  } catch {
    throw new ApiFailure('upstream', 'Service unavailable.');
  }
  return { status: 'ok' };
});
