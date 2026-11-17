// Ticket B4. The only module that imports the Anthropic SDK (tests/unit/routes-guard.test.ts, L1.2).
// Server-only. Callers never construct the client themselves: retries are off here, so "one retry"
// in lib/scoring.ts means at most two requests, each audited by lib/audit.ts.

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

/** SDK retries off (its default is 2); one timeout per request, in milliseconds. */
export function createAnthropicClient(apiKey: string, timeoutMs: number) {
  if (typeof window !== 'undefined') throw new Error('lib/ai/anthropic.ts is server-only.');
  return new Anthropic({ apiKey, maxRetries: 0, timeout: timeoutMs });
}

/** Structured-output format for `output_config.format` from a zod schema. */
export const jsonOutputFormat = zodOutputFormat;
