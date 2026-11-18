// Ticket B5 (REQ-FUNC-034, 035, 036, 067; shows REQ-FUNC-028, 029). What a learner may see of their own
// scored hand-off AFTER submission. Read-only: no model call, no write.
//
// Guardrails (CLAUDE.md §6; Sim, Nov 18):
// - Counts only. Never pass, fail or one score.
// - Held items (`needs_review`) are counted and nothing else: their label, verdict, quote, comment and
//   chart line never leave this file. The item query filters them out in SQL.
// - A quote is shown only as the learner's own words, taken from the stored offsets, and only when B1's
//   check verifies the stored evidence against exactly that slice. Otherwise the quote is omitted and the
//   stored outcome is shown unchanged. The model's quote is never shown.
// - A blocked item shows no model comment and no quote; it names the missed parent.
// - Nothing here reads hold_json, scoring_json, confidence, triage_tier or keywords. Every query names
//   its columns; a field added to a view type must be added to the allowlist tests.
//
// Access: the caller's own non-seed hand-off attempt, submitted and scored, on an approved hand-off
// scenario of the caller's unit now. Anything else answers the same `not_found`.
import { isUuid, type Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';
import { readScenarioChart, type ChartLineView } from '@/lib/scenarios';
import { checkQuote, prepareTranscript } from '@/lib/scoring/quotes';

export type ResultVerdict = 'covered' | 'partial' | 'missed' | 'blocked_by_unrecognized_cue';
export type SbarSection = 'S' | 'B' | 'A' | 'R' | 'READBACK';

/** One visible (not held) stored item, as read. */
export type ResultItemRow = {
  keyItemId: string;
  label: string;
  sbarSection: SbarSection;
  critical: boolean;
  parentId: string | null;
  lineNo: number | null;
  verdict: ResultVerdict;
  evidence: string | null;
  charStart: number | null;
  charEnd: number | null;
  comment: string | null;
  analysisOmitted: boolean;
};

export type ResultCounts = {
  covered: number;
  partial: number;
  missed: number;
  blocked: number;
  underReview: number;
  total: number;
  criticalGaps: number;
};

export type ResultItemView = {
  id: string;
  label: string;
  sbarSection: SbarSection;
  critical: boolean;
  verdict: ResultVerdict;
  lineNo: number | null;
  /** The learner's own words from the submitted hand-off, or null. Never the model's quote. */
  quote: string | null;
  /** Model text. Null on a blocked item. */
  comment: string | null;
  analysisOmitted: boolean;
  /** Blocked items only: true, with the missed parent's label when that parent is visible. */
  blocked: boolean;
  blockedByLabel: string | null;
};

export type ResultCard =
  | {
      /** `critical_missed` for every missed critical item; `analysis_omitted` for a non-critical one. */
      kind: 'critical_missed' | 'analysis_omitted';
      itemId: string;
      label: string;
      sbarSection: SbarSection;
      lineNo: number | null;
      dependents: number;
      analysisOmitted: boolean;
    }
  | { kind: 'acuity' };

export type CexComment = { domain: string; comment: string };

export type ResultsView = {
  counts: ResultCounts;
  items: ResultItemView[];
  cards: ResultCard[];
  cexComments: CexComment[];
  acuityInversionFlagged: boolean;
  fake: boolean;
};

export const MAX_CARDS = 2;
export const MAX_CEX = 3;

const SBAR_ORDER: Record<SbarSection, number> = { S: 0, B: 1, A: 2, R: 3, READBACK: 4 };

/** The same bounds as `validateOffsets` in lib/scoring.ts (a unit test compares the two). */
export function offsetsInRange(start: number | null, end: number | null, transcript: string): start is number {
  return (
    start !== null && end !== null && Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start < end && end <= transcript.length
  );
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
/** True when position `i` falls between two letters or digits. */
const insideWord = (text: string, i: number): boolean => i > 0 && i < text.length && WORD_CHAR.test(text[i - 1]!) && WORD_CHAR.test(text[i]!);

/**
 * The learner's words for a covered or partly covered item, or null. The stored evidence must verify,
 * under B1's rules, against the slice the stored offsets name, and the match must be the whole slice:
 * a slice that holds more than the verified words is not shown.
 */
export function verifiedQuote(row: Pick<ResultItemRow, 'verdict' | 'evidence' | 'charStart' | 'charEnd'>, transcript: string): string | null {
  if (row.verdict !== 'covered' && row.verdict !== 'partial') return null;
  if (typeof row.evidence !== 'string' || row.evidence.trim() === '') return null;
  if (!offsetsInRange(row.charStart, row.charEnd, transcript)) return null;
  const end = row.charEnd as number;
  // Offsets that cut a word in two are not B3's: it stores whole tokens.
  if (insideWord(transcript, row.charStart) || insideWord(transcript, end)) return null;
  const slice = transcript.slice(row.charStart, end);
  try {
    const check = checkQuote(slice, row.evidence);
    if (!check.verified) return null;
    const sliceTokens = prepareTranscript(slice).tokens.length;
    if (sliceTokens === 0 || check.match.tokenStart !== 0 || check.match.tokenEnd !== sliceTokens) return null;
  } catch {
    return null;
  }
  return slice;
}

const rank = (r: ResultItemRow): number => {
  if (r.verdict === 'missed') return r.critical ? 0 : 1;
  if (r.verdict === 'partial') return 2;
  if (r.verdict === 'blocked_by_unrecognized_cue') return 3;
  return 4;
};

function cexFrom(raw: unknown): CexComment[] {
  if (!Array.isArray(raw)) return [];
  const out: CexComment[] = [];
  for (const entry of raw) {
    if (out.length === MAX_CEX) break;
    const e = entry as { domain?: unknown; comment?: unknown } | null;
    if (e && typeof e.domain === 'string' && typeof e.comment === 'string' && e.comment.trim() !== '') out.push({ domain: e.domain, comment: e.comment });
  }
  return out;
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);

/** Pure. `items` are the visible rows only; held rows arrive as a count. */
export function buildResultsView(input: {
  transcript: string;
  coverage: unknown;
  underReview: number;
  acuityInversionFlagged: boolean;
  fake: boolean;
  cexComments: unknown;
  items: readonly ResultItemRow[];
}): ResultsView {
  const { transcript } = input;
  const c = (input.coverage ?? {}) as Record<string, unknown>;
  const byId = new Map(input.items.map((r) => [r.keyItemId, r]));
  const sorted = [...input.items].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      SBAR_ORDER[a.sbarSection] - SBAR_ORDER[b.sbarSection] ||
      (a.lineNo ?? Infinity) - (b.lineNo ?? Infinity) ||
      a.label.localeCompare(b.label) ||
      a.keyItemId.localeCompare(b.keyItemId),
  );

  // The missed cue a blocked item depends on: up through visible blocked items to a visible missed one.
  // A held or absent ancestor is not in `byId`, so nothing is named.
  const missedAncestor = (r: ResultItemRow): ResultItemRow | undefined => {
    const seen = new Set<string>([r.keyItemId]);
    for (let p = r.parentId; p !== null && !seen.has(p); ) {
      const parent = byId.get(p);
      if (!parent) return undefined;
      if (parent.verdict === 'missed') return parent;
      if (parent.verdict !== 'blocked_by_unrecognized_cue') return undefined;
      seen.add(p);
      p = parent.parentId;
    }
    return undefined;
  };

  const items: ResultItemView[] = sorted.map((r) => {
    const blocked = r.verdict === 'blocked_by_unrecognized_cue';
    const parent = blocked ? missedAncestor(r) : undefined;
    return {
      id: r.keyItemId,
      label: r.label,
      sbarSection: r.sbarSection,
      critical: r.critical,
      verdict: r.verdict,
      lineNo: r.lineNo,
      quote: verifiedQuote(r, transcript),
      comment: blocked ? null : r.comment && r.comment.trim() !== '' ? r.comment : null,
      analysisOmitted: !blocked && r.verdict === 'missed' && r.analysisOmitted,
      blocked,
      blockedByLabel: parent ? parent.label : null,
    };
  });

  /** Visible blocked items below `id`, through visible blocked items only. */
  const dependents = (id: string): number => {
    let n = 0;
    for (const r of input.items) {
      if (r.verdict !== 'blocked_by_unrecognized_cue') continue;
      const seen = new Set<string>();
      for (let p = r.parentId; p !== null && !seen.has(p); p = byId.get(p)?.parentId ?? null) {
        if (p === id) {
          n += 1;
          break;
        }
        seen.add(p);
        if (byId.get(p)?.verdict !== 'blocked_by_unrecognized_cue') break;
      }
    }
    return n;
  };

  const cards: ResultCard[] = [];
  const itemCard = (v: ResultItemView): ResultCard => ({
    kind: v.critical ? 'critical_missed' : 'analysis_omitted',
    itemId: v.id,
    label: v.label,
    sbarSection: v.sbarSection,
    lineNo: v.lineNo,
    dependents: dependents(v.id),
    analysisOmitted: v.analysisOmitted,
  });
  for (const v of items) if (v.verdict === 'missed' && v.critical) cards.push(itemCard(v));
  for (const v of items) if (v.analysisOmitted && !v.critical) cards.push(itemCard(v));
  if (input.acuityInversionFlagged) cards.push({ kind: 'acuity' });

  return {
    counts: {
      covered: count(c.covered),
      partial: count(c.partial),
      missed: count(c.missed),
      blocked: count(c.blocked),
      underReview: count(input.underReview),
      total: count(c.total),
      criticalGaps: count(c.criticalGaps),
    },
    items,
    cards: cards.slice(0, MAX_CARDS),
    cexComments: cexFrom(input.cexComments),
    acuityInversionFlagged: input.acuityInversionFlagged,
    fake: input.fake,
  };
}

export type Results = {
  attemptId: string;
  scenarioId: string;
  unitName: string;
  /** The descriptive title (C20): only ever read here, for a submitted attempt the caller owns. */
  title: string;
  patientName: string;
  transcript: string;
  view: ResultsView;
  lines: ChartLineView[];
};

export type ResultsRead = { status: 'ok'; results: Results } | { status: 'not_found' };

function learnerUnit(session: Session): string | null {
  if (session.role !== 'learner' || !session.noticeAccepted || !session.unitId) return null;
  if (session.expiresAt !== null && session.expiresAt.getTime() <= Date.now()) return null;
  return session.unitId;
}

export async function readResults(sql: Sql, session: Session, attemptId: string): Promise<ResultsRead> {
  const unitId = learnerUnit(session);
  if (unitId === null || !isUuid(attemptId)) return { status: 'not_found' };
  const [a] = await sql<
    {
      id: string;
      scenario_id: string;
      transcript: string | null;
      results_title: string | null;
      feedback_id: string;
      coverage_json: unknown;
      cex_comments_json: unknown;
      acuity_inversion_flagged: boolean;
      fake: boolean;
      under_review: number;
    }[]
  >`
    select a.id, a.scenario_id, a.transcript, x.script_json->>'resultsTitle' as results_title,
           f.id as feedback_id, f.coverage_json, f.cex_comments_json, f.acuity_inversion_flagged,
           coalesce((f.run_metadata->>'fake')::boolean, false) as fake,
           (select count(*)::int from feedback_items h where h.feedback_id = f.id and h.needs_review) as under_review
      from attempts a
      join scenarios s on s.id = a.scenario_id
      join feedback f on f.attempt_id = a.id
      left join scenario_secrets x on x.scenario_id = s.id
     where a.id = ${attemptId} and a.learner_id = ${session.profileId}
       and a.kind = 'handoff' and a.is_synthetic_seed = false
       and a.status = 'submitted' and a.scoring_status = 'succeeded'
       and s.unit_id = ${unitId} and s.status = 'approved' and s.type = 'handoff'`;
  if (!a || a.transcript === null) return { status: 'not_found' };
  const chart = await readScenarioChart(sql, session, a.scenario_id);
  if (chart.status === 'not_found') return { status: 'not_found' };

  // Held rows are excluded here, not later: nothing of them is selected.
  const rows = await sql<
    {
      key_item_id: string;
      label: string;
      sbar_section: SbarSection;
      critical: boolean;
      parent_cue_item_id: string | null;
      line_no: number | null;
      verdict: ResultVerdict;
      evidence: string | null;
      evidence_char_start: number | null;
      evidence_char_end: number | null;
      comment: string | null;
      analysis_omitted: boolean;
    }[]
  >`
    select i.key_item_id, k.label, k.sbar_section, k.critical, k.parent_cue_item_id, l.line_no,
           i.verdict, i.evidence, i.evidence_char_start, i.evidence_char_end, i.comment, i.analysis_omitted
      from feedback_items i
      join scoring_key_items k on k.id = i.key_item_id
      left join chart_lines l on l.id = i.chart_line_id
     where i.feedback_id = ${a.feedback_id} and i.needs_review = false`;

  const view = buildResultsView({
    transcript: a.transcript,
    coverage: a.coverage_json,
    underReview: a.under_review,
    acuityInversionFlagged: a.acuity_inversion_flagged,
    fake: a.fake,
    cexComments: a.cex_comments_json,
    items: rows.map((r) => ({
      keyItemId: r.key_item_id,
      label: r.label,
      sbarSection: r.sbar_section,
      critical: r.critical,
      parentId: r.parent_cue_item_id,
      lineNo: r.line_no,
      verdict: r.verdict,
      evidence: r.evidence,
      charStart: r.evidence_char_start,
      charEnd: r.evidence_char_end,
      comment: r.comment,
      analysisOmitted: r.analysis_omitted,
    })),
  });
  return {
    status: 'ok',
    results: {
      attemptId: a.id,
      scenarioId: a.scenario_id,
      unitName: chart.chart.unitName,
      title: a.results_title && a.results_title.trim() !== '' ? a.results_title : chart.chart.title,
      patientName: chart.chart.patientName,
      transcript: a.transcript,
      view,
      lines: chart.chart.lines,
    },
  };
}

export type OwnAttempt = { attemptId: string; scenarioTitle: string; submittedAt: Date | null; scored: boolean };

/**
 * C18: the caller's own submitted hand-off attempts, newest first. Never seeded rows, never another
 * learner's. Uses the neutral scenario title: this list is shown beside scenarios not yet attempted.
 */
export async function listOwnAttempts(sql: Sql, session: Session, limit = 10): Promise<OwnAttempt[]> {
  const unitId = learnerUnit(session);
  if (unitId === null) return [];
  const rows = await sql<{ id: string; title: string; submitted_at: Date | null; scored: boolean }[]>`
    select a.id, s.title, a.submitted_at,
           (a.scoring_status = 'succeeded' and exists (select 1 from feedback f where f.attempt_id = a.id)) as scored
      from attempts a
      join scenarios s on s.id = a.scenario_id
     where a.learner_id = ${session.profileId} and a.kind = 'handoff' and a.is_synthetic_seed = false
       and a.status = 'submitted' and s.unit_id = ${unitId} and s.status = 'approved' and s.type = 'handoff'
     order by a.submitted_at desc nulls last, a.id
     limit ${limit}`;
  return rows.map((r) => ({ attemptId: r.id, scenarioTitle: r.title, submittedAt: r.submitted_at, scored: r.scored }));
}
