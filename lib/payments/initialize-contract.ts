import { checkoutUrl, isPaymentId, PAYMENT_REVIEW_MESSAGE, providerAmount } from "./contract.ts";
import type { MonnifyEnvironment } from "./contract.ts";
import type { PaymentInitialization, PaymentRequest } from "./types.ts";

type Claim = {
  payment_id: string;
  disposition: "initialize" | "ready";
  merchant_reference: string;
  amount: string;
  currency: string;
  order_number: string;
  provider_reference: string | null;
  checkout_url: string | null;
};

type Dependencies = {
  claim(): Promise<unknown>;
  initialize(request: PaymentRequest): Promise<PaymentInitialization>;
  finalize(paymentId: string, merchantReference: string, providerReference: string, url: string): Promise<unknown>;
};

export async function executePaymentClaim(
  orderId: string,
  customerEmail: string,
  environment: MonnifyEnvironment,
  deps: Dependencies,
): Promise<PaymentInitialization> {
  const raw = await deps.claim();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(PAYMENT_REVIEW_MESSAGE);
  const claim = raw as Claim;
  if (!isPaymentId(claim.payment_id) ||
      claim.merchant_reference !== "CTP-" + claim.payment_id ||
      claim.currency !== "NGN" || typeof claim.order_number !== "string" ||
      claim.order_number.length !== 15 || !/^CT-[A-F0-9]{12}$/.test(claim.order_number)) {
    throw new Error(PAYMENT_REVIEW_MESSAGE);
  }
  providerAmount(claim.amount);
  if (claim.disposition === "ready") {
    return {
      providerReference: claim.provider_reference!,
      checkoutUrl: checkoutUrl(claim.checkout_url, claim.provider_reference, environment),
      status: "pending",
    };
  }
  if (claim.disposition !== "initialize" || claim.provider_reference !== null || claim.checkout_url !== null) {
    throw new Error(PAYMENT_REVIEW_MESSAGE);
  }
  // No automatic retry, no compensating deletion. A lost response leaves the
  // durable claim unresolved until independently reconciled.
  try {
    const result = await deps.initialize({
      orderId, orderNumber: claim.order_number, amount: claim.amount,
      currency: claim.currency, merchantReference: claim.merchant_reference, customerEmail,
    });
    if (result.status !== "pending") throw new Error(PAYMENT_REVIEW_MESSAGE);
    const url = checkoutUrl(result.checkoutUrl, result.providerReference, environment);
    const finalized = await deps.finalize(claim.payment_id, claim.merchant_reference, result.providerReference, url);
    if (!finalized || typeof finalized !== "object" || Array.isArray(finalized)) throw new Error(PAYMENT_REVIEW_MESSAGE);
    const saved = finalized as Record<string, unknown>;
    if (saved.payment_id !== claim.payment_id || saved.provider_reference !== result.providerReference ||
        saved.checkout_url !== url) throw new Error(PAYMENT_REVIEW_MESSAGE);
    return {providerReference: result.providerReference, checkoutUrl: url, status: "pending"};
  } catch {
    throw new Error(PAYMENT_REVIEW_MESSAGE);
  }
}
