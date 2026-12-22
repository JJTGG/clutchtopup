import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments/providers";
import { requireMonnifyConfig } from "@/lib/payments/providers/monnify";
import { isPaymentId, PAYMENT_REVIEW_MESSAGE } from "@/lib/payments/contract";
import { executePaymentClaim } from "@/lib/payments/initialize-contract";
import type { PaymentInitialization } from "@/lib/payments/types";

export async function initializePayment(orderId: string): Promise<PaymentInitialization> {
  if (process.env.CTU_PAYMENT_INITIALIZATION_ENABLED !== "true") {
    throw new Error("Payment checkout is not enabled.");
  }
  if (!isPaymentId(orderId)) throw new Error("Invalid payment request.");

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.is_anonymous || !user.email || !user.email_confirmed_at) {
    throw new Error("Sign in with a verified email to pay.");
  }

  // Validate local configuration before consuming the durable claim.
  const environment = requireMonnifyConfig();
  if (environment !== "sandbox") throw new Error("Payment checkout is not enabled.");
  const provider = getPaymentProvider("monnify");
  const admin = createAdminClient();

  return executePaymentClaim(orderId, user.email, environment, {
    async claim() {
      const {data, error} = await admin.rpc("claim_payment_v1", {p_order_id: orderId, p_user_id: user.id});
      if (error || !Array.isArray(data) || data.length !== 1) {
        throw new Error(error?.code === "CT011" ? "Order is not available for payment." : PAYMENT_REVIEW_MESSAGE);
      }
      return data[0];
    },
    initialize: request => provider.initialize(request),
    async finalize(paymentId, merchantReference, providerReference, url) {
      const {data, error} = await admin.rpc("finalize_payment_v1", {
        p_payment_id: paymentId, p_merchant_reference: merchantReference,
        p_provider_reference: providerReference, p_checkout_url: url,
      });
      if (error || !Array.isArray(data) || data.length !== 1) throw new Error(PAYMENT_REVIEW_MESSAGE);
      return data[0];
    },
  });
}
