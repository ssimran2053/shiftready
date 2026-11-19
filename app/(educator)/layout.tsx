// No ticket (UI only). Side navigation for the educator pages. Reads no session: each page checks its own.
import type { ReactNode } from 'react';
import { AppFrame } from '@/components/shared/AppFrame';
import type { SidebarLink } from '@/components/shared/AppSidebar';

const LINKS: readonly SidebarLink[] = [
  { href: '/educator', label: 'Educator dashboard', icon: 'chart' },
  { href: '/educator/review', label: 'Review queue', icon: 'none' },
  { href: '/limitations', label: 'Limits and assumptions', icon: 'info' },
  { href: '/educator/settings', label: 'Settings', icon: 'group' },
];

export default function EducatorLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame home="/educator" workspace="Educator workspace" links={LINKS}>
      {children}
    </AppFrame>
  );
}
