// GET /api/educator/unit-warnings?unitId= — ticket E4 (F125). Logic lives in lib/warning/api.ts so it is tested without Next.
import { withApi } from '@/lib/api';
import { unitWarningsHandler, unitWarningsOptions } from '@/lib/warning/api';

export const GET = withApi(unitWarningsOptions, unitWarningsHandler);
