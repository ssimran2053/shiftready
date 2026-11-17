// Ticket L1.2. Static checks that keep routes behind lib/api.ts. These support the behavioral tests;
// they do not prove that every provider call goes through runModelAction (tests/db/guest-access.test.ts does).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SKIP = new Set(['node_modules', '.next', '.git', 'dist', 'build', 'coverage', 'docs', 'spikes', 'submission', '.claude', '.idea']);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join('/');
const files = walk(ROOT);
const source = (f: string) => readFileSync(f, 'utf8');
const code = files.filter((f) => !rel(f).startsWith('tests/'));

describe('route and provider guards (static)', () => {
  it('finds the L1.2 route', () => {
    expect(files.map(rel)).toContain('app/api/notice/accept/route.ts');
  });

  it('every app/api route exports only withApi handlers', () => {
    const routes = files.filter((f) => /^app\/api\/.*\/route\.ts$/.test(rel(f)));
    expect(routes.length).toBeGreaterThan(0);
    for (const f of routes) {
      const s = source(f);
      const exports = s.match(/^export\s.*$/gm) ?? [];
      expect(exports.length, rel(f)).toBeGreaterThan(0);
      for (const line of exports) {
        // B4 (Nov 17): a numeric route maxDuration is the one other export allowed.
        if (/^export const maxDuration = \d+;$/.test(line)) continue;
        expect(line, rel(f)).toMatch(/^export const (GET|POST|PUT|PATCH|DELETE|HEAD) = withApi\(/);
      }
      expect(s, rel(f)).toMatch(/from '@\/lib\/api'/);
    }
  });

  it("'use server' appears only in the guest login action", () => {
    const withDirective = code.filter((f) => /^\s*['"]use server['"]/m.test(source(f))).map(rel);
    expect(withDirective).toEqual(['app/(auth)/login/actions.ts']);
  });

  it('the login actions take no arguments', () => {
    const s = source(path.join(ROOT, 'app/(auth)/login/actions.ts'));
    const exported = s.match(/^export async function \w+\(([^)]*)\)/gm) ?? [];
    expect(exported).toEqual(['export async function continueAsLearner()', 'export async function continueAsEducator()']);
  });

  it('the Anthropic SDK is imported only under lib/ai/', () => {
    const importers = code.filter((f) => /from ['"]@anthropic-ai\/sdk/.test(source(f))).map(rel);
    expect(importers.filter((f) => !f.startsWith('lib/ai/'))).toEqual([]);
  });

  it('audit_log is written only in lib/audit.ts', () => {
    const writers = code.filter((f) => /insert\s+into\s+audit_log/i.test(source(f))).map(rel);
    expect(writers).toEqual(['lib/audit.ts']);
  });

  it('no client-supplied forwarding header is read anywhere', () => {
    const readers = code.filter((f) => /['"](x-forwarded-for|x-real-ip|forwarded)['"]/i.test(source(f))).map(rel);
    expect(readers).toEqual([]);
  });
});
