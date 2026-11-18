// Ticket A5 (REQ-FUNC-018, 020, 021, 037). Start a typed hand-off attempt, submit it, lock it.
// SDD §5.1, §5.2. No model call here: after a save, submit hands the attempt to lib/scoring.ts (ticket B4),
// which returns SubmitRes (plus underReviewCount) or a minimal reply with a notice chosen by code.
// Start reuses the caller's open attempt (Sim, Nov 15): a new row only when none is open.
//
// One eligibility rule for start, submit and the page read: the caller's own, kind 'handoff', not a
// seeded attempt, on an approved hand-off scenario of the caller's unit. Anything else is not_found.
// One exception: re-sending the exact text of an attempt that is already submitted is confirmed even
// when the scenario is no longer available, because it writes nothing (see submitAttempt).
// Nothing here reads scenario_secrets, scoring keys, feedback or scenario_json (C19).

import { z } from 'zod';
import { ApiFailure, type ApiContext, type ApiOptions } from '@/lib/api';
import { attemptOwner, isUuid, type Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';
import { handoffTextMessage, validateHandoffText, type HandoffTextProblem } from '@/lib/handoff-text';
import { scoreAttempt, type ScoringDeps, type ScoringReply } from '@/lib/scoring';

export class AttemptAccessError extends Error {}

/** Draft wording, no spec text (Sim to confirm). */
export const SUBMIT_CONFLICT = 'This attempt was already submitted with different text.';

function learnerUnit(session: Session): string {
  if (session.role !== 'learner' || !session.noticeAccepted || !session.unitId) {
    throw new AttemptAccessError('Attempts need a learner session with the notice accepted.');
  }
  return session.unitId;
}

/**
 * C23 (Sim, Nov 18, 2026): a guest may create at most this many new hand-off attempts in a rolling hour,
 * counted per profile across all scenarios. A demo operating limit, not a spec constant. Reusing an open
 * attempt and submitting are never limited, so an attempt that was started can always be finished.
 */
export const MAX_NEW_HANDOFF_ATTEMPTS_PER_HOUR = 5;

export type StartResult =
  | { status: 'ok'; attemptId: string; kind: 'handoff'; created: boolean }
  | { status: 'not_found' }
  | { status: 'rate_limited' };

/**
 * The caller's open hand-off attempt on this scenario, or a new one. Check and create run under one
 * advisory lock per learner (so the hourly count cannot be passed by starts on two scenarios at once)
 * and one per learner and scenario, so concurrent clicks get the same attempt. An existing attempt is
 * returned untouched and before the limit is looked at; a submitted attempt is never reopened.
 */
export async function startAttempt(sql: Sql, session: Session, scenarioId: string): Promise<StartResult> {
  const unitId = learnerUnit(session);
  if (!isUuid(scenarioId)) return { status: 'not_found' };
  const out = await sql.begin(async (tx): Promise<StartResult> => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`attempt-start:${session.profileId}`}, 0))`;
    await tx`select pg_advisory_xact_lock(hashtextextended(${`attempt-start:${session.profileId}:${scenarioId}`}, 0))`;
    const [scenario] = await tx<{ version: string }[]>`
      select version from scenarios
       where id = ${scenarioId} and unit_id = ${unitId} and status = 'approved' and type = 'handoff'`;
    if (!scenario) return { status: 'not_found' };
    const [open] = await tx<{ id: string }[]>`
      select id from attempts
       where learner_id = ${session.profileId} and scenario_id = ${scenarioId}
         and kind = 'handoff' and status = 'in_progress' and is_synthetic_seed = false
       order by created_at, id
       limit 1`;
    if (open) return { status: 'ok', attemptId: open.id, kind: 'handoff', created: false };
    if (session.isGuest) {
      const [recent] = await tx<{ n: number }[]>`
        select count(*)::int as n from attempts
         where learner_id = ${session.profileId} and kind = 'handoff' and is_synthetic_seed = false
           and created_at > now() - interval '1 hour'`;
      if (recent!.n >= MAX_NEW_HANDOFF_ATTEMPTS_PER_HOUR) return { status: 'rate_limited' };
    }
    const [row] = await tx<{ id: string }[]>`
      insert into attempts (learner_id, scenario_id, kind, scenario_version)
      values (${session.profileId}, ${scenarioId}, 'handoff', ${scenario.version})
      returning id`;
    return { status: 'ok', attemptId: row!.id, kind: 'handoff', created: true };
  });
  return out as StartResult;
}

/** The caller's open hand-off attempt id on this scenario, for the page. Read-only; the id and nothing else. */
export async function readOpenAttempt(sql: Sql, session: Session, scenarioId: string): Promise<string | null> {
  const unitId = learnerUnit(session);
  if (!isUuid(scenarioId)) return null;
  const [row] = await sql<{ id: string }[]>`
    select a.id
      from attempts a
      join scenarios s on s.id = a.scenario_id
     where a.learner_id = ${session.profileId} and a.scenario_id = ${scenarioId}
       and a.kind = 'handoff' and a.status = 'in_progress' and a.is_synthetic_seed = false
       and s.unit_id = ${unitId} and s.status = 'approved' and s.type = 'handoff'
     order by a.created_at, a.id
     limit 1`;
  return row?.id ?? null;
}

export type SubmitResult =
  | { status: 'ok'; attemptId: string; scoringStatus: string; submittedAt: Date; repeated: boolean; exception: boolean }
  | { status: 'not_found' }
  | { status: 'invalid'; problem: HandoffTextProblem; length: number }
  | { status: 'conflict' };

/**
 * Stores the transcript exactly as given and locks the attempt, in one transaction with the row locked.
 * A repeat with the same text returns the first submission unchanged; different text is a conflict.
 * The transcript and submitted_at are written once and never again. scoring_status is not touched.
 */
export async function submitAttempt(sql: Sql, session: Session, attemptId: string, transcript: string): Promise<SubmitResult> {
  const unitId = learnerUnit(session);
  if (!isUuid(attemptId) || typeof transcript !== 'string') return { status: 'not_found' };
  const out = await sql.begin(async (tx): Promise<SubmitResult> => {
    const [a] = await tx<{ status: string; scoring_status: string; transcript: string | null; submitted_at: Date | null; available: boolean }[]>`
      select a.status, a.scoring_status, a.transcript, a.submitted_at,
             (s.unit_id = ${unitId} and s.status = 'approved' and s.type = 'handoff') as available
        from attempts a
        join scenarios s on s.id = a.scenario_id
       where a.id = ${attemptId} and a.learner_id = ${session.profileId}
         and a.kind = 'handoff' and a.is_synthetic_seed = false
         for update of a`;
    if (!a) return { status: 'not_found' };

    if (a.status === 'submitted') {
      if (a.transcript === null || a.submitted_at === null) return { status: 'not_found' };
      // Approved exception (Sim, Nov 16): an exact-text retry of the caller's own submitted, non-seed
      // hand-off attempt is confirmed even if the scenario was retired or the learner changed units,
      // so a learner whose reply was lost is never told that saved text was not submitted.
      // This branch writes nothing and returns only the attempt id, its status and scoring status:
      // no chart, transcript, feedback or scoring evidence. It must never start or retry scoring,
      // B4 included: a new submission and every scoring action need current scenario and unit access.
      if (a.transcript === transcript) {
        // `exception` marks the C27 branch: the scenario or unit is no longer available, so nothing may score.
        return { status: 'ok', attemptId, scoringStatus: a.scoring_status, submittedAt: a.submitted_at, repeated: true, exception: !a.available };
      }
      return a.available ? { status: 'conflict' } : { status: 'not_found' };
    }
    // Saving needs the scenario to be available to this learner now.
    if (!a.available) return { status: 'not_found' };
    // The only other state this build supports: open, never scored.
    if (a.status !== 'in_progress' || a.scoring_status !== 'not_started') return { status: 'not_found' };

    const check = validateHandoffText(transcript);
    if (!check.ok) return { status: 'invalid', problem: check.problem, length: check.length };

    const [row] = await tx<{ scoring_status: string; submitted_at: Date }[]>`
      update attempts
         set transcript = ${transcript}, status = 'submitted', submitted_at = now(), stt_source = 'typed'
       where id = ${attemptId} and status = 'in_progress'
      returning scoring_status, submitted_at`;
    if (!row) return { status: 'not_found' };
    return { status: 'ok', attemptId, scoringStatus: row.scoring_status, submittedAt: row.submitted_at, repeated: false, exception: false };
  });
  return out as SubmitResult;
}

// ---- Route wiring (SDD §5.1). The route files hold one withApi line each. ----

const uuid = z.string().refine(isUuid);

/** POST /api/attempts. SDD StartReq. */
export const startAttemptInput = z.strictObject({ scenarioId: uuid });
type StartInput = z.infer<typeof startAttemptInput>;
/** SDD StartRes without cueMatcher, which is for escalation attempts only: no cue hash is returned. */
export type StartRes = { attemptId: string; kind: 'handoff' };

/** The handler creates or returns only rows the session's own profile owns. */
export const startAttemptOptions = {
  role: 'learner',
  input: startAttemptInput,
  guestMutation: 'session',
} as const satisfies ApiOptions<StartInput, 'learner'>;

export async function startAttemptHandler(ctx: ApiContext<StartInput, 'learner'>): Promise<StartRes> {
  if (!ctx.session.unitId) throw new ApiFailure('forbidden');
  const r = await startAttempt(ctx.sql, ctx.session, ctx.input.scenarioId);
  if (r.status === 'not_found') throw new ApiFailure('not_found');
  // 05b §3 text, from lib/api.ts.
  if (r.status === 'rate_limited') throw new ApiFailure('rate_limited');
  return { attemptId: r.attemptId, kind: r.kind };
}

/**
 * POST /api/attempts/:id/submit. `id` comes from the URL: withApi applies route parameters over the
 * body, so a body field cannot name another attempt. Voice is cut for Nov 20, so only 'typed' is accepted.
 */
export const submitAttemptInput = z.strictObject({ id: uuid, transcript: z.string(), inputMode: z.literal('typed') });
type SubmitInput = z.infer<typeof submitAttemptInput>;
/** The C27 exception reply: exactly these three fields. */
export type SubmitConfirmRes = { attemptId: string; status: 'submitted'; scoringStatus: string };
/** B4: the scored SubmitRes, or a minimal reply; see ScoringReply in lib/scoring.ts. */
export type SubmitRes = ScoringReply | SubmitConfirmRes;

export const submitAttemptOptions = {
  role: 'learner',
  input: submitAttemptInput,
  guestMutation: 'target',
  owner: (input: SubmitInput, sql: Sql) => attemptOwner(sql, input.id),
} as const satisfies ApiOptions<SubmitInput, 'learner'>;

export function createSubmitHandler(scoring: Partial<ScoringDeps> = {}) {
  return async function submitAttemptHandler(ctx: ApiContext<SubmitInput, 'learner'>): Promise<SubmitRes> {
    if (!ctx.session.unitId) throw new ApiFailure('forbidden');
    const r = await submitAttempt(ctx.sql, ctx.session, ctx.input.id, ctx.input.transcript);
    if (r.status === 'not_found') throw new ApiFailure('not_found');
    if (r.status === 'invalid') throw new ApiFailure('validation', handoffTextMessage(r.problem, r.length));
    if (r.status === 'conflict') throw new ApiFailure('conflict', SUBMIT_CONFLICT);
    const confirm: SubmitConfirmRes = { attemptId: r.attemptId, status: 'submitted', scoringStatus: r.scoringStatus };
    // C27: never authorizes, claims, scores or reads feedback.
    if (r.exception) return confirm;
    // The transcript is saved. Scoring re-checks access itself (authorizeScoring); if it now refuses, the
    // saved submission is still confirmed, never reported as not submitted.
    const s = await scoreAttempt(ctx.sql, ctx.session, r.attemptId, 'submit', scoring);
    return s.kind === 'reply' ? s.reply : confirm;
  };
}
export const submitAttemptHandler = createSubmitHandler();
