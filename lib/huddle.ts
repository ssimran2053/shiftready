// Ticket E6 (REQ-FUNC-093 to 099, 128, 132). Educator huddle: policy excerpts, generation, checks.
// Contract: the plan Sim approved on Nov 18, 2026 (revision 2), SDD §5 and §10 with these lean deviations:
// - Policy text comes from the mock policy files in content/policies (copied verbatim from 06a §5), not
//   from policy tables. Which section supports which cue is an explicit, reviewed mapping
//   (content/policies/cue-policy-map.json), not an embedding search with the 0.72 gate.
// - Only the excerpts mapped to a fired cue are sent. No mapped excerpt: refused before any provider request.
// - Code checks that every citation is one of the excerpts sent. Whether the script and answers follow
//   from an excerpt is the educator's recorded confirmation, not a model support check.
//
// Never sent: temperature, top_p, top_k, tool_choice, tools, an assistant prefill (CLAUDE.md §6).
// lib/scoring.ts is imported, never edited (its source is pinned by B4).

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { TransactionSql } from 'postgres';
import { z } from 'zod';
import { createAnthropicClient, jsonOutputFormat } from '@/lib/ai/anthropic';
import { ApiFailure, type ApiContext, type ApiOptions } from '@/lib/api';
import { logPreflight, ProviderError, runModelAction, type RunMetadata } from '@/lib/audit';
import { isUuid, type Session } from '@/lib/auth';
import type { Sql } from '@/lib/db';
import { killSwitchOn, LimitError } from '@/lib/rate-limit';
import { SCORING_LEASE_MS, SCORING_PROVIDER_TIMEOUT_MS, scoringProviderMode, usageOf, type ProviderMode, type RawResponse } from '@/lib/scoring';
import { readWarningDetail } from '@/lib/warning/load';

type Db = Sql | TransactionSql;

export * from './huddle-shared';
import {
  citationLine,
  CONTENT_PROBLEM_TEXT,
  countWords,
  formatEffectiveDate,
  HUDDLE_CONFIRM_REQUIRED,
  HUDDLE_CONFIRM_TEXT,
  HUDDLE_EVIDENCE_CHANGED,
  HUDDLE_MAX_WORDS,
  HUDDLE_NOT_ALERT,
  HUDDLE_PAUSED,
  HUDDLE_POLICY_CHANGED,
  HUDDLE_STALE_REVISION,
  QUESTION_OPTIONS,
  QUESTION_STEPS,
  type ContentProblem,
  type EducatorHuddle,
  type HuddleAudience,
  type HuddleCitation,
  type HuddleQuestion,
  type HuddleRefusal,
  type LearnerHuddle,
} from './huddle-shared';

export const HUDDLE_PROMPT_VERSION = 'huddle-generator.v1';
export const HUDDLE_PIPELINE_VERSION = 'e6.1';
export const HUDDLE_MODEL = 'claude-sonnet-5-5';
export const HUDDLE_EFFORT = 'medium';
export const HUDDLE_SDK_VERSION = '1.7.0';
/** Provisional local bounds (Sim, Nov 18, 2026). One attempt: no retry. */
export const HUDDLE_MAX_INPUT_TOKENS = 6_000;
export const HUDDLE_MAX_OUTPUT_TOKENS = 1_500;
export const HUDDLE_ATTEMPTS = 1;
export const HUDDLE_FLOW = 'huddle_generate';
export const HUDDLE_PREFLIGHT_FLOW = 'huddle_generate_preflight';

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

// ---------------------------------------------------------------------------
// Policy files
// ---------------------------------------------------------------------------

export type PolicySection = { title: string; text: string };

export type PolicyVersion = {
  policyId: string;
  title: string;
  version: string;
  /** YYYY-MM-DD. */
  effectiveDate: string;
  status: string;
  units: string[];
  supersedes: string | null;
  isMock: boolean;
  /** Keyed by section number: "3", "3.2". A "## 3." section includes its "### 3.x" subsections. */
  sections: Map<string, PolicySection>;
};

export class PolicyFileError extends Error {}

const unquote = (v: string) => v.replace(/^"(.*)"$/, '$1');

