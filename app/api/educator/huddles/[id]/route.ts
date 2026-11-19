// PATCH /api/educator/huddles/:id — ticket E6 (F097). Owner only; conditional on the revision the educator saw.
import { withApi } from '@/lib/api';
import { huddleSaveHandler, huddleSaveOptions } from '@/lib/huddle';

export const PATCH = withApi(huddleSaveOptions, huddleSaveHandler);
