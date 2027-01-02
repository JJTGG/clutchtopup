import Link from "next/link";
import { money, statusLabel, type OrderSummary } from "@/lib/orders/lifecycle-contract";

// All rows have passed the authenticated, owner-scoped RPC and parser.
// Never infer settlement, spending, or fulfillment from an order's total.
export function CustomerOrderList({ orders }: { orders: readonly OrderSummary[] }) {
  return (
    <ul className="customer-order-list" aria-label="Order records">
      {orders.map(order => {
        const status=statusLabel(order);
        const tone=status==="Needs attention"?"review":status==="Delivered"?"complete":"pending";
        return (
          <li key={order.id} className="customer-order-row">
            <div className="customer-order-identity">
              <Link href={"/orders/"+encodeURIComponent(order.order_number)}>{order.order_number}</Link>
              <time dateTime={order.created_at}>{new Date(order.created_at).toISOString().slice(0,10)} UTC</time>
            </div>
            <div className="customer-order-amount"><span>Order total</span><strong>{money(order.currency,order.total)}</strong></div>
            <div className="customer-order-progress"><span className="customer-order-meta">Order status</span><span className={"customer-order-status "+tone}>{status}</span></div>
          </li>
        );
      })}
    </ul>
  );
}