/** Parses one policy file: front matter between `---` lines, then markdown with numbered headings. */
export function parsePolicyFile(text: string): PolicyVersion {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) throw new PolicyFileError('A policy file needs front matter between --- lines.');
  const meta = new Map<string, string>();
  for (const line of m[1]!.split('\n')) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (kv) meta.set(kv[1]!, kv[2]!.trim());
  }
  const need = (k: string) => {
    const v = meta.get(k);
    if (v === undefined || v === '') throw new PolicyFileError(`A policy file is missing "${k}".`);
    return unquote(v);
  };
  const effectiveDate = need('effective_date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) throw new PolicyFileError('effective_date must be YYYY-MM-DD.');
  let units: unknown;
  try {
    units = JSON.parse(need('units'));
  } catch {
    throw new PolicyFileError('units must be a JSON list.');
  }
  if (!Array.isArray(units) || !units.every((u) => typeof u === 'string')) throw new PolicyFileError('units must be a list of names.');

  const sections = new Map<string, PolicySection>();
  const lines = m[2]!.split('\n');
  const heads = lines
    .map((line, at) => ({ at, h: /^(##|###) (\d+(?:\.\d+)?)\.? (.+)$/.exec(line) }))
    .filter((x): x is { at: number; h: RegExpExecArray } => x.h !== null)
    .map((x) => ({ at: x.at, depth: x.h[1]!.length, number: x.h[2]!, title: x.h[3]!.trim() }));
  heads.forEach((head, i) => {
    const next = heads.slice(i + 1).find((h) => h.depth <= head.depth);
    const body = lines
      .slice(head.at + 1, next ? next.at : lines.length)
      .join('\n')
      .trim();
    sections.set(head.number, { title: head.title, text: body });
  });

  return {
    policyId: need('policy_id'),
    title: need('title'),
    version: need('version'),
    effectiveDate,
    status: need('status'),
    units: units as string[],
    supersedes: meta.has('supersedes') ? unquote(meta.get('supersedes')!) : null,
    isMock: meta.get('is_mock') === 'true',
    sections,
  };
}

/**
 * Every policy file, each read through its own literal path so the bundler ships exactly these files with
 * the server code. A unit test fails when content/policies holds a file missing from this list.
 */
const POLICY_SOURCES: ReadonlyArray<{ name: string; read: () => string }> = [
  { name: 'POL-COM-003.v3.1.md', read: () => readFileSync(new URL('../content/policies/POL-COM-003.v3.1.md', import.meta.url), 'utf8') },
  { name: 'POL-ESC-007.v2.1.md', read: () => readFileSync(new URL('../content/policies/POL-ESC-007.v2.1.md', import.meta.url), 'utf8') },
  { name: 'POL-FLD-011.v1.2.md', read: () => readFileSync(new URL('../content/policies/POL-FLD-011.v1.2.md', import.meta.url), 'utf8') },
  { name: 'POL-LAB-009.v1.4.md', read: () => readFileSync(new URL('../content/policies/POL-LAB-009.v1.4.md', import.meta.url), 'utf8') },
  { name: 'POL-SAFE-014.v2.0.md', read: () => readFileSync(new URL('../content/policies/POL-SAFE-014.v2.0.md', import.meta.url), 'utf8') },
  { name: 'POL-SAFE-014.v3.0.md', read: () => readFileSync(new URL('../content/policies/POL-SAFE-014.v3.0.md', import.meta.url), 'utf8') },
];
export const POLICY_FILE_NAMES: readonly string[] = POLICY_SOURCES.map((s) => s.name);

/** Reads every policy file. Not cached: a changed file is seen on the next read. */
export function loadPolicies(): PolicyVersion[] {
  return POLICY_SOURCES.map((s) => parsePolicyFile(s.read()));
}

/**
 * The versions a huddle may cite for a unit on a date: approved, listing the unit, effective on or before
 * the date, and not superseded by another such version (the `supersedes` field of the newer file; 06a §5.1).
 */
export function eligiblePolicies(policies: readonly PolicyVersion[], unitName: string, asOfDay: string): PolicyVersion[] {
  const live = policies.filter((p) => p.status === 'approved' && p.units.includes(unitName) && p.effectiveDate <= asOfDay);
  return live.filter((p) => !live.some((q) => q.policyId === p.policyId && q.supersedes === p.version));
}

// ---------------------------------------------------------------------------
// Cue to policy mapping
// ---------------------------------------------------------------------------

const CueLink = z.strictObject({
  scenario: z.string().min(1),
  purpose: z.string().min(1),
  code: z.string().min(1),
  policyId: z.string().min(1),
  version: z.string().min(1),
  section: z.string().min(1),
  reviewed: z.boolean(),
});
export type CueLink = z.infer<typeof CueLink>;
const CueMapFile = z.object({ links: z.array(CueLink) });

export function loadCueLinks(): CueLink[] {
  return CueMapFile.parse(JSON.parse(readFileSync(new URL('../content/policies/cue-policy-map.json', import.meta.url), 'utf8'))).links;
}

/** The seeded id of a key item (the same derivation as `seedId` in scripts/seed.ts; a unit test compares them). */
export function cueItemIdOf(link: Pick<CueLink, 'scenario' | 'purpose' | 'code'>): string {
  const h = sha256(`shiftready-seed:key-item:${link.scenario}:${link.purpose}:${link.code}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** A critical cue that fired in the warning: the key item and its chart line (REQ-FUNC-094). */
export type FiredCue = { cueItemId: string; label: string; chartLine: string | null };
export type SupportedCue = FiredCue & { code: string; excerpts: HuddleCitation[] };

/**
 * The fired cues that have at least one reviewed link to an eligible policy section, each with its
 * excerpts. Unsupported cues are left out entirely. An empty result means the huddle is refused.
 */
export function supportedCues(p: {
  firedCues: readonly FiredCue[];
  unitName: string;
  asOfDay: string;
  policies: readonly PolicyVersion[];
  links: readonly CueLink[];
}): SupportedCue[] {
  const eligible = eligiblePolicies(p.policies, p.unitName, p.asOfDay);
  const out: SupportedCue[] = [];
  for (const cue of p.firedCues) {
    const links = p.links.filter((l) => l.reviewed && cueItemIdOf(l) === cue.cueItemId);
    const excerpts: HuddleCitation[] = [];
    for (const l of links) {
      const policy = eligible.find((e) => e.policyId === l.policyId && e.version === l.version);
      const section = policy?.sections.get(l.section);
      if (!policy || !section || section.text === '') continue;
      if (excerpts.some((e) => e.policyId === l.policyId && e.version === l.version && e.section === l.section)) continue;
      excerpts.push({
        cueCode: l.code,
        policyId: policy.policyId,
        title: policy.title,
        version: policy.version,
        effectiveDate: policy.effectiveDate,
        section: l.section,
        sectionTitle: section.title,
        excerpt: section.text,
        excerptHash: sha256(section.text),
      });
    }
    if (excerpts.length > 0) out.push({ ...cue, code: links[0]!.code, excerpts });
  }
  return out;
}

/** Every excerpt of the supported cues, one row per cue and section. */
export const allExcerpts = (cues: readonly SupportedCue[]): HuddleCitation[] => cues.flatMap((c) => c.excerpts);

const sameSection = (a: Pick<HuddleCitation, 'policyId' | 'version' | 'section'>, b: Pick<HuddleCitation, 'policyId' | 'version' | 'section'>) =>
  a.policyId === b.policyId && a.version === b.version && a.section === b.section;

/** True when a stored citation is still exactly what the files and the mapping give today. */
export function citationCurrent(c: HuddleCitation, current: readonly HuddleCitation[]): boolean {
  return current.some((e) => e.cueCode === c.cueCode && sameSection(e, c) && e.excerptHash === c.excerptHash);
}

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

/** Loose on purpose: the structured-output schema carries shapes; code enforces counts and limits. */
export const HuddleOutput = z.object({
  script: z.string(),
  citations: z.array(z.object({ policyId: z.string(), version: z.string(), section: z.string() })),
  questions: z.array(
    z.object({
      step: z.enum(QUESTION_STEPS),
      stem: z.string(),
      options: z.array(z.string()),
      answerIndex: z.number(),
    }),
  ),
});
export type HuddleOutput = z.infer<typeof HuddleOutput>;

let promptCache: string | null = null;
export function loadHuddlePrompt(): string {
  if (promptCache === null) promptCache = readFileSync(new URL('../prompts/huddle-generator.v1.md', import.meta.url), 'utf8');
  return promptCache;
}

/** The whole model input (REQ-FUNC-094): missed chart lines, key items and approved policy text. */
export function huddleUserContent(cues: readonly SupportedCue[]): string {
  const missed = cues.map((c) => ({ label: c.label, chartLine: c.chartLine }));
  const excerpts = cues.flatMap((c) =>
    c.excerpts.map((e) => ({
      policyId: e.policyId,
      title: e.title,
      version: e.version,
      effectiveDate: formatEffectiveDate(e.effectiveDate),
      section: e.section,
      sectionTitle: e.sectionTitle,
      supports: c.label,
      text: e.excerpt,
    })),
  );
  return `<missed_cues>\n${JSON.stringify(missed, null, 2)}\n</missed_cues>\n\n<policy_excerpts>\n${JSON.stringify(excerpts, null, 2)}\n</policy_excerpts>`;
}

export function buildHuddleRequest(promptText: string, cues: readonly SupportedCue[]) {
  return {
    model: HUDDLE_MODEL,
    max_tokens: HUDDLE_MAX_OUTPUT_TOKENS,
    system: promptText,
    messages: [{ role: 'user' as const, content: huddleUserContent(cues) }],
    output_config: { effort: HUDDLE_EFFORT as 'medium', format: jsonOutputFormat(HuddleOutput) },
  };
}
export type HuddleRequest = ReturnType<typeof buildHuddleRequest>;

/** The same body without max_tokens, for messages.countTokens. */
export function buildHuddleCountRequest(promptText: string, cues: readonly SupportedCue[]) {
  const { max_tokens: _omit, ...rest } = buildHuddleRequest(promptText, cues);
  return rest;
}
export type HuddleCountRequest = ReturnType<typeof buildHuddleCountRequest>;

export type HuddleClient = {
  readonly fake: boolean;
  countTokens(body: HuddleCountRequest): Promise<number>;
  generate(body: HuddleRequest): Promise<RawResponse>;
};

export const FAKE_HUDDLE_OPENING = 'Fake huddle (local test, no model call). This is synthetic training data.';

/** Deterministic local stand-in for token counting and generation. No network, no key. */
export function fakeHuddleClient(mode: 'fake_ok' | 'fake_fail', cues: readonly SupportedCue[]): HuddleClient {
  const estimate = (v: unknown) => Math.max(1, Math.ceil(JSON.stringify(v).length / 4));
  return {
    fake: true,
    countTokens: async (body) => estimate(body),
    generate: async (body) => {
      const cited = allExcerpts(cues).filter((e, i, all) => all.findIndex((o) => sameSection(o, e)) === i);
      const policies = cited.filter((e, i, all) => all.findIndex((o) => o.policyId === e.policyId && o.version === e.version) === i);
      const output: unknown =
        mode === 'fake_fail'
          ? { fake: true, invalid: 'fake provider failure' }
          : {
              script: `${FAKE_HUDDLE_OPENING} ${policies.map((e) => `See ${citationLine(e)}.`).join(' ')}`,
              citations: cited.map((e) => ({ policyId: e.policyId, version: e.version, section: e.section })),
              questions: QUESTION_STEPS.map((step) => ({
                step,
                stem: `Fake question (${step}).`,
                options: ['Fake option A', 'Fake option B', 'Fake option C', 'Fake option D'],
                answerIndex: 0,
              })),
            };
      const text = JSON.stringify(output);
      return {
        stop_reason: 'end_turn',
        content: [{ type: 'text', text }],
        usage: { input_tokens: estimate(body), output_tokens: estimate(text) },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Output checks (code decides; the model's text never does)
// ---------------------------------------------------------------------------

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when the script names the policy's full title, its version and its effective date (REQ-FUNC-096). */
export function scriptNamesPolicy(script: string, c: Pick<HuddleCitation, 'title' | 'version' | 'effectiveDate'>): boolean {
  const s = norm(script);
  const version = new RegExp(`(^|[^\\d.])${escapeRe(c.version)}(?![\\d])`);
  return s.includes(norm(c.title)) && version.test(s) && s.includes(norm(formatEffectiveDate(c.effectiveDate)));
}

export function questionsValid(questions: readonly HuddleQuestion[]): boolean {
  if (questions.length !== QUESTION_STEPS.length) return false;
  return questions.every((q, i) => {
    if (q.step !== QUESTION_STEPS[i] || typeof q.stem !== 'string' || q.stem.trim() === '') return false;
    if (!Array.isArray(q.options) || q.options.length !== QUESTION_OPTIONS) return false;
    const options = q.options.map((o) => (typeof o === 'string' ? norm(o) : ''));
    if (options.some((o) => o === '') || new Set(options).size !== QUESTION_OPTIONS) return false;
    return Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < QUESTION_OPTIONS;
  });
}

/**
 * Every rule a huddle's text must meet, at generation and again at approval. `citations` are stored
 * excerpt records, already known to be among the excerpts sent. An empty list means the text may be kept.
 */
export function checkHuddleContent(c: { script: string; questions: readonly HuddleQuestion[]; citations: readonly HuddleCitation[] }): ContentProblem[] {
  const problems: ContentProblem[] = [];
  if (c.script.trim() === '') problems.push('empty_script');
  if (countWords(c.script) > HUDDLE_MAX_WORDS) problems.push('too_long');
  if (c.citations.length === 0) problems.push('no_citation');
  else if (!c.citations.every((x) => scriptNamesPolicy(c.script, x))) problems.push('citation_not_named');
  if (!questionsValid(c.questions)) problems.push('questions_invalid');
  return problems;
}

export type ParsedHuddle =
  | { kind: 'ok'; script: string; questions: HuddleQuestion[]; citations: HuddleCitation[]; raw: unknown }
  | { kind: 'refused'; reason: 'citation_inactive'; raw: unknown };

/**
 * Validates one response. A citation that is not one of the excerpts sent is a refusal (`citation_inactive`),
 * returned so the attempt is audited as answered. Everything else that fails throws ProviderError with the
 * usage, so runModelAction records a failed attempt: a refusal stop, max_tokens, bad JSON, a schema failure,
 * zero citations, or text that fails checkHuddleContent.
 */
export function parseHuddleResponse(r: RawResponse, cues: readonly SupportedCue[]): ParsedHuddle {
  const usage = usageOf(r);
  if (r.stop_reason === 'refusal') throw new ProviderError('refusal', usage);
  if (r.stop_reason === 'max_tokens') throw new ProviderError('max_tokens', usage);
  if (r.stop_reason !== 'end_turn') throw new ProviderError(`stop_reason_${String(r.stop_reason)}`, usage);
  const text = r.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError('invalid_json', usage);
  }
  const parsed = HuddleOutput.safeParse(json);
  if (!parsed.success) throw new ProviderError('schema_failure', usage);
  const out = parsed.data;
  if (out.citations.length === 0) throw new ProviderError('no_citation', usage);

  const sent = allExcerpts(cues);
  const citations: HuddleCitation[] = [];
  for (const c of out.citations) {
    const matches = sent.filter((e) => sameSection(e, c));
    if (matches.length === 0) return { kind: 'refused', reason: 'citation_inactive', raw: json };
    for (const e of matches) if (!citations.some((x) => x.cueCode === e.cueCode && sameSection(x, e))) citations.push(e);
  }
  const questions: HuddleQuestion[] = out.questions.map((q) => ({ step: q.step, stem: q.stem.trim(), options: q.options.map((o) => o.trim()), answerIndex: q.answerIndex }));
  const script = out.script.trim();
  const problems = checkHuddleContent({ script, questions, citations });
  if (problems.length > 0) throw new ProviderError(`content_${problems[0]}`, usage);
  return { kind: 'ok', script, questions, citations, raw: json };
}

/** SHA-256 of the canonical text an approval covers: script, questions and citations. */
export function huddleContentHash(c: { script: string; questions: readonly HuddleQuestion[]; citations: readonly HuddleCitation[] }): string {
  return sha256(
    JSON.stringify({
      script: c.script,
      questions: c.questions.map((q) => ({ step: q.step, stem: q.stem, options: q.options, answerIndex: q.answerIndex })),
      citations: c.citations.map((x) => ({ cueCode: x.cueCode, policyId: x.policyId, version: x.version, section: x.section, excerptHash: x.excerptHash })),
    }),
  );
}

// ---------------------------------------------------------------------------
// Stored huddles (preceptor_weekly_digests, kind = 'huddle')
// ---------------------------------------------------------------------------
//
// One row per educator and warning. `summary_json` holds the whole record, the audience included.
// Audience (D11, Sim, Nov 18, 2026): `private` when a guest creates the row, `unit` otherwise. It is set
// in the claim transaction and never changes. Every read below enforces it.

export class HuddleAccessError extends Error {}
export class HuddleNotFound extends Error {}
/** The request conflicts with the stored state (409). */
export class HuddleConflict extends Error {}
/** The request itself is not acceptable (400). */
export class HuddleInvalid extends Error {}
export class HuddleUnavailable extends Error {}

export type HuddleConfirmation = { confirmedBy: string; confirmedAt: string; contentHash: string; text: string };

export type HuddleRecord = {
  schema: 1;
  state: 'generating' | 'ready';
  /** The run that owns a `generating` row. Every write after the claim is conditional on it. */
  claimId: string;
  claimedAt: string;
  audience: HuddleAudience;
  /** 0 while generating; 1 when stored; +1 on every save and revise. */
  revision: number;
  script: string;
  questions: HuddleQuestion[];
  citations: HuddleCitation[];
  /** The supported cues this huddle is about. Never sent to a learner's page. */
  cues: Array<{ cueItemId: string; code: string; label: string }>;
  /** The warning evidence the draft was generated from (KNOWN_ISSUES C08). */
  evidenceHash: string;
  promptVersion: string;
  pipelineVersion: string;
  fake: boolean;
  edited: boolean;
  confirmation: HuddleConfirmation | null;
};

type HuddleRow = {
  id: string;
  unit_id: string;
  warning_id: string;
  status: 'draft' | 'approved_published';
  summary_json: HuddleRecord;
  created_by: string;
  approved_at: Date | null;
  unit_name: string;
  as_of: string;
  timezone: string;
};

export type HuddleDeps = {
  env: Record<string, string | undefined>;
  policies: () => PolicyVersion[];
  links: () => CueLink[];
  /** Builds the provider client for a run. Tests pass a spy. */
  client: (mode: ProviderMode, cues: readonly SupportedCue[], env: Record<string, string | undefined>) => HuddleClient;
  /** A `generating` claim older than this may be taken over. */
  leaseMs: number;
  log: (message: string, detail?: unknown) => void;
};

export function realHuddleClient(apiKey: string): HuddleClient {
  const sdk = createAnthropicClient(apiKey, SCORING_PROVIDER_TIMEOUT_MS);
  return {
    fake: false,
    countTokens: async (body) => (await sdk.messages.countTokens(body)).input_tokens,
    generate: (body) => sdk.messages.create(body) as Promise<RawResponse>,
  };
}

const huddleDefaults = (): HuddleDeps => ({
  env: process.env,
  policies: () => loadPolicies(),
  links: () => loadCueLinks(),
  client: (mode, cues, env) => {
    if (mode !== 'real') return fakeHuddleClient(mode, cues);
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new HuddleUnavailable('ANTHROPIC_API_KEY is not set.');
    return realHuddleClient(apiKey);
  },
  leaseMs: SCORING_LEASE_MS,
  log: (message, detail) => console.error(`[huddle] ${message}`, detail ?? ''),
});

/** Every educator read and write starts here: an educator who accepted the notice and has a unit. */
function educatorUnit(session: Session): string {
  if (session.role !== 'educator' || !session.noticeAccepted || !session.unitId) {
    throw new HuddleAccessError('Huddles need an educator session with the notice accepted.');
  }
  return session.unitId;
}

/** The calendar day of an instant in a timezone, as YYYY-MM-DD. */
export function localDay(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

async function huddleRows(db: Db, f: { id?: string; warningId?: string; unitId?: string }): Promise<HuddleRow[]> {
  const id = f.id ?? null;
  const warningId = f.warningId ?? null;
  const unitId = f.unitId ?? null;
  return db<HuddleRow[]>`
    select d.id, d.unit_id, d.warning_id, d.status, d.summary_json, d.created_by, d.approved_at,
           u.name as unit_name, w.summary_json->'unit'->>'asOf' as as_of, w.summary_json->'unit'->>'timezone' as timezone
      from preceptor_weekly_digests d
      join unit_warnings w on w.id = d.warning_id
      join units u on u.id = d.unit_id
     where d.kind = 'huddle'
       and (${id}::uuid is null or d.id = ${id}::uuid)
       and (${warningId}::uuid is null or d.warning_id = ${warningId}::uuid)
       and (${unitId}::uuid is null or d.unit_id = ${unitId}::uuid)
     order by d.created_at, d.id`;
}

/** The excerpts the files and the mapping give today for the cues a huddle is about. */
function currentExcerpts(row: HuddleRow, d: HuddleDeps): HuddleCitation[] {
  return allExcerpts(
    supportedCues({
      firedCues: row.summary_json.cues.map((c) => ({ cueItemId: c.cueItemId, label: c.label, chartLine: null })),
      unitName: row.unit_name,
      asOfDay: localDay(row.as_of, row.timezone),
      policies: d.policies(),
      links: d.links(),
    }),
  );
}

/** True when a cited excerpt is no longer what the approved files give (REQ-FUNC-128). */
function isStale(row: HuddleRow, d: HuddleDeps): boolean {
  const r = row.summary_json;
  if (r.state !== 'ready') return false;
  const current = currentExcerpts(row, d);
  return !r.citations.every((c) => citationCurrent(c, current));
}

function toEducatorHuddle(row: HuddleRow, viewerId: string, d: HuddleDeps): EducatorHuddle {
  const r = row.summary_json;
  const ready = r.state === 'ready';
  return {
    huddleId: row.id,
    warningId: row.warning_id,
    state: r.state,
    status: row.status,
    audience: r.audience,
    revision: r.revision,
    script: ready ? r.script : '',
    questions: ready ? r.questions : [],
    citations: ready ? r.citations : [],
    edited: r.edited,
    needsReReview: isStale(row, d),
    problems: ready ? checkHuddleContent(r) : [],
    approvedAt: row.approved_at ? row.approved_at.toISOString() : null,
    mine: row.created_by === viewerId,
  };
}

/** May this educator see this row? Their own always; another's only when it is an approved unit huddle. */
const visibleToEducator = (row: HuddleRow, viewerId: string) =>
  row.created_by === viewerId || (row.summary_json.audience === 'unit' && row.status === 'approved_published' && row.summary_json.state === 'ready');

/** The huddle of one warning as this educator may see it: their own first, else the unit's approved one. */
export async function readHuddleForWarning(db: Db, session: Session, warningId: string, overrides: Partial<HuddleDeps> = {}): Promise<EducatorHuddle | null> {
  const d = { ...huddleDefaults(), ...overrides };
  const unitId = educatorUnit(session);
  if (!isUuid(warningId)) return null;
  const rows = (await huddleRows(db, { warningId, unitId })).filter((r) => visibleToEducator(r, session.profileId));
  const row = rows.find((r) => r.created_by === session.profileId) ?? rows[0];
  return row ? toEducatorHuddle(row, session.profileId, d) : null;
}

/** Every huddle of the unit this educator may see (dashboard). */
export async function listEducatorHuddles(db: Db, session: Session, overrides: Partial<HuddleDeps> = {}): Promise<EducatorHuddle[]> {
  const d = { ...huddleDefaults(), ...overrides };
  const unitId = educatorUnit(session);
  return (await huddleRows(db, { unitId }))
    .filter((r) => r.summary_json.state === 'ready' && visibleToEducator(r, session.profileId))
    .map((r) => toEducatorHuddle(r, session.profileId, d));
}

/**
 * Approved unit huddles for a learner of that unit (REQ-FUNC-098). Never a draft, a private huddle, or one
 * waiting for re-review. The result has no answer index, cue label, excerpt record or educator identity.
 */
export async function listLearnerHuddles(db: Db, session: Session, overrides: Partial<HuddleDeps> = {}): Promise<LearnerHuddle[]> {
  const d = { ...huddleDefaults(), ...overrides };
  if (session.role !== 'learner' || !session.noticeAccepted || !session.unitId) throw new HuddleAccessError('Unit huddles need a learner session with the notice accepted.');
  return (await huddleRows(db, { unitId: session.unitId }))
    .filter((r) => r.summary_json.audience === 'unit' && r.status === 'approved_published' && r.summary_json.state === 'ready' && r.approved_at !== null && !isStale(r, d))
    .map((r): LearnerHuddle => {
      const s = r.summary_json;
      const policies = s.citations.filter((c, i, all) => all.findIndex((o) => o.policyId === c.policyId && o.version === c.version) === i);
      return {
        huddleId: r.id,
        approvedAt: r.approved_at!.toISOString(),
        script: s.script,
        questions: s.questions.map((q) => ({ step: q.step, stem: q.stem, options: [...q.options] })),
        citations: policies.map((c) => ({ policyId: c.policyId, title: c.title, version: c.version, effectiveDate: c.effectiveDate })),
      };
    });
}

// ---------------------------------------------------------------------------
// Generate
// ---------------------------------------------------------------------------

export type GenerateResult =
  | { status: 'draft'; huddleId: string; script: string; questions: HuddleQuestion[]; citations: HuddleCitation[]; huddle: EducatorHuddle; created: boolean }
  | { status: 'generating' }
  | { status: 'refused'; reason: HuddleRefusal };

const draftResult = (huddle: EducatorHuddle, created: boolean): GenerateResult => ({
  status: 'draft',
  huddleId: huddle.huddleId,
  script: huddle.script,
  questions: huddle.questions,
  citations: huddle.citations,
  huddle,
  created,
});

/** `access_limits.kill_switch`; a missing row counts as on (the same rule as scoring). */
async function dbKillSwitchOn(db: Db): Promise<boolean> {
  const [row] = await db<{ kill_switch: boolean }[]>`select kill_switch from access_limits`;
  return !row || row.kill_switch;
}

export function huddleRunMetadata(promptHash: string, fake: boolean): RunMetadata & Record<string, unknown> {
  return {
    schema: 1,
    model: HUDDLE_MODEL,
    sdkVersion: HUDDLE_SDK_VERSION,
    effort: HUDDLE_EFFORT,
    thinking: 'adaptive',
    maxTokens: HUDDLE_MAX_OUTPUT_TOKENS,
    promptVersion: HUDDLE_PROMPT_VERSION,
    promptHash,
    pipelineVersion: HUDDLE_PIPELINE_VERSION,
    ...(fake ? { fake: true } : {}),
  };
}

/**
 * REQ-FUNC-093 to 096, 099. Order: authorize → the unit's current Alert → the educator's existing huddle →
 * policy filter (may refuse; no provider request) → both kill switches → claim → token-count preflight →
 * reserve and one generation call → output checks → store under the warning's lock (C08).
 *
 * The claim is a committed row, not a held lock: no transaction is open during the provider request.
 * Simultaneous requests under a fresh lease make one generation call. After a lease takeover the claim id
 * stops the abandoned run from writing, but its provider call may already have been made and billed.
 */
export async function generateHuddle(sql: Sql, session: Session, warningId: string, overrides: Partial<HuddleDeps> = {}): Promise<GenerateResult> {
  const d = { ...huddleDefaults(), ...overrides };
  const unitId = educatorUnit(session);
  const read = await readWarningDetail(sql, session, warningId, d.env);
  if (read.status !== 'ok') throw new HuddleNotFound();
  const detail = read.detail;
  if (!detail.evidence || detail.evidence.family.level !== 'alert') throw new HuddleConflict(HUDDLE_NOT_ALERT);
  const [warning] = await sql<{ hash: string | null }[]>`
    select summary_json->>'evidenceHash' as hash from unit_warnings where id = ${warningId} and unit_id = ${unitId}`;
  if (!warning?.hash) throw new HuddleNotFound();
  const evidenceHashAtStart = warning.hash;

  const own = (await huddleRows(sql, { warningId, unitId })).find((r) => r.created_by === session.profileId);
  if (own && own.summary_json.state === 'ready') return draftResult(toEducatorHuddle(own, session.profileId, d), false);

  // Policy filter. Nothing below this line runs for an unsupported Alert.
  const firedIds = detail.evidence.family.signalA.cues.filter((c) => c.shown && c.fires).map((c) => c.cueItemId);
  const firedRows =
    firedIds.length === 0
      ? []
      : await sql<{ id: string; label: string; line_label: string | null; line_value: string | null }[]>`
          select i.id, i.label, c.label as line_label, c.value as line_value
            from scoring_key_items i left join chart_lines c on c.id = i.chart_line_id
           where i.id in ${sql(firedIds)}
           order by i.id`;
  const firedCues: FiredCue[] = firedRows.map((r) => ({ cueItemId: r.id, label: r.label, chartLine: r.line_label === null ? null : `${r.line_label}: ${r.line_value ?? ''}` }));
  const cues = supportedCues({ firedCues, unitName: detail.unitName, asOfDay: localDay(detail.asOf, detail.timezone), policies: d.policies(), links: d.links() });
  if (cues.length === 0) return { status: 'refused', reason: 'no_approved_policy' };

  // Both kill switches, before the claim and before any provider request (token counting included).
  if (killSwitchOn(d.env) || (await dbKillSwitchOn(sql))) throw new LimitError('model_paused');
  const client = d.client(scoringProviderMode(d.env), cues, d.env);

  // Claim: a short transaction. The row belongs to its creator, with its audience, from this moment.
  const claimId = randomUUID();
  const audience: HuddleAudience = session.isGuest ? 'private' : 'unit';
  const claim = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`huddle:${session.profileId}:${warningId}`}, 0))`;
    const mine = await tx<{ id: string; state: string; stale: boolean }[]>`
      select id, summary_json->>'state' as state,
             (summary_json->>'claimedAt')::timestamptz < now() - make_interval(secs => ${d.leaseMs / 1000}) as stale
        from preceptor_weekly_digests
       where kind = 'huddle' and warning_id = ${warningId} and created_by = ${session.profileId}
       order by created_at, id limit 1`;
    const existing = mine[0];
    if (existing) {
      if (existing.state === 'ready') return { kind: 'existing' as const, id: existing.id };
      if (!existing.stale) return { kind: 'busy' as const, id: existing.id };
      await tx`
        update preceptor_weekly_digests
           set summary_json = summary_json || jsonb_build_object('claimId', ${claimId}::text, 'claimedAt', now())
         where id = ${existing.id}`;
      return { kind: 'claimed' as const, id: existing.id };
    }
    const record: Omit<HuddleRecord, 'claimedAt'> = {
      schema: 1,
      state: 'generating',
      claimId,
      audience,
      revision: 0,
      script: '',
      questions: [],
      citations: [],
      cues: cues.map((c) => ({ cueItemId: c.cueItemId, code: c.code, label: c.label })),
      evidenceHash: evidenceHashAtStart,
      promptVersion: HUDDLE_PROMPT_VERSION,
      pipelineVersion: HUDDLE_PIPELINE_VERSION,
      fake: client.fake,
      edited: false,
      confirmation: null,
    };
    const [row] = await tx<{ id: string }[]>`
      insert into preceptor_weekly_digests (unit_id, warning_id, kind, status, summary_json, created_by)
      values (${unitId}, ${warningId}, 'huddle', 'draft', ${tx.json(record)}::jsonb || jsonb_build_object('claimedAt', now()), ${session.profileId})
      returning id`;
    return { kind: 'claimed' as const, id: row!.id };
  });
  if (claim.kind === 'busy') return { status: 'generating' };
  if (claim.kind === 'existing') {
    const [row] = await huddleRows(sql, { id: claim.id });
    return draftResult(toEducatorHuddle(row!, session.profileId, d), false);
  }
  const huddleId = claim.id;
  const release = async () => {
    try {
      await sql`delete from preceptor_weekly_digests
                 where id = ${huddleId} and summary_json->>'claimId' = ${claimId} and summary_json->>'state' = 'generating'`;
    } catch (err) {
      d.log('could not clear the claim; the lease will recover it', { huddleId, err });
    }
  };

  try {
    const promptText = loadHuddlePrompt();
    const metadata = huddleRunMetadata(sha256(promptText), client.fake);
    const t0 = Date.now();
    const inputTokens = await client.countTokens(buildHuddleCountRequest(promptText, cues));
    await logPreflight(sql, {
      actorId: session.profileId,
      flow: HUDDLE_PREFLIGHT_FLOW,
      model: HUDDLE_MODEL,
      runMetadata: metadata,
      inputRef: huddleId,
      inputTokens,
      latencyMs: Date.now() - t0,
      ...(client.fake ? { outputExtra: { fake: true } } : {}),
    });
    // The limit applies to the complete request. Over it: no reservation and no generation call.
    if (inputTokens > HUDDLE_MAX_INPUT_TOKENS) throw new LimitError('input_too_large');

    const request = buildHuddleRequest(promptText, cues);
    const action = await runModelAction(
      sql,
      {
        actorId: session.profileId,
        flow: HUDDLE_FLOW,
        bounds: { model: HUDDLE_MODEL, maxInputTokens: HUDDLE_MAX_INPUT_TOKENS, maxOutputTokens: HUDDLE_MAX_OUTPUT_TOKENS, attempts: HUDDLE_ATTEMPTS },
        inputTokens,
        runMetadata: metadata,
        inputRef: huddleId,
        verificationMethod: 'code_citation_check',
      },
      async () => {
        const r = await client.generate(request);
        return { output: parseHuddleResponse(r, cues), usage: usageOf(r) };
      },
      { env: d.env },
    );
    const parsed = action.output as ParsedHuddle;
    if (parsed.kind === 'refused') {
      await release();
      return { status: 'refused', reason: parsed.reason };
    }

    const outcome = await sql.begin(async (tx) => {
      // C08: re-read the warning under lock in this transaction. A reseed that changes evidence waits or is seen.
      const [w] = await tx<{ level: string; hash: string | null }[]>`
        select level, summary_json->>'evidenceHash' as hash from unit_warnings where id = ${warningId} for share`;
      if (!w || w.level !== 'alert' || w.hash !== evidenceHashAtStart) return 'conflict' as const;
      const ready = { state: 'ready', revision: 1, script: parsed.script, questions: parsed.questions, citations: parsed.citations };
      const updated = await tx`
        update preceptor_weekly_digests
           set summary_json = summary_json || ${tx.json(ready)}::jsonb
         where id = ${huddleId} and summary_json->>'claimId' = ${claimId} and summary_json->>'state' = 'generating'
        returning id`;
      return updated.length === 1 ? ('stored' as const) : ('superseded' as const);
    });
    if (outcome === 'conflict') {
      await release();
      throw new HuddleConflict(HUDDLE_EVIDENCE_CHANGED);
    }
    // Another run took the claim over after the lease expired: this run stores nothing.
    if (outcome === 'superseded') return { status: 'generating' };
    const [row] = await huddleRows(sql, { id: huddleId });
    return draftResult(toEducatorHuddle(row!, session.profileId, d), true);
  } catch (err) {
    if (!(err instanceof HuddleConflict)) await release();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Edit, approve, revise. Owner only; every write is conditional on the revision the educator saw.
// ---------------------------------------------------------------------------

/** Locks and returns the caller's own huddle, or throws HuddleNotFound (another's huddle is not told apart). */
async function ownRowForUpdate(tx: Db, session: Session, huddleId: string): Promise<HuddleRow> {
  const unitId = educatorUnit(session);
  if (!isUuid(huddleId)) throw new HuddleNotFound();
  const locked = await tx<{ id: string }[]>`
    select id from preceptor_weekly_digests
     where id = ${huddleId} and kind = 'huddle' and created_by = ${session.profileId} and unit_id = ${unitId}
       for update`;
  if (locked.length === 0) throw new HuddleNotFound();
  const [row] = await huddleRows(tx, { id: huddleId });
  if (!row || row.summary_json.state !== 'ready') throw new HuddleNotFound();
  return row;
}

export type HuddleEdit = { huddleId: string; revision: number; script: string; questions: HuddleQuestion[] };

/** REQ-FUNC-097. Saves the educator's edit of their own draft and clears any earlier confirmation. */
export async function saveHuddle(sql: Sql, session: Session, input: HuddleEdit, overrides: Partial<HuddleDeps> = {}): Promise<EducatorHuddle> {
  const d = { ...huddleDefaults(), ...overrides };
  const script = input.script.trim();
  const questions: HuddleQuestion[] = input.questions.map((q) => ({ step: q.step, stem: q.stem.trim(), options: q.options.map((o) => o.trim()), answerIndex: q.answerIndex }));
  if (script === '') throw new HuddleInvalid(CONTENT_PROBLEM_TEXT.empty_script);
  if (countWords(script) > HUDDLE_MAX_WORDS) throw new HuddleInvalid(CONTENT_PROBLEM_TEXT.too_long);
  if (!questionsValid(questions)) throw new HuddleInvalid(CONTENT_PROBLEM_TEXT.questions_invalid);
  return sql.begin(async (tx) => {
    const row = await ownRowForUpdate(tx, session, input.huddleId);
    if (row.status !== 'draft') throw new HuddleConflict('An approved huddle cannot be edited. Use "Revise huddle" first.');
    if (row.summary_json.revision !== input.revision) throw new HuddleConflict(HUDDLE_STALE_REVISION);
    const patch = { script, questions, revision: input.revision + 1, edited: true, confirmation: null };
    await tx`update preceptor_weekly_digests set summary_json = summary_json || ${tx.json(patch)}::jsonb where id = ${row.id}`;
    const [after] = await huddleRows(tx, { id: row.id });
    return toEducatorHuddle(after!, session.profileId, d);
  });
}

/**
 * REQ-FUNC-098, 128 (lean). Approval is the educator's action only. In one transaction it rechecks
 * ownership, unit, the revision, the warning's current evidence and level, every cited excerpt against
 * today's files, and the content rules. What it verifies: each citation is an approved excerpt for the cue
 * and the text meets the code rules. What it does not: that the script and answers follow from the
 * excerpts. That rests on the educator's confirmation, recorded with the content hash.
 */
export async function approveHuddle(
  sql: Sql,
  session: Session,
  input: { huddleId: string; revision: number; confirmed: boolean },
  overrides: Partial<HuddleDeps> = {},
): Promise<EducatorHuddle> {
  const d = { ...huddleDefaults(), ...overrides };
  if (input.confirmed !== true) throw new HuddleInvalid(HUDDLE_CONFIRM_REQUIRED);
  return sql.begin(async (tx) => {
    const row = await ownRowForUpdate(tx, session, input.huddleId);
    const r = row.summary_json;
    if (row.status !== 'draft') throw new HuddleConflict('This huddle is already approved.');
    if (r.revision !== input.revision) throw new HuddleConflict(HUDDLE_STALE_REVISION);
    const [w] = await tx<{ level: string; hash: string | null }[]>`
      select level, summary_json->>'evidenceHash' as hash from unit_warnings where id = ${row.warning_id} and unit_id = ${row.unit_id} for share`;
    if (!w || w.level !== 'alert' || w.hash !== r.evidenceHash) throw new HuddleConflict(HUDDLE_EVIDENCE_CHANGED);
    if (isStale(row, d)) throw new HuddleConflict(HUDDLE_POLICY_CHANGED);
    const problems = checkHuddleContent(r);
    if (problems.length > 0) throw new HuddleConflict(CONTENT_PROBLEM_TEXT[problems[0]!]);

    const contentHash = huddleContentHash(r);
    const [now] = await tx<{ now: Date }[]>`select clock_timestamp() as now`;
    const confirmation: HuddleConfirmation = { confirmedBy: session.profileId, confirmedAt: now!.now.toISOString(), contentHash, text: HUDDLE_CONFIRM_TEXT };
    await tx`
      update preceptor_weekly_digests
         set status = 'approved_published', approved_by = ${session.profileId}, approved_at = ${now!.now}, content_hash = ${contentHash},
             summary_json = summary_json || ${tx.json({ confirmation })}::jsonb
       where id = ${row.id}`;
    const [after] = await huddleRows(tx, { id: row.id });
    return toEducatorHuddle(after!, session.profileId, d);
  });
}

/**
 * The way back after a policy change (and for any later change of mind). No model call. Returns the
 * owner's huddle to draft with the excerpts the files give today, clears the approval and the
 * confirmation, and increments the revision. With no eligible excerpt left it becomes a draft with no
 * citations, which approval refuses. Script and questions are kept for the educator to edit.
 */
export async function reviseHuddle(sql: Sql, session: Session, input: { huddleId: string; revision: number }, overrides: Partial<HuddleDeps> = {}): Promise<EducatorHuddle> {
  const d = { ...huddleDefaults(), ...overrides };
  return sql.begin(async (tx) => {
    const row = await ownRowForUpdate(tx, session, input.huddleId);
    if (row.summary_json.revision !== input.revision) throw new HuddleConflict(HUDDLE_STALE_REVISION);
    const patch = { citations: currentExcerpts(row, d), revision: input.revision + 1, confirmation: null };
    await tx`
      update preceptor_weekly_digests
         set status = 'draft', approved_by = null, approved_at = null, content_hash = null,
             summary_json = summary_json || ${tx.json(patch)}::jsonb
       where id = ${row.id}`;
    const [after] = await huddleRows(tx, { id: row.id });
    return toEducatorHuddle(after!, session.profileId, d);
  });
}

// ---------------------------------------------------------------------------
// Route wiring (SDD §5): POST /api/educator/huddle-generate, PATCH /api/educator/huddles/:id,
// POST /api/educator/huddles/:id/approve, POST /api/educator/huddles/:id/revise
// ---------------------------------------------------------------------------

const uuid = z.string().refine(isUuid);
const revision = z.number().int().min(1);

/** Maps this module's errors to the shared error shape. A kill switch or the budget gives the paused text. */
async function mapped<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof HuddleNotFound) throw new ApiFailure('not_found');
    if (err instanceof HuddleInvalid) throw new ApiFailure('validation', err.message);
    if (err instanceof HuddleConflict) throw new ApiFailure('conflict', err.message);
    if (err instanceof HuddleAccessError) throw new ApiFailure('forbidden');
    if (err instanceof LimitError && (err.code === 'model_paused' || err.code === 'budget_exhausted')) throw new ApiFailure('upstream', HUDDLE_PAUSED);
    if (err instanceof HuddleUnavailable) throw new ApiFailure('upstream');
    throw err;
  }
}

/** Owner of the huddle a request names; anything that is not a huddle has none. */
const huddleOwner = async (input: { id: string }, sql: Sql): Promise<string | null> =>
  (await sql<{ created_by: string | null }[]>`select created_by from preceptor_weekly_digests where id = ${input.id} and kind = 'huddle'`)[0]?.created_by ?? null;

export const huddleGenerateInput = z.strictObject({ warningId: uuid });
type GenerateInput = z.infer<typeof huddleGenerateInput>;
/** Guests may post: the handler creates only a row the session's own profile owns, with a private audience. */
export const huddleGenerateOptions = {
  role: 'educator',
  input: huddleGenerateInput,
  guestMutation: 'session',
} as const satisfies ApiOptions<GenerateInput, 'educator'>;
export async function huddleGenerateHandler(ctx: ApiContext<GenerateInput, 'educator'>): Promise<GenerateResult> {
  return mapped(() => generateHuddle(ctx.sql, ctx.session, ctx.input.warningId));
}

export const huddleSaveInput = z.strictObject({
  id: uuid,
  revision,
  script: z.string().max(4000),
  questions: z
    .array(z.strictObject({ step: z.enum(QUESTION_STEPS), stem: z.string().max(600), options: z.array(z.string().max(300)).max(8), answerIndex: z.number() }))
    .max(4),
});
type SaveInput = z.infer<typeof huddleSaveInput>;
export const huddleSaveOptions = {
  role: 'educator',
  input: huddleSaveInput,
  guestMutation: 'target',
  owner: huddleOwner,
} as const satisfies ApiOptions<SaveInput, 'educator'>;
export async function huddleSaveHandler(ctx: ApiContext<SaveInput, 'educator'>): Promise<EducatorHuddle> {
  const { id, ...rest } = ctx.input;
  return mapped(() => saveHuddle(ctx.sql, ctx.session, { huddleId: id, ...rest }));
}

export const huddleApproveInput = z.strictObject({ id: uuid, revision, confirmed: z.boolean() });
type ApproveInput = z.infer<typeof huddleApproveInput>;
export const huddleApproveOptions = {
  role: 'educator',
  input: huddleApproveInput,
  guestMutation: 'target',
  owner: huddleOwner,
} as const satisfies ApiOptions<ApproveInput, 'educator'>;
export async function huddleApproveHandler(ctx: ApiContext<ApproveInput, 'educator'>): Promise<EducatorHuddle> {
  return mapped(() => approveHuddle(ctx.sql, ctx.session, { huddleId: ctx.input.id, revision: ctx.input.revision, confirmed: ctx.input.confirmed }));
}

export const huddleReviseInput = z.strictObject({ id: uuid, revision });
type ReviseInput = z.infer<typeof huddleReviseInput>;
export const huddleReviseOptions = {
  role: 'educator',
  input: huddleReviseInput,
  guestMutation: 'target',
  owner: huddleOwner,
} as const satisfies ApiOptions<ReviseInput, 'educator'>;
export async function huddleReviseHandler(ctx: ApiContext<ReviseInput, 'educator'>): Promise<EducatorHuddle> {
  return mapped(() => reviseHuddle(ctx.sql, ctx.session, { huddleId: ctx.input.id, revision: ctx.input.revision }));
}
