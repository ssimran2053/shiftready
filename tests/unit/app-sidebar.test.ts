// No ticket (UI only). The side navigation: which link is marked current, and that each role sees only its own links.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const state = { pathname: '/educator' };
vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));

import { activeHref, AppSidebar, type SidebarLink } from '@/components/shared/AppSidebar';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const LINKS: SidebarLink[] = [
  { href: '/educator', label: 'Educator dashboard', icon: 'chart' },
  { href: '/educator/review', label: 'Review queue', icon: 'none' },
  { href: '/limitations', label: 'Limits and assumptions', icon: 'info' },
];

describe('side navigation', () => {
  it('marks the link with the longest matching address', () => {
    expect(activeHref('/educator', LINKS)).toBe('/educator');
    expect(activeHref('/educator/alerts/abc', LINKS)).toBe('/educator');
    expect(activeHref('/educator/review', LINKS)).toBe('/educator/review');
    expect(activeHref('/educators', LINKS)).toBeNull();
    expect(activeHref('/learn', LINKS)).toBeNull();
  });

  it('renders one current link, the given links and the way back to sign-in', () => {
    state.pathname = '/educator/review';
    const html = renderToStaticMarkup(createElement(AppSidebar, { home: '/educator', workspace: 'Educator workspace', links: LINKS }));
    expect(html.split('aria-current="page"').length - 1).toBe(1);
    expect(html.match(/<a[^>]*href="\/educator\/review"[^>]*>/)?.[0]).toContain('aria-current="page"');
    expect(html).toContain('Main navigation');
    expect(html).toContain('href="/login"');
    expect(html).toContain('Synthetic data. Training prototype.');
  });

  it('the learner layout lists no educator address and the educator layout lists no learner address', () => {
    expect(read('app/(learner)/layout.tsx')).not.toContain('/educator');
    expect(read('app/(educator)/layout.tsx')).not.toContain('/learn');
  });

  it('the sidebar and the layouts read no session, cookie or database', () => {
    for (const f of ['components/shared/AppSidebar.tsx', 'components/shared/AppFrame.tsx', 'app/(learner)/layout.tsx', 'app/(educator)/layout.tsx']) {
      expect(read(f), f).not.toMatch(/from '@\/lib\/(db|auth|page-session)'|next\/headers/);
    }
  });
});
