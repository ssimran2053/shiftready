// Ticket L1.2 (N026). Model-action admission: per-user 60 per hour (SDD reserve_action) plus the
// shared budget estimate and kill switch (migration 0002). All arithmetic and locking is in SQL,
// so it holds across concurrent requests and application instances.
// The budget is an estimate from configured prices. It is not a guaranteed dollar cap.

import type { Sql } from '@/lib/db';

export const LIMIT_CODES = [
  'rate_limited',
  'model_paused',
  'budget_exhausted',
  'invalid_amount',
  'input_too_large',
  'attempts_exhausted',
  'unknown_action',
  'settlement_conflict',
] as const;
export type LimitCode = (typeof LIMIT_CODES)[number];

export class LimitError extends Error {
  constructor(public readonly code: LimitCode) {
    super(code);
  }
}

/** Maps a database exception raised by the 0002 functions to a LimitError. Other errors pass through. */
export function asLimitError(err: unknown): unknown {
  if (err instanceof LimitError) return err;
  const m = err instanceof Error ? err.message : '';
  const code = LIMIT_CODES.find((c) => m.includes(c));
  return code ? new LimitError(code) : err;
}

/**
 * Worst-case bounds for one model action. The route supplies them; B4 must establish that they cover
 * every billed token (CHANGELOG 2026-11-13, decision D9). `attempts` includes the one allowed retry.
 */
export type ModelBounds = { model: string; maxInputTokens: number; maxOutputTokens: number; attempts: number };

const positiveInt = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

export function killSwitchOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.MODEL_KILL_SWITCH === 'true';
}

/** Reserves one action. Throws LimitError; nothing is reserved when it throws. Returns the action id. */
export async function reserveModelAction(
  sql: Sql,
  a: { userId: string; kind: string; bounds: ModelBounds },
  env: Record<string, string | undefined> = process.env,
): Promise<string> {
  if (killSwitchOn(env)) throw new LimitError('model_paused');
  const b = a.bounds;
  if (!positiveInt(b.maxInputTokens) || !positiveInt(b.maxOutputTokens) || !positiveInt(b.attempts) || !b.model || !a.kind) {
    throw new LimitError('invalid_amount');
  }
  try {
    const rows = await sql<{ id: string }[]>`
      select reserve_model_action(${a.userId}::uuid, ${a.kind}, ${b.model},
                                  ${b.maxInputTokens}::bigint, ${b.maxOutputTokens}::bigint, ${b.attempts}::int) as id`;
    return rows[0]!.id;
  } catch (err) {
    throw asLimitError(err);
  }
}

/** Durable marker before a provider attempt. Throws if the action is unknown, settled, or out of attempts. */
export async function startModelAttempt(sql: Sql, actionId: string): Promise<number> {
  try {
    const rows = await sql<{ n: number }[]>`select start_model_attempt(${actionId}::uuid) as n`;
    return rows[0]!.n;
  } catch (err) {
    throw asLimitError(err);
  }
}

export async function modelCostMicroUsd(sql: Sql, model: string, inputTokens: number, outputTokens: number): Promise<bigint> {
  try {
    const rows = await sql<{ c: string }[]>`
      select model_cost_microusd(${model}, ${inputTokens}::bigint, ${outputTokens}::bigint)::text as c`;
    return BigInt(rows[0]!.c);
  } catch (err) {
    throw asLimitError(err);
  }
}

export type Settlement = 'settled' | 'settled_over_reservation' | 'unchanged';

/** First settlement wins; the same value again is 'unchanged'; a different value throws settlement_conflict. */
export async function settleModelAction(sql: Sql, actionId: string, actualMicroUsd: bigint): Promise<Settlement> {
  if (typeof actualMicroUsd !== 'bigint' || actualMicroUsd < 0n) throw new LimitError('invalid_amount');
  try {
    const rows = await sql<{ s: Settlement }[]>`
      select settle_model_action(${actionId}::uuid, ${actualMicroUsd.toString()}::bigint) as s`;
    return rows[0]!.s;
  } catch (err) {
    throw asLimitError(err);
  }
}
