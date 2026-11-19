// No ticket (UI only). Side navigation for the learner pages. Reads no session: each page checks its own.
import type { ReactNode } from 'react';
import { AppFrame } from '@/components/shared/AppFrame';
import type { SidebarLink } from '@/components/shared/AppSidebar';

const LINKS: readonly SidebarLink[] = [
  { href: '/learn', label: 'Learner practice', icon: 'chart' },
  { href: '/limitations', label: 'Limits and assumptions', icon: 'info' },
  { href: '/learn/settings', label: 'Settings', icon: 'group' },
];

export default function LearnerLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame home="/learn" workspace="Learner workspace" links={LINKS}>
      {children}
    </AppFrame>
  );
}
