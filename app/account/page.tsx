import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import { CustomerOrderList } from "@/components/storefront/CustomerOrderList";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { createClient } from "@/lib/supabase/server";
import { customerHistory } from "@/lib/orders/lifecycle";

export const dynamic = "force-dynamic";

export default async function AccountPage({searchParams}:{
  searchParams:Promise<{error?:string|string[]}>;
}) {
  const supabase=await createClient();
  const {data:{user},error}=await supabase.auth.getUser();
  if(error||!user||user.is_anonymous)redirect("/auth/login");

  const params=await searchParams;
  const verified=Boolean(user.email&&user.email_confirmed_at);
  let recent:Awaited<ReturnType<typeof customerHistory>>|null=null;
  try { recent=await customerHistory(undefined,undefined); }
  catch { /* Do not present unavailable history as an empty account. */ }

  return (
    <StorefrontLayout className="customer-dashboard customer-account-page" current="account">
      <header className="customer-heading">
        <div><h1>My account</h1><p>Track your purchases and manage your account.</p></div>
        <Link href="/" className="primary-action">Browse marketplace</Link>
      </header>
      {params.error==="forbidden"&&<p role="alert" className="customer-alert">You do not have access to that page.</p>}
      <div className="customer-dashboard-grid">
        <section className="customer-panel customer-recent" aria-labelledby="recent-orders">
          <div className="customer-panel-heading">
            <div><h2 id="recent-orders">Recent orders</h2><p>Open an order to review its payment and delivery.</p></div>
            <Link href="/orders" className="secondary-action">View order history</Link>
          </div>
          {recent===null?<div className="customer-empty">
            <p>Recent orders could not be loaded.</p><a href="/account" className="secondary-action">Reload account</a>
          </div>:recent.length===0?<div className="customer-empty">
            <p>No orders yet.</p><Link href="/" className="secondary-action">Explore services</Link>
          </div>:<CustomerOrderList orders={recent.slice(0,5)}/>}
          {recent!==null&&recent.length>5&&<p className="customer-note">Showing the five most recent orders. Open order history for older records.</p>}
        </section>
        <div className="customer-sidebar">
        <section className="customer-panel customer-account" aria-labelledby="account-details">
          <h2 id="account-details">Account details</h2>
          <dl className="customer-account-list">
            <div><dt>Email</dt><dd>{user.email??"No email on file"}</dd></div>
            <div><dt>Email verification</dt><dd><span className={"customer-order-status "+(verified?"complete":"review")}>{verified?"Verified":"Not verified"}</span></dd></div>
          </dl>
          {!verified&&<p className="customer-note">A verified email is required before creating orders or paying.</p>}
          <h3>Session security</h3>
          <p className="customer-note">Log out when using a shared device.</p>
          <form action={logout}><button className="secondary-action" type="submit">Log out</button></form>
        </section>
        <section className="customer-panel customer-support" aria-labelledby="account-support">
          <h2 id="account-support">Need help?</h2>
          <p className="customer-note">For an order enquiry, include your order number. Never share passwords, PINs or verification codes.</p>
          <div className="customer-support-links">
            <a className="secondary-action" href="mailto:clutchtopup@gmail.com">Email support</a>
            <a className="secondary-action" href="https://wa.me/2349052348572">WhatsApp support</a>
          </div>
        </section>
        </div>
      </div>
    </StorefrontLayout>
  );
}
