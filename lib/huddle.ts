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

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { jsonOutputFormat } from '@/lib/ai/anthropic';
import { ProviderError } from '@/lib/audit';
import { usageOf, type RawResponse } from '@/lib/scoring';

export * from './huddle-shared';
import {
  citationLine,
  countWords,
  formatEffectiveDate,
  HUDDLE_MAX_WORDS,
  QUESTION_OPTIONS,
  QUESTION_STEPS,
  type ContentProblem,
  type HuddleCitation,
  type HuddleQuestion,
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

const POLICY_DIR = new URL('../content/policies/', import.meta.url);

/** Reads every policy file. Not cached: a changed file is seen on the next read. */
export function loadPolicies(dir: URL = POLICY_DIR): PolicyVersion[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => parsePolicyFile(readFileSync(new URL(f, dir), 'utf8')));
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

export function loadCueLinks(file: URL = new URL('cue-policy-map.json', POLICY_DIR)): CueLink[] {
  return CueMapFile.parse(JSON.parse(readFileSync(file, 'utf8'))).links;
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
