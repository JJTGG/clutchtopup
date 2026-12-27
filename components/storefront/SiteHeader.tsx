import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export type StorefrontSection = "marketplace" | "games" | "orders" | "account" | "login";

export async function SiteHeader({ current }: { current?: StorefrontSection }) {
  let signedIn = false;
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    signedIn = !error && !!user && !user.is_anonymous;
  } catch {
    // Navigation is not an authorization decision. Show only public links
    // when the session cannot be verified; protected routes remain guarded.
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="brand" aria-label="ClutchTopUp home">
          Clutch<span>TopUp</span>
        </Link>
        <nav className="site-nav" aria-label="Main navigation">
          <Link href="/" aria-current={current === "marketplace" ? "page" : undefined}>Marketplace</Link>
          <Link href="/games" aria-current={current === "games" ? "page" : undefined}>Gaming</Link>
          <Link href="/orders" aria-current={current === "orders" ? "page" : undefined}>Orders</Link>
          {signedIn ? (
            <Link href="/account" aria-current={current === "account" ? "page" : undefined}>Account</Link>
          ) : (
            <Link href="/auth/login" aria-current={current === "login" ? "page" : undefined}>Log in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}
