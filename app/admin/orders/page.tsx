import Link from "next/link";
import {requireAdmin} from "@/lib/admin/auth";
import {AdminWorkspace} from "@/components/admin/AdminWorkspace";
import {adminOrders} from "@/lib/orders/admin-inspection";
import {parseAdminSearch} from "@/lib/orders/admin-inspection-contract";
import {money,statusLabel,type OrderSummary} from "@/lib/orders/lifecycle-contract";

export const dynamic="force-dynamic";
export default async function AdminOrdersPage({searchParams}:{searchParams:Promise<{q?:string|string[];at?:string|string[];id?:string|string[]}>}){
  await requireAdmin();
  const {q,at,id}=await searchParams;
  let invalid=false;
  try{parseAdminSearch(q,at,id);}catch{invalid=true;}
  let rows:OrderSummary[]|null=null;
  if(!invalid)try{rows=await adminOrders(q,at,id);}catch{/* Unavailable is not empty. */}
  const visible=rows?.slice(0,25)??[],last=visible.at(-1);
  const query=typeof q==="string"&&!invalid?q:"";
  const newest="/admin/orders"+(query?"?"+new URLSearchParams({q:query}):"");
  return <AdminWorkspace current="/admin/orders">
    <header className="admin-workspace-heading"><div><h1>Order inspection</h1><p>Find a recorded order and inspect its financial and delivery evidence.</p></div><Link className="secondary-action" href="/admin/operations">Review queues</Link></header>

    <form className="ops-order-search" role="search" aria-label="Find order" action="/admin/orders" method="get"><label htmlFor="order-number">Exact order number</label><div><input id="order-number" name="q" type="search" maxLength={100} defaultValue={query} placeholder="CT-…" aria-invalid={invalid||undefined}/><button className="primary-action" type="submit">Find order</button><Link href="/admin/orders" className="secondary-action">Clear search</Link></div></form>
    <section className="ops-panel" aria-labelledby="order-records">
      <div className="admin-section-heading"><h2 id="order-records">Order records</h2>{rows!==null&&<p>{visible.length} {visible.length===1?"order":"orders"} on this page{rows.length>25?" · More orders available":""}</p>}</div>
      {invalid?<p role="alert">Invalid order search or page link.</p>:rows===null?<p role="alert">Order inspection unavailable. Reload to try again.</p>:visible.length===0?<p>No matching orders.</p>:
      <ul className="customer-order-list" aria-label="Administrative order records">{visible.map(o=><li className="customer-order-row" key={o.id}>
        <div className="customer-order-identity"><Link prefetch={false} href={"/admin/orders/"+encodeURIComponent(o.order_number)}>{o.order_number}</Link><time dateTime={o.created_at}>{new Date(o.created_at).toISOString().slice(0,10)} UTC</time></div>
        <div className="customer-order-amount"><span>Order total</span><strong>{money(o.currency,o.total)}</strong></div>
        <div className="customer-order-progress"><span className="customer-order-meta">Order status</span><span className={"customer-order-status "+(statusLabel(o)==="Needs attention"?"review":statusLabel(o)==="Delivered"?"complete":"pending")}>{statusLabel(o)}</span></div>
      </li>)}</ul>}
      {rows!==null&&(id||rows.length>25)&&<nav className="customer-history-nav" aria-label="Order pages">{id&&<Link className="secondary-action" href={newest}>Newest orders</Link>}{rows.length>25&&last&&<Link className="secondary-action" href={"/admin/orders?"+new URLSearchParams({...(query?{q:query}:{}),at:last.created_at,id:last.id})}>Older orders</Link>}</nav>}
    </section>
  </AdminWorkspace>;
}
