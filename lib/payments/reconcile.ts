import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments/providers";
import { requireMonnifyConfig } from "@/lib/payments/providers/monnify";
import { processPaymentVerification, validReferences } from "@/lib/payments/verification-contract";
import type { PaymentWebhook } from "@/lib/payments/types";

export function confirmationEnabled(): boolean {
  return process.env.CTU_PAYMENT_CONFIRMATION_ENABLED === "true" &&
    (process.env.MONNIFY_BASE_URL ?? "https://sandbox.monnify.com") === "https://sandbox.monnify.com";
}

export async function reconcilePayment(event: PaymentWebhook, source: "webhook"|"reconciliation") {
  if (!confirmationEnabled() || requireMonnifyConfig() !== "sandbox") throw new Error("Verification disabled.");
  const admin=createAdminClient();
  const provider=getPaymentProvider("monnify");
  return processPaymentVerification({...event,source},{
    async enqueue(input) {
      const {data,error}=await admin.rpc("enqueue_payment_verification_v1",{
        p_source:input.source,p_digest:input.digest,p_transaction_reference:input.providerReference,
        p_merchant_reference:input.merchantReference,
      });
      if (error||!Array.isArray(data)||data.length!==1) throw new Error("Unable to persist verification event.");
      return data[0];
    },
    verify:reference=>provider.verify(reference),
    async reconcile(eventId,v) {
      const {data,error}=await admin.rpc("reconcile_payment_v1",{
        p_event_id:eventId,p_transaction_reference:v.providerReference,p_merchant_reference:v.merchantReference,
        p_status:v.providerStatus,p_amount:v.amount,p_currency:v.currency,
      });
      if (error||!Array.isArray(data)||data.length!==1) throw new Error("Unable to persist verification observation.");
      return data[0];
    },
  });
}

// Trusted server entry point for a future worker/operator. No public route,
// no scheduled work, no caller-supplied financial data, no supplier action.
export async function reconcileMonnifyReference(providerReference:string,merchantReference:string) {
  if (!validReferences(providerReference,merchantReference)) throw new Error("Invalid reconciliation reference.");
  const digest=createHash("sha256").update("reconciliation:"+randomUUID()).digest("hex");
  return reconcilePayment({providerReference,merchantReference,digest},"reconciliation");
}
