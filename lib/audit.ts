// Ticket L1.2 (F113, F115). The single writer of audit_log and the only way to reach a model provider.
// Handlers pass a provider function to runModelAction; they never call an SDK or audit_log themselves.
//
// Order for each action: check bounds → reserve (lib/rate-limit.ts) → for each attempt: durable
// attempt marker → provider → exactly one audit_log row → settle if every attempt's cost is known.
// If an audit row can't be written after a provider call, the result is withheld and the
// reservation is kept. model_usage.attempts_started > audit rows for the request_id shows the gap.

import type { Sql } from '@/lib/db';
import {
  LimitError,
  modelCostMicroUsd,
  reserveModelAction,
  settleModelAction,
  startModelAttempt,
  type ModelBounds,
} from '@/lib/rate-limit';

/** SDD §7: one shape for audit_log.request_config and feedback.run_metadata. */
export type RunMetadata = {
  schema: 1;
  model: string;
  sdkVersion: string;
  effort: string;
  thinking: string;
  maxTokens: number;
  promptVersion: string;
  promptHash: string;
};

export type Usage = { inputTokens: number; outputTokens: number };
/** What one provider attempt returns. `usage` must count every billed token; without it the cost is unknown. */
export type ProviderResult = { output: unknown; usage?: Usage };
export type Provider = (attempt: number) => Promise<ProviderResult>;

/**
 * A provider failure that still reports usage (for example a response that failed validation).
 * `final` (ticket B4): the attempt is audited as usual, then the action stops with no further attempt,
 * for a run that no longer owns its attempt (RunSupersededError in lib/scoring.ts).
 */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly usage?: Usage,
    public readonly final: boolean = false,
  ) {
    super(message);
  }
}

export class ModelActionError extends Error {
  constructor(
    public readonly reason: 'provider_failed' | 'audit_failed' | 'attempt_marker_failed',
    public readonly actionId: string,
  ) {
    super(reason);
  }
}

export type ModelActionSpec = {
  actorId: string;
  /** audit_log.flow and action_reservations.kind, for example 'handoff_score'. */
  flow: string;
  bounds: ModelBounds;
  /** Billed input tokens of this exact request, measured by the caller before any provider call. */
  inputTokens: number;
  runMetadata: RunMetadata;
  keyVersion?: string | null;
  inputRef?: string | null;
  verificationMethod?: string | null;
  /** Return false to treat a returned output as a failed attempt (output validation, SDD §7). */
  accept?: (output: unknown) => boolean;
};

export type AuditRow = {
  requestId: string;
  actorId: string;
  flow: string;
  model: string;
  promptVersion: string;
  inputRef: string | null;
  keyVersion: string | null;
  verificationMethod: string | null;
  requestConfig: RunMetadata;
  output: { attempt: number; ok: boolean; output?: unknown; error?: string };
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
};

/** The only insert into audit_log. Not exported: use runModelAction. */
async function writeAudit(sql: Sql, r: AuditRow): Promise<void> {
  await sql`
    insert into audit_log (request_id, actor_id, flow, model, prompt_version, input_ref, key_version,
                           verification_method, request_config, output_json, input_tokens, output_tokens, latency_ms)
    values (${r.requestId}, ${r.actorId}, ${r.flow}, ${r.model}, ${r.promptVersion}, ${r.inputRef}, ${r.keyVersion},
            ${r.verificationMethod}, ${sql.json(r.requestConfig)}, ${sql.json(JSON.parse(JSON.stringify(r.output)))},
            ${r.inputTokens}, ${r.outputTokens}, ${r.latencyMs})`;
}

export type ModelActionDeps = {
  reserve: typeof reserveModelAction;
  startAttempt: typeof startModelAttempt;
  writeAudit: (sql: Sql, r: AuditRow) => Promise<void>;
  cost: typeof modelCostMicroUsd;
  settle: typeof settleModelAction;
  log: (message: string, detail?: unknown) => void;
  env: Record<string, string | undefined>;
};

const defaults = (): ModelActionDeps => ({
  reserve: reserveModelAction,
  startAttempt: startModelAttempt,
  writeAudit,
  cost: modelCostMicroUsd,
  settle: settleModelAction,
  log: (message, detail) => console.error(`[model-action] ${message}`, detail ?? ''),
  env: process.env,
});

const validUsage = (u: Usage | undefined): u is Usage =>
  !!u && Number.isSafeInteger(u.inputTokens) && Number.isSafeInteger(u.outputTokens) && u.inputTokens >= 0 && u.outputTokens >= 0;

export type ModelActionResult = { actionId: string; output: unknown; attempts: number; settled: boolean };

