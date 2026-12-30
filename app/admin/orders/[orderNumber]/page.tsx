import Link from "next/link";
import {notFound} from "next/navigation";
import {requireAdmin} from "@/lib/admin/auth";
import {AdminNavigation} from "@/components/admin/AdminNavigation";
import {adminOrder} from "@/lib/orders/admin-inspection";
import {evidenceLabel,type AdminOrder} from "@/lib/orders/admin-inspection-contract";
import {money,paymentLabels,deliveryLabels} from "@/lib/orders/lifecycle-contract";

export const dynamic="force-dynamic";
function RecordedMoney({currency,amount}:{currency:string|null;amount:string|null}){
  return <strong>{currency&&amount!==null?money(currency,amount):"Amount unavailable"}</strong>;
}
export default async function AdminOrderPage({params}:{params:Promise<{orderNumber:string}>}){
  await requireAdmin();
  const {orderNumber}=await params;
  let order:AdminOrder|null=null,failed=false;
  try{order=await adminOrder(orderNumber);}catch{failed=true;}
  if(!order&&!failed)notFound();
  return <main className="admin-shell admin-workspace">
    <header className="admin-workspace-heading"><div><p className="eyebrow">ClutchTopUp administration</p><h1>Order evidence</h1>{order&&<p>{order.order_number}</p>}</div><Link href="/admin/orders" className="secondary-action">Back to orders</Link></header>
    <AdminNavigation current="/admin/orders"/>
    {!order?<section className="ops-panel"><p role="alert">Order inspection unavailable. No financial status can be verified.</p></section>:<>
      <section className="ops-panel ops-order-summary" aria-labelledby="evidence-summary">
        <div className="admin-section-heading"><h2 id="evidence-summary">Reconciliation evidence</h2><p>Internal records only. Bank settlement is not verified by this screen.</p></div>
        <dl className="ops-summary-grid"><div><dt>Order total</dt><dd>{money(order.currency,order.total)}</dd></div><div><dt>Evidence assessment</dt><dd>{evidenceLabel(order)}</dd></div><div><dt>Payment</dt><dd>{paymentLabels[order.payment_state]}</dd></div><div><dt>Delivery</dt><dd>{deliveryLabels[order.delivery_state]}</dd></div></dl>
        <Link className="secondary-action" href="/admin/operations">Open exception review</Link>
      </section>
      <div className="ops-record-grid">
        <section className="ops-panel" aria-labelledby="payment-records"><h2 id="payment-records">Payment records</h2>{order.payments.length===0?<p>No payment records.</p>:<ul className="ops-record-list">{order.payments.slice(0,25).map(p=><li key={p.id}><div><strong>{p.provider} · {p.status}</strong><span>Payment ID: {p.id}</span><time dateTime={p.created_at}>{p.created_at}</time></div><RecordedMoney currency={p.currency} amount={p.amount}/></li>)}</ul>}{order.payments.length>25&&<p>Showing only the latest 25 records.</p>}</section>
        <section className="ops-panel" aria-labelledby="transaction-records"><h2 id="transaction-records">Transaction records</h2>{order.transactions.length===0?<p>No transaction records.</p>:<ul className="ops-record-list">{order.transactions.slice(0,50).map(t=><li key={t.id}><div><strong>{t.type} · {t.status}</strong><span>Transaction ID: {t.id}</span><time dateTime={t.created_at}>{t.created_at}</time></div><RecordedMoney currency={t.currency} amount={t.amount}/></li>)}</ul>}{order.transactions.length>50&&<p>Showing only the latest 50 records.</p>}</section>
        <section className="ops-panel" aria-labelledby="observation-records"><h2 id="observation-records">Linked verification observations</h2><p>Provider observations linked to recorded payment IDs, not a bank statement. Unmatched events remain in the review queue.</p>{order.observations.length===0?<p>No linked verification observations.</p>:<ul className="ops-record-list">{order.observations.slice(0,50).map(v=><li key={v.id}><div><strong>{v.disposition} · {v.reason.replaceAll("_"," ")}</strong><span>Payment ID: {v.payment_id}</span><time dateTime={v.created_at}>{v.created_at}</time></div><RecordedMoney currency={v.currency} amount={v.amount}/></li>)}</ul>}{order.observations.length>50&&<p>Showing only the latest 50 records.</p>}</section>
        <section className="ops-panel" aria-labelledby="refund-records"><h2 id="refund-records">Refund records</h2>{order.refunds.length===0?<p>No refund records.</p>:<ul className="ops-record-list">{order.refunds.slice(0,25).map(r=><li key={r.id}><div><strong>{r.status}</strong><span>Refund ID: {r.id}</span><span>Payment ID: {r.payment_id}</span></div><RecordedMoney currency={r.currency} amount={r.amount}/></li>)}</ul>}{order.refunds.length>25&&<p>Showing only 25 records.</p>}</section>
      </div>
      <section className="ops-panel" aria-labelledby="item-records"><h2 id="item-records">Order items</h2>{order.items.length===0?<p>No order items.</p>:<ul className="ops-record-list">{order.items.slice(0,100).map(i=><li key={i.id}><div><strong>{i.name}</strong><span>Quantity: {i.quantity}</span></div><RecordedMoney currency={order.currency} amount={i.subtotal}/></li>)}</ul>}{order.items.length>100&&<p>Showing only 100 items.</p>}</section>
      <aside className="ops-boundary"><strong>Read-only inspection</strong><p>No payment, refund, settlement or delivery action can be performed here. Acknowledging an exception is review only.</p></aside>
    </>}
  </main>;
}
