// Ticket L1.3 (F007, F009, N041). Exact label text, and no banned claims anywhere in app copy.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOT_REVIEWED_TEXT } from '@/components/shared/NotReviewedBadge';
import { SYNTHETIC_BANNER_TEXT } from '@/components/shared/SyntheticBanner';
import { TRAINING_FOOTER_TEXT } from '@/components/shared/TrainingFooter';
import { NOTICE_LINES } from '@/lib/auth';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|css)$/.test(name)) out.push(full);
  }
  return out;
}

const files = [...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'components'))];
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

describe('app copy', () => {
  it('uses the exact REQ-FUNC-007 and REQ-FUNC-009 label text', () => {
    expect(SYNTHETIC_BANNER_TEXT).toBe('SYNTHETIC TRAINING PATIENT — NOT REAL PHI');
    expect(NOT_REVIEWED_TEXT).toBe('Not clinically reviewed');
  });

  it('puts the training-only footer in the root layout', () => {
    expect(TRAINING_FOOTER_TEXT).toMatch(/Training prototype only/);
    expect(read('app/layout.tsx')).toContain('<TrainingFooter />');
    expect(read('components/shared/TrainingFooter.tsx')).toContain('href="/limitations"');
  });

  it('never claims validation, licensing or hospital testing (CLAUDE.md §6, N041)', () => {
    const banned = /clinically validated|nurse-led|hospital-tested|\bRN\b|\bFNP\b|licensed (nurse|clinician)s? (reviewed|approved|validated)/i;
    for (const f of files) expect(readFileSync(f, 'utf8'), path.relative(ROOT, f)).not.toMatch(banned);
    expect(NOTICE_LINES.join(' ')).not.toMatch(banned);
  });

  it('labels every number on the limitations page as measured or a design target', () => {
    const page = read('app/limitations/page.tsx');
    expect(page).toContain('(measured)');
    expect(page).toContain('design targets');
    expect(page).toContain('sensitivity 33%');
    expect(page).toContain('positive predictive value 25%');
    expect(page).toContain('0.07 false Alerts per 26 control');
  });

  it('the health route is public and returns no detail', () => {
    const route = read('app/api/health/route.ts');
    expect(route).toContain("role: 'public'");
    expect(route).not.toMatch(/process\.env|DATABASE_URL|err\.message/);
  });
});
