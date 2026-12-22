import Link from "next/link";
import {notFound} from "next/navigation";
import {SiteFooter} from "@/components/storefront/SiteFooter";
import {SiteHeader} from "@/components/storefront/SiteHeader";
import {createClient} from "@/lib/supabase/server";
import {customerOrder} from "@/lib/orders/lifecycle";
import {statusLabel,paymentLabels,deliveryLabels,money} from "@/lib/orders/lifecycle-contract";
import PayButton from "./pay-button";

export const dynamic="force-dynamic";

export default async function OrderPage({params}:{params:Promise<{orderNumber:string}>}){
  const {orderNumber}=await params;
  const client=await createClient();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user||user.is_anonymous)notFound();
  let order;
  try{order=await customerOrder(orderNumber);}catch{
    return <><SiteHeader/><main className="storefront-shell order-page"><h1>Order tracking unavailable</h1><p>We cannot verify your order status right now. Do not start another payment. Try refreshing later.</p><Link href="/orders">Order history</Link></main></>;
  }
  if(!order)notFound();
  const canPay=order.can_pay&&Boolean(user.email&&user.email_confirmed_at)&&
    process.env.CTU_PAYMENT_INITIALIZATION_ENABLED==="true"&&
    (process.env.MONNIFY_BASE_URL??"https://sandbox.monnify.com")==="https://sandbox.monnify.com";
  return <><SiteHeader/><main className="storefront-shell order-page">
    <header className="order-heading">
      <Link className="back-link" href="/orders">Order history</Link>
      <p className="eyebrow">Order {order.order_number}</p>
      <h1>{statusLabel(order)}</h1>
      <p className="lead">Payment and delivery are verified separately.</p>
    </header>
    <div className="order-layout"><section className="order-main">
      <section className="order-status-card">
        <h2>Order tracking</h2>
        <div className="order-timeline">
          <div className="order-step complete"><div className="order-step-marker">1</div><div><p className="order-step-label">Order</p><strong>Received</strong></div></div>
          <div className={"order-step "+(order.payment_state==="confirmed"?"complete":order.review_required?"failed":"active")}><div className="order-step-marker">2</div><div><p className="order-step-label">Payment</p><strong>{paymentLabels[order.payment_state]}</strong></div></div>
          <div className={"order-step "+(order.delivery_state==="delivered"&&!order.review_required?"complete":order.delivery_state==="review"?"failed":"waiting")}><div className="order-step-marker">3</div><div><p className="order-step-label">Delivery</p><strong>{deliveryLabels[order.delivery_state]}</strong></div></div>
        </div>
      </section>
      {order.review_required?<div className="order-message error"><strong>Order needs review</strong><span>Do not make another payment. Keep this order number for support.</span></div>:
        order.payment_state==="verification_pending"?<div className="order-message"><strong>Payment verification pending</strong><span>Do not pay again while this order is being verified.</span></div>:
        canPay?<div className="order-payment-card"><div><h2>{order.payment_state==="checkout_ready"?"Continue checkout":"Complete payment"}</h2><p>Continue to the configured payment checkout.</p></div><PayButton orderId={order.id}/></div>:
        order.can_pay?<div className="order-message"><strong>Checkout unavailable</strong><span>Payment is not currently available for this order.</span></div>:null}
      <section className="order-status-card"><h2>Transaction records</h2>
        {order.transactions.length===0?<p>No transaction records yet.</p>:<ul className="lifecycle-list">{order.transactions.slice(0,50).map(t=>
          <li key={t.id}><div><strong>{t.type} · {t.status}</strong><span>{new Date(t.created_at).toISOString().slice(0,10)}</span></div><strong>{money(t.currency,t.amount)}</strong></li>)}</ul>}
        {order.transactions.length>50&&<p>Showing the latest 50 records only.</p>}
        <p className="lifecycle-note">Recorded transactions are not proof of bank settlement or a completed refund.</p>
      </section>
    </section><aside className="order-summary"><h2>Order summary</h2>
      {order.items.slice(0,100).map(item=><div className="order-summary-item" key={item.id}><div><strong>{item.name}</strong><span>Quantity: {item.quantity}</span></div><strong>{money(order.currency,item.subtotal)}</strong></div>)}
      {order.items.length>100&&<p>Showing 100 items only.</p>}
      <div className="order-summary-total"><span>Total</span><strong>{money(order.currency,order.total)}</strong></div>
      <Link className="order-secondary-action" href="/games">Browse games</Link>
    </aside></div>
  </main><div className="storefront-shell"><SiteFooter/></div></>;
}
