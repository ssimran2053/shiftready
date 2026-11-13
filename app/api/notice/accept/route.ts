// POST /api/notice/accept — ticket L1.2 (F008). Logic lives in lib/api.ts so it is tested without Next.
import { noticeAcceptHandler, noticeAcceptOptions, withApi } from '@/lib/api';

export const POST = withApi(noticeAcceptOptions, noticeAcceptHandler);
