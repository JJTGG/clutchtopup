import Link from "next/link";
import {redirect} from "next/navigation";
import {SiteHeader} from "@/components/storefront/SiteHeader";
import {SiteFooter} from "@/components/storefront/SiteFooter";
import {createClient} from "@/lib/supabase/server";
import {customerHistory} from "@/lib/orders/lifecycle";
import {money,statusLabel} from "@/lib/orders/lifecycle-contract";
export const dynamic="force-dynamic";
export default async function OrdersPage({searchParams}:{searchParams:Promise<{at?:string|string[];id?:string|string[]}>}){
  const client=await createClient();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user||user.is_anonymous)redirect("/auth/login");
  const {at,id}=await searchParams;
  let rows;
  try{rows=await customerHistory(at,id);}catch{
    return <><SiteHeader/><main className="storefront-shell order-page"><h1>Order history unavailable</h1><p>Unable to load verified order records.</p><Link href="/orders">Reload history</Link></main></>;
  }
  const visible=rows.slice(0,25),last=visible.at(-1);
  return <><SiteHeader/><main className="storefront-shell order-page"><header className="order-heading"><h1>Order history</h1><p className="lead">Track your orders and payment records.</p></header>
    <section className="order-status-card">
      {visible.length===0?<p>No orders on this page.</p>:<ul className="lifecycle-list">{visible.map(o=><li key={o.id}><div><Link href={"/orders/"+encodeURIComponent(o.order_number)}><strong>{o.order_number}</strong></Link><span>{new Date(o.created_at).toISOString().slice(0,10)} · {statusLabel(o)}</span></div><strong>{money(o.currency,o.total)}</strong></li>)}</ul>}
      <nav className="lifecycle-nav" aria-label="Order history pages">{id&&<Link href="/orders">Newest orders</Link>}{rows.length>25&&last&&<Link href={"/orders?"+new URLSearchParams({at:last.created_at,id:last.id})}>Older orders</Link>}</nav>
    </section></main><div className="storefront-shell"><SiteFooter/></div></>;
}
