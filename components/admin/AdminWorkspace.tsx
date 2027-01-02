import type { ReactNode } from "react";
import { AdminNavigation, type AdminSection } from "./AdminNavigation";

export function AdminWorkspace({current,children}:{current:AdminSection;children:ReactNode}) {
  return <div className="admin-frame">
    <a className="skip-link" href="#admin-content">Skip to administration content</a>
    <aside className="admin-sidebar">
      <div className="admin-brand">
        <strong>Clutch<span>TopUp</span></strong>
        <span>Administration</span>
      </div>
      <AdminNavigation current={current}/>
    </aside>
    <main id="admin-content" tabIndex={-1} className="admin-shell admin-workspace">{children}</main>
  </div>;
}
