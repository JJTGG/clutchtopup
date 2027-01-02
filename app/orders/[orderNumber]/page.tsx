import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import Link from "next/link";
import {notFound} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {customerOrder} from "@/lib/orders/lifecycle";
import {money} from "@/lib/orders/lifecycle-contract";
import {purchaseView} from "@/lib/orders/purchase-view";
import PayButton from "./pay-button";

export const dynamic="force-dynamic";

export default async function OrderPage({params}:{params:Promise<{orderNumber:string}>}){
  const {orderNumber}=await params;
  const client=await createClient();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user||user.is_anonymous)notFound();
  let order;
  try{order=await customerOrder(orderNumber);}catch{
    return <StorefrontLayout className="order-page" current="orders"><h1>Order tracking unavailable</h1><p>We cannot verify your order status right now. Do not start another payment. Try refreshing later.</p><Link href="/orders">Order history</Link></StorefrontLayout>;
  }
  if(!order)notFound();
  const checkoutEnabled=Boolean(user.email&&user.email_confirmed_at)&&
    process.env.CTU_PAYMENT_INITIALIZATION_ENABLED==="true"&&
    (process.env.MONNIFY_BASE_URL??"https://sandbox.monnify.com")==="https://sandbox.monnify.com";
  const view=purchaseView(order,checkoutEnabled);
  return <StorefrontLayout className="order-page" current="orders">
    <header className="order-heading">
      <Link className="back-link" href="/orders"><span aria-hidden="true">← </span>Order history</Link>
      <div className="order-heading-row">
        <div>
          <p className="order-reference">Order {order.order_number}</p>
          <h1>{view.heading}</h1>
          <p className="lead">Payment and delivery are verified separately.</p>
        </div>
        <a href={"/orders/"+encodeURIComponent(order.order_number)} className="secondary-action">Refresh order status</a>
      </div>
    </header>

    <div className="order-layout purchase-order-layout">
      <section className="order-summary" aria-labelledby="order-summary-heading">
        <h2 id="order-summary-heading">Order summary</h2>
        <p className="lifecycle-note">Stored order amount. No payment is taken simply by creating an order.</p>
        {order.items.slice(0,100).map(item => (
          <div className="order-summary-item" key={item.id}>
            <div><strong>{item.name}</strong><span>Quantity: {item.quantity}</span></div>
            <strong>{money(order.currency,item.subtotal)}</strong>
          </div>
        ))}
        {order.items.length>100 && <p>Showing 100 items only.</p>}
        <div className="order-summary-total"><span>Total</span><strong>{money(order.currency,order.total)}</strong></div>
      </section>
      <div className="order-main">
        <section className="order-status-card purchase-tracking" aria-labelledby="order-tracking-heading">
          <h2 id="order-tracking-heading">Order tracking</h2>
          <ol className="order-timeline purchase-timeline">
            <li className="order-step complete"><div className="order-step-marker" aria-hidden="true">1</div><div><p className="order-step-label">Order</p><strong>Received</strong></div></li>
            <li className={"order-step "+view.payment.tone}><div className="order-step-marker" aria-hidden="true">2</div><div><p className="order-step-label">Payment</p><strong>{view.payment.label}</strong></div></li>
            <li className={"order-step "+view.delivery.tone}><div className="order-step-marker" aria-hidden="true">3</div><div><p className="order-step-label">Delivery</p><strong>{view.delivery.label}</strong></div></li>
          </ol>
        </section>
        {view.canPay ? (
          <section className="order-payment-card" aria-labelledby="order-payment-heading">
            <div><h2 id="order-payment-heading">{view.notice.title}</h2><p>{view.notice.detail}</p></div>
            <PayButton orderId={order.id}/>
          </section>
        ) : (
          <section className={"order-message "+(view.notice.tone==="review"?"error":"")} aria-label="Payment and delivery guidance">
            <h2>{view.notice.title}</h2><p>{view.notice.detail}</p>
          </section>
        )}
        <section className="order-status-card purchase-records" aria-labelledby="order-records-heading">
          <h2 id="order-records-heading">Transaction records</h2>
          {order.transactions.length===0 ? <p>No transaction records yet.</p> : (
            <ul className="lifecycle-list">{order.transactions.slice(0,50).map(t => (
              <li key={t.id}><div><strong>{t.type} · {t.status}</strong><time dateTime={t.created_at}>{new Date(t.created_at).toISOString().slice(0,10)} UTC</time></div><div className="customer-transaction-amount"><span>Recorded amount</span><strong>{money(t.currency,t.amount)}</strong></div></li>
            ))}</ul>
          )}
          {order.transactions.length>50 && <p>Showing the latest 50 records only.</p>}
          <p className="lifecycle-note">Recorded transactions are not proof of bank settlement or a completed refund.</p>
        </section>
        <Link className="order-secondary-action" href="/">Browse marketplace</Link>
      </div>
    </div>
  </StorefrontLayout>;
}
