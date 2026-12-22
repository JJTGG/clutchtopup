export type PaymentStatus =
  | "pending"
  | "confirmed"
  | "failed"
  | "abandoned"
  | "reversed"
  | "refunded";

export type PaymentRequest = {
  orderId: string;
  orderNumber: string;
  amount: string;
  currency: string;
  merchantReference: string;
  customerEmail?: string;
};

export type PaymentInitialization = {
  providerReference: string;
  checkoutUrl: string;
  status: PaymentStatus;
  rawResponse?: unknown;
};

export type PaymentVerification = {
  providerReference: string;
  merchantReference: string;
  providerStatus: string;
  amount: string;
  currency: string;
};

export type PaymentWebhook = {
  providerReference: string;
  merchantReference: string;
  digest: string;
};
