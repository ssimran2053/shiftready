// Ticket E4. Route wiring for GET /api/educator/unit-warnings?unitId= (SDD §5.1, §5.6).
// Kept out of load.ts so the seed script doesn't load lib/api.ts. Read-only: the handler never writes.

import { z } from 'zod';
import { ApiFailure, type ApiContext, type ApiOptions } from '@/lib/api';
import { isUuid } from '@/lib/auth';
import { readUnitWarnings, WARNINGS_UNAVAILABLE, type UnitWarningsRes } from './load';

export const unitWarningsInput = z.strictObject({ unitId: z.string().refine(isUuid) });
type Input = z.infer<typeof unitWarningsInput>;

/** Educator only, and only the educator's own unit (unit guard). */
export const unitWarningsOptions = {
  role: 'educator',
  input: unitWarningsInput,
  unitGuard: true,
} as const satisfies ApiOptions<Input, 'educator'>;

export async function unitWarningsHandler(ctx: ApiContext<Input, 'educator'>): Promise<UnitWarningsRes> {
  // The unit comes from the session; the guard has already checked that input.unitId equals it.
  const r = await readUnitWarnings(ctx.sql, ctx.session);
  if (r.status === 'unavailable') throw new ApiFailure('upstream', WARNINGS_UNAVAILABLE);
  return r.res;
}
