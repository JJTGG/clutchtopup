import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import Link from "next/link";
import {checkoutReturn} from "@/lib/orders/checkout-contract";
import { signup } from "@/app/actions/auth";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string|string[] }>;
}) {
  const params = await searchParams;
  const next=checkoutReturn(params.next);

  return (
    <StorefrontLayout className="auth-shell">
      <section className="auth-card">
        <p className="eyebrow">CLUTCHTOPUP</p>
        <h1>Create account</h1>

        {params.error && (
          <p className="error">
            Account creation failed. Use a valid email and a password of at
            least 8 characters.
          </p>
        )}

        <form action={signup} className="auth-form">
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
              minLength={8}
              required
              autoComplete="new-password"
            />
          </label>

          <button type="submit">Create account</button>
        </form>

        <p className="auth-footer">
          Already registered? <Link href={"/auth/login?"+new URLSearchParams({next})}>Log in</Link>
        </p>
      </section>
    </StorefrontLayout>
  );
}
