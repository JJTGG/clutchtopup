import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div>
        <span className="footer-brand">ClutchTopUp</span>
        <span>Digital-value marketplace</span>
      </div>
      <nav aria-label="Footer navigation">
        <Link href="/">Marketplace</Link>
        <Link href="/games">Gaming</Link>
        <Link href="/orders">Order history</Link>
      </nav>
    </footer>
  );
}
