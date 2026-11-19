// No ticket (UI only, from the Nov 13 frontend preview). Sidebar plus page area, used by the learner and educator layouts.
import type { ReactNode } from 'react';
import { AppSidebar, type SidebarLink } from './AppSidebar';

export function AppFrame({ home, workspace, links, children }: { home: string; workspace: string; links: readonly SidebarLink[]; children: ReactNode }) {
  return (
    <div className="app-frame">
      <a className="skip-link" href="#page-content">
        Skip to content
      </a>
      <AppSidebar home={home} workspace={workspace} links={links} />
      <div className="app-frame__main" id="page-content" tabIndex={-1}>
        {children}
      </div>
    </div>
  );
}
