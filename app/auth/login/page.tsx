import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import Link from "next/link";
import {checkoutReturn} from "@/lib/orders/checkout-contract";
import { login } from "@/app/actions/auth";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    registered?: string;
    next?: string|string[];
  }>;
}) {
  const params = await searchParams;
  const next=checkoutReturn(params.next);

  return (
    <StorefrontLayout className="auth-shell" current="login">
      <section className="auth-card">
        <p className="eyebrow">CLUTCHTOPUP</p>
        <h1>Log in</h1>

        {params.registered && (
          <p className="notice">Check your email for verification instructions before logging in.</p>
        )}

        {params.error === "logout_failed" ? (
          <p role="alert" className="error">We could not confirm sign-out. Session revocation may have failed. Check your account before leaving a shared device.</p>
        ) : params.error && (
          <p className="error">Unable to log in. Check your details.</p>
        )}

        <form action={login} className="auth-form">
          <input type="hidden" name="next" value={next}/>
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" />
          </label>

          <label>
            Password
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>

          <button type="submit">Log in</button>
        </form>

        <p className="auth-footer">
          No account? <Link href={"/auth/signup?"+new URLSearchParams({next})}>Create one</Link>
        </p>
      </section>
    </StorefrontLayout>
  );
}
