import type { ReactNode } from "react";
import { SiteHeader, type StorefrontSection } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

export function StorefrontLayout({
  children,
  current,
  className = "",
}: {
  children: ReactNode;
  current?: StorefrontSection;
  className?: string;
}) {
  return (
    <div className="storefront-layout">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <SiteHeader current={current} />
      <main id="main-content" tabIndex={-1} className={`storefront-shell ${className}`}>
        {children}
      </main>
      <div className="storefront-footer-shell">
        <SiteFooter />
      </div>
    </div>
  );
}
