import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentVerification, PaymentWebhook } from "./types.ts";

const ref = /^[A-Za-z0-9_|-]+$/;
const merchant = /^[A-Za-z0-9_.|-]+$/;
function bounded(value: unknown, pattern: RegExp, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max &&
    value.trim() === value && pattern.test(value);
}
export function validReferences(transaction: unknown, payment: unknown) {
  return bounded(transaction, ref, 256) && bounded(payment, merchant, 128);
}
export function parseCollectionWebhook(raw: Uint8Array, signature: string | null, secret: string): PaymentWebhook | null {
  if (!secret || !signature || !/^[a-fA-F0-9]{128}$/.test(signature) || signature.length !== 128 ||
      raw.byteLength === 0 || raw.byteLength > 65536) throw new Error("Invalid webhook.");
  const expected = createHmac("sha512", secret).update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature,"hex"))) throw new Error("Invalid webhook.");
  const payload: unknown = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid webhook.");
  const row = payload as Record<string, unknown>;
  if (typeof row.eventType !== "string") throw new Error("Invalid webhook.");
  if (row.eventType !== "SUCCESSFUL_TRANSACTION" && row.eventType !== "REJECTED_PAYMENT") return null;
  if (!row.eventData || typeof row.eventData !== "object" || Array.isArray(row.eventData)) throw new Error("Invalid webhook.");
  const event = row.eventData as Record<string,unknown>;
  if (!validReferences(event.transactionReference,event.paymentReference)) throw new Error("Invalid webhook.");
  return {providerReference:event.transactionReference as string,merchantReference:event.paymentReference as string,
    digest:createHash("sha256").update(raw).digest("hex")};
}

// Node 24 JSON.parse source context prevents rounding a provider's decimal
// token before validation. Missing source context is fail-closed.
export function parseProviderJson(raw: string): unknown {
  return JSON.parse(raw, (key, value, context?: {source?: string}) => {
    if (key === "amountPaid" && typeof value === "number") {
      if (!context?.source) throw new Error("Missing exact amount.");
      return context.source;
    }
    return value;
  });
}
export function exactAmount(value: unknown): string {
  if (typeof value !== "string" || value.trim() !== value ||
      !/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,2})?$/.test(value)) throw new Error("Invalid verified amount.");
  const [whole,fraction=""] = value.split(".");
  return whole+"."+fraction.padEnd(2,"0");
}
export function parseVerification(value: unknown): PaymentVerification {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid verification response.");
  const row=value as Record<string,unknown>;
  if (!validReferences(row.transactionReference,row.paymentReference) ||
      !bounded(row.paymentStatus,/^[A-Z_]{1,40}$/,40) ||
      !bounded(row.currencyCode,/^[A-Z]{3,10}$/,10)) throw new Error("Invalid verification response.");
  return {providerReference:row.transactionReference as string,merchantReference:row.paymentReference as string,
    providerStatus:row.paymentStatus,amount:exactAmount(row.amountPaid),currency:row.currencyCode};
}

type Event = PaymentWebhook & {source:"webhook"|"reconciliation"};
type Dependencies = {
  enqueue(event: Event): Promise<{event_id:string,event_state:string}>;
  verify(reference:string): Promise<PaymentVerification>;
  reconcile(eventId:string,verification:PaymentVerification): Promise<{event_state:string,reason:string}>;
};
export async function processPaymentVerification(event: Event,deps:Dependencies): Promise<"pending"|"confirmed"|"review"> {
  const stored=await deps.enqueue(event);
  if (stored.event_state==="confirmed"||stored.event_state==="review") return stored.event_state;
  if (stored.event_state!=="pending"||!stored.event_id) throw new Error("Invalid inbox result.");
  const observation=await deps.verify(event.providerReference);
  // The database records identity mismatches as review rather than discarding
  // funds evidence. Only its result controls financial state.
  const result=await deps.reconcile(stored.event_id,observation);
  if (result.event_state!=="pending"&&result.event_state!=="confirmed"&&result.event_state!=="review") throw new Error("Invalid reconciliation result.");
  return result.event_state;
}
