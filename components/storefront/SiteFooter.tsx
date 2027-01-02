import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div>
        <span className="footer-brand">ClutchTopUp</span>
        <span>Your digital world, topped up.</span>
      </div>
      <nav aria-label="Footer navigation">
        <Link href="/">Marketplace</Link>
        <Link href="/games">Gaming</Link>
        <Link href="/orders">Order history</Link>
      </nav>
      <div className="footer-support">
        <strong>Customer support</strong>
        <a href="mailto:clutchtopup@gmail.com">clutchtopup@gmail.com</a>
        <a href="tel:+2349052348572">+234 905 234 8572</a>
        <a href="https://wa.me/2349052348572">WhatsApp</a>
      </div>
    </footer>
  );
}
