import Link from "next/link";
import { StorefrontIcon } from "./StorefrontIcon";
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
          <Link href="/" aria-current={current === "marketplace" ? "page" : undefined}><StorefrontIcon name="marketplace" /><span>Marketplace</span></Link>
          <Link href="/games" aria-current={current === "games" ? "page" : undefined}><StorefrontIcon name="gaming" /><span>Gaming</span></Link>
          <Link href="/orders" aria-current={current === "orders" ? "page" : undefined}><StorefrontIcon name="orders" /><span>Orders</span></Link>
          {signedIn ? (
            <Link href="/account" aria-current={current === "account" ? "page" : undefined}><StorefrontIcon name="account" /><span>Account</span></Link>
          ) : (
            <Link href="/auth/login" aria-current={current === "login" ? "page" : undefined}><StorefrontIcon name="account" /><span>Log in</span></Link>
          )}
        </nav>
      </div>
    </header>
  );
}
