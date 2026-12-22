export const PAYMENT_REVIEW_MESSAGE =
  "Payment needs verification. Please do not start another payment for this order.";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type MonnifyEnvironment = "sandbox" | "live";

export function parsePaymentOrder(form: FormData): string {
  const values = form.getAll("orderId");
  if (values.length !== 1 || typeof values[0] !== "string" ||
      values[0].length !== 36 || !uuid.test(values[0])) {
    throw new Error("Invalid payment request.");
  }
  return values[0];
}

export function monnifyEnvironment(base: string): MonnifyEnvironment {
  if (base === "https://sandbox.monnify.com") return "sandbox";
  if (base === "https://api.monnify.com") return "live";
  throw new Error("Payment provider configuration is invalid.");
}

/** Only convert at the provider boundary; reject any decimal cent loss. */
export function providerAmount(amount: string): number {
  if (typeof amount !== "string" || !/^(0|[1-9][0-9]{0,11})\.[0-9]{2}$/.test(amount) ||
      amount.trim() !== amount) throw new Error(PAYMENT_REVIEW_MESSAGE);
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0 || value.toFixed(2) !== amount) {
    throw new Error(PAYMENT_REVIEW_MESSAGE);
  }
  return value;
}

export function checkoutUrl(value: unknown, reference: unknown, environment: MonnifyEnvironment): string {
  if (typeof value !== "string" || value.length > 2048 ||
      typeof reference !== "string" || reference.length < 1 || reference.length > 256 ||
      !/^[A-Za-z0-9_|-]+$/.test(reference) || reference.trim() !== reference ||
      value.trim() !== value || /[\s\\]/.test(value)) {
    throw new Error(PAYMENT_REVIEW_MESSAGE);
  }
  const expectedHost = environment === "sandbox" ? "sandbox.sdk.monnify.com" : "sdk.monnify.com";
  const prefix = "https://" + expectedHost + "/checkout/";
  if (value !== prefix + reference && value !== prefix + reference.replaceAll("|", "%7C")) {
    throw new Error(PAYMENT_REVIEW_MESSAGE);
  }
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== expectedHost || url.port ||
      url.username || url.password || url.search || url.hash) throw new Error(PAYMENT_REVIEW_MESSAGE);
  return value;
}

export function isPaymentId(value: unknown): value is string {
  return typeof value === "string" && value.length === 36 && uuid.test(value);
}

export function validateMonnifyInitialization(response: unknown, merchantReference: string, environment: MonnifyEnvironment) {
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    throw new Error(PAYMENT_REVIEW_MESSAGE);
  }
  const row = response as Record<string, unknown>;
  if (row.paymentReference !== merchantReference ||
      typeof row.transactionReference !== "string") throw new Error(PAYMENT_REVIEW_MESSAGE);
  return {
    providerReference: row.transactionReference,
    checkoutUrl: checkoutUrl(row.checkoutUrl, row.transactionReference, environment),
    status: "pending" as const,
  };
}