export async function runModelAction(sql: Sql, spec: ModelActionSpec, provider: Provider, overrides: Partial<ModelActionDeps> = {}): Promise<ModelActionResult> {
  const d = { ...defaults(), ...overrides };
  const b = spec.bounds;

  // 1. Bounds before anything is reserved or sent.
  if (!Number.isSafeInteger(spec.inputTokens) || spec.inputTokens <= 0) throw new LimitError('invalid_amount');
  if (spec.inputTokens > b.maxInputTokens) throw new LimitError('input_too_large');
  if (spec.runMetadata.maxTokens > b.maxOutputTokens) throw new LimitError('invalid_amount');
  if (spec.runMetadata.model !== b.model) throw new LimitError('invalid_amount');

  // 2. Reserve. A refusal throws here and the provider is never called.
  const actionId = await d.reserve(sql, { userId: spec.actorId, kind: spec.flow, bounds: b }, d.env);

  let costKnown = true;
  let total = 0n;
  let attempts = 0;
  let accepted: { output: unknown } | null = null;

  for (let attempt = 1; attempt <= b.attempts && !accepted; attempt++) {
    // 3. Durable marker first. If it can't be written, no provider call.
    try {
      await d.startAttempt(sql, actionId);
    } catch (err) {
      d.log('attempt marker failed; provider not called', { actionId, attempt, err });
      throw new ModelActionError('attempt_marker_failed', actionId);
    }
    attempts = attempt;

    const t0 = Date.now();
    let output: unknown;
    let usage: Usage | undefined;
    let error: string | null = null;
    let stop = false;
    try {
      const r = await provider(attempt);
      output = r.output;
      usage = r.usage;
      if (spec.accept && !spec.accept(output)) error = 'output_rejected';
    } catch (err) {
      error = err instanceof Error ? err.message || 'provider_error' : 'provider_error';
      if (err instanceof ProviderError) {
        usage = err.usage;
        stop = err.final;
      }
    }
    const known = validUsage(usage);

    // 4. One audit row per attempt, success or failure.
    try {
      await d.writeAudit(sql, {
        requestId: actionId,
        actorId: spec.actorId,
        flow: spec.flow,
        model: b.model,
        promptVersion: spec.runMetadata.promptVersion,
        inputRef: spec.inputRef ?? null,
        keyVersion: spec.keyVersion ?? null,
        verificationMethod: spec.verificationMethod ?? null,
        requestConfig: spec.runMetadata,
        output: error ? { attempt, ok: false, error } : { attempt, ok: true, output },
        inputTokens: known ? usage!.inputTokens : null,
        outputTokens: known ? usage!.outputTokens : null,
        latencyMs: Date.now() - t0,
      });
    } catch (err) {
      // Result withheld, no retry, no settlement: the reservation keeps counting in full.
      d.log('audit write failed after a provider attempt; result withheld', { actionId, attempt, err });
      throw new ModelActionError('audit_failed', actionId);
    }

    if (known) {
      try {
        total += await d.cost(sql, b.model, usage!.inputTokens, usage!.outputTokens);
      } catch (err) {
        costKnown = false;
        d.log('cost lookup failed; reservation kept', { actionId, attempt, err });
      }
    } else {
      costKnown = false;
    }
    if (!error) accepted = { output };
    if (stop) break;
  }

  // 5. Settle only when every attempt's cost is known. Otherwise the full reservation stays.
  let settled = false;
  if (costKnown) {
    try {
      const s = await d.settle(sql, actionId, total);
      settled = true;
      if (s === 'settled_over_reservation') d.log('actual cost exceeded the reservation (bound violated)', { actionId, total: total.toString() });
    } catch (err) {
      d.log('settlement failed; reservation kept', { actionId, err });
    }
  }

  if (!accepted) throw new ModelActionError('provider_failed', actionId);
  return { actionId, output: accepted.output, attempts, settled };
}

export type PreflightSpec = {
  actorId: string;
  /** audit_log.flow, for example 'handoff_score_preflight'. */
  flow: string;
  model: string;
  runMetadata: RunMetadata;
  keyVersion?: string | null;
  inputRef?: string | null;
  /** The token count the provider returned: an estimate of the billed input. */
  inputTokens: number;
  latencyMs: number;
  /** Extra fields for output_json, for example `{ fake: true }`. `estimate: true` is always set. */
  outputExtra?: Record<string, unknown>;
};

/**
 * Ticket B4. One audit row for a token-count preflight: a provider request that bills no generation and
 * reserves nothing, written before any reservation. It gets its own request_id (the column default);
 * the run link is `inputRef`. Returns the row's id and request_id.
 */
export async function logPreflight(sql: Sql, p: PreflightSpec): Promise<{ id: string; requestId: string }> {
  if (!Number.isSafeInteger(p.inputTokens) || p.inputTokens < 0) throw new LimitError('invalid_amount');
  const output = { ...(p.outputExtra ?? {}), estimate: true };
  const [row] = await sql<{ id: string; request_id: string }[]>`
    insert into audit_log (actor_id, flow, model, prompt_version, input_ref, key_version, request_config, output_json,
                           input_tokens, output_tokens, latency_ms)
    values (${p.actorId}, ${p.flow}, ${p.model}, ${p.runMetadata.promptVersion}, ${p.inputRef ?? null}, ${p.keyVersion ?? null},
            ${sql.json(JSON.parse(JSON.stringify(p.runMetadata)))}, ${sql.json(output)}, ${p.inputTokens}, ${null}, ${p.latencyMs})
    returning id, request_id`;
  return { id: row!.id, requestId: row!.request_id };
}
