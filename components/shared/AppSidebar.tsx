'use client';
// No ticket (UI only, from the Nov 13 frontend preview). Side navigation for the learner and educator pages.
// The links are fixed per route group and passed in by its layout: a learner page never lists educator links.
// It reads no session and no data; each page still checks its own session.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { StateIcon, type StateIconName } from '@/components/ui/StateIcon';
import { LogoMark } from './Logo';

export type SidebarLink = { href: string; label: string; icon: StateIconName };

/** The link whose address is the longest prefix of the current path, so "/educator/review" does not also mark "/educator". */
export function activeHref(pathname: string, links: readonly SidebarLink[]): string | null {
  const matches = links.filter((l) => pathname === l.href || pathname.startsWith(`${l.href}/`));
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

export function AppSidebar({ home, workspace, links }: { home: string; workspace: string; links: readonly SidebarLink[] }) {
  const active = activeHref(usePathname() ?? '', links);
  return (
    <aside className="sidebar">
      <Link href={home} className="sidebar__brand">
        <LogoMark />
        ShiftReady
      </Link>
      <p className="sidebar__caption">{workspace}</p>
      <nav aria-label="Main navigation" className="sidebar__nav">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="sidebar__link" aria-current={l.href === active ? 'page' : undefined}>
            <StateIcon name={l.icon} />
            {l.label}
          </Link>
        ))}
      </nav>
      <div className="sidebar__bottom">
        <p className="sidebar__note">Synthetic data. Training prototype.</p>
        <Link href="/login" className="sidebar__link">
          <StateIcon name="group" />
          Back to sign-in
        </Link>
      </div>
    </aside>
  );
}
