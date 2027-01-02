import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import { CustomerOrderList } from "@/components/storefront/CustomerOrderList";
import Link from "next/link";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {customerHistory} from "@/lib/orders/lifecycle";
import {parseCursor} from "@/lib/orders/lifecycle-contract";

export const dynamic="force-dynamic";

export default async function OrdersPage({searchParams}:{searchParams:Promise<{at?:string|string[];id?:string|string[]}>}){
  const client=await createClient();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user||user.is_anonymous)redirect("/auth/login");
  const {at,id}=await searchParams;
  let invalid=false;
  try{parseCursor(at,id);}catch{invalid=true;}
  let rows:Awaited<ReturnType<typeof customerHistory>>|null=null;
  if(!invalid){
    try{rows=await customerHistory(at,id);}catch{/* Fail closed, not empty. */}
  }
  const visible=rows?.slice(0,25)??[],last=visible.at(-1);
  return (
    <StorefrontLayout className="customer-dashboard customer-history-page" current="orders">
      <header className="customer-heading">
        <div><h1>Order history</h1><p>Track the progress of your purchases.</p></div>
        <Link href="/account" className="secondary-action">My account</Link>
      </header>
      <section className="customer-panel" aria-labelledby="orders-heading">
        <div className="customer-panel-heading">
          <div><h2 id="orders-heading">{id&&!invalid?"Older orders":"Your orders"}</h2><p>Open an order to see payment and delivery details.</p></div>
          {rows!==null&&<span className="customer-note">{visible.length} {visible.length===1?"order":"orders"} on this page</span>}
        </div>
        {invalid?<div className="customer-empty"><p>This order history link is invalid.</p><Link className="secondary-action" href="/orders">Newest orders</Link></div>:
          rows===null?<div className="customer-empty"><p>Order history unavailable. Try again later.</p><Link className="secondary-action" href="/orders">Reload history</Link></div>:
          visible.length===0?<div className="customer-empty"><p>No orders on this page.</p>{!id&&<Link href="/" className="secondary-action">Browse marketplace</Link>}</div>:
          <CustomerOrderList orders={visible}/>}
        {rows!==null&&(id||rows.length>25)&&<nav className="customer-history-nav" aria-label="Order history pages">
          {id&&<Link className="secondary-action" href="/orders">Newest orders</Link>}
          {rows.length>25&&last&&<Link className="secondary-action" href={"/orders?"+new URLSearchParams({at:last.created_at,id:last.id})}>Older orders</Link>}
        </nav>}
      </section>
      <p className="customer-history-help customer-note">Order totals are not proof of payment. Check the individual order for its verified status and transaction records.</p>
    </StorefrontLayout>
  );
}
