// Presentation only. The durable order projection, payment action and RPCs
// remain authoritative; this helper never grants payment eligibility.
import { deliveryLabels, paymentLabels, statusLabel, type OrderDetail } from "./lifecycle-contract.ts";

type Tone = "complete" | "active" | "waiting" | "failed";
type Notice = { title: string; detail: string; tone: "normal" | "review" };
export function purchaseView(order: OrderDetail, checkoutEnabled: boolean) {
  const attention = statusLabel(order)==="Needs attention" ||
    (order.payment_state==="confirmed" ? order.delivery_state==="waiting" : order.delivery_state!=="waiting");
  const paymentComplete = !attention && order.payment_state==="confirmed";
  const delivered = paymentComplete && order.delivery_state==="delivered";
  const canPay = !attention && checkoutEnabled && order.can_pay &&
    ["unstarted","checkout_ready"].includes(order.payment_state) && order.delivery_state==="waiting";
  let notice: Notice;
  if (attention) notice={title:"Order needs review",detail:"Do not make another payment. Keep this order number and check your order status before taking further action.",tone:"review"};
  else if (order.payment_state==="verification_pending") notice={title:"Payment verification pending",detail:"Do not pay again while this order is being verified. Refresh the status to check for updates.",tone:"normal"};
  else if (delivered) notice={title:"Delivery verified",detail:"Payment and delivery have been independently verified in the order record.",tone:"normal"};
  else if (paymentComplete) notice={title:"Payment verified",detail:"Your payment is confirmed. Delivery has not yet been verified; do not start another payment.",tone:"normal"};
  else if (canPay) notice={title:order.payment_state==="checkout_ready"?"Continue checkout":"Complete payment",detail:"Review the stored order total before continuing to the configured payment checkout. If you already paid, check the status instead of paying again.",tone:"normal"};
  else notice={title:"Checkout unavailable",detail:"Payment is not currently available for this order. Refresh the status later; do not create another order just to retry payment.",tone:"normal"};
  const paymentTone: Tone = attention?"failed":paymentComplete?"complete":"active";
  const deliveryTone: Tone = attention?"failed":delivered?"complete":order.delivery_state==="processing"?"active":"waiting";
  return {
    heading:attention?"Needs attention":statusLabel(order),
    payment:{label:attention&&order.payment_state==="confirmed"?"Recorded as confirmed — review required":paymentLabels[order.payment_state],tone:paymentTone},
    delivery:{label:attention&&order.delivery_state==="delivered"?"Recorded as delivered — review required":deliveryLabels[order.delivery_state],tone:deliveryTone},
    canPay,notice,
  };
}
