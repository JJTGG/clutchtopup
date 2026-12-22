import "server-only";

import crypto from "node:crypto";
import { validateMonnifyInitialization, monnifyEnvironment, providerAmount } from "@/lib/payments/contract";

import type { PaymentProvider } from "@/lib/payments/provider";
import type {
  PaymentInitialization,
  PaymentRequest,
  PaymentVerification,
  PaymentWebhook,
} from "@/lib/payments/types";

const BASE_URL =
  process.env.MONNIFY_BASE_URL ??
  "https://sandbox.monnify.com";

const API_KEY = process.env.MONNIFY_API_KEY;
const SECRET_KEY = process.env.MONNIFY_SECRET_KEY;
const CONTRACT_CODE = process.env.MONNIFY_CONTRACT_CODE;
const APP_URL = process.env.APP_URL;

type MonnifyResponse<T> = {
  requestSuccessful: boolean;
  responseMessage?: string;
  responseCode?: string;
  responseBody?: T;
};

type MonnifyTransaction = {
  transactionReference: string;
  paymentReference: string;
  checkoutUrl?: string;
  amount?: number;
  amountPaid?: number;
  totalPayable?: number;
  currencyCode?: string;
  paymentStatus?: string;
};

export function requireMonnifyConfig() {
  const environment = monnifyEnvironment(BASE_URL);
  if (!API_KEY || !SECRET_KEY || !CONTRACT_CODE) {
    throw new Error("Monnify is not configured.");
  }

  if (!APP_URL) {
    throw new Error("APP_URL is not configured.");
  }
  const url = new URL(APP_URL);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== "https:" && !(environment === "sandbox" &&
        url.protocol === "http:" && ["localhost","127.0.0.1"].includes(url.hostname)))) {
    throw new Error("APP_URL is invalid.");
  }
  return environment;
}

async function getAccessToken() {
  requireMonnifyConfig();

  const credentials = Buffer.from(
    `${API_KEY}:${SECRET_KEY}`,
  ).toString("base64");

  const response = await fetch(
    `${BASE_URL}/api/v1/auth/login`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );

  const result =
    (await response.json()) as MonnifyResponse<{
      accessToken?: string;
    }>;

  if (
    !response.ok ||
    !result.requestSuccessful ||
    !result.responseBody?.accessToken
  ) {
    throw new Error(
      "Unable to authenticate with Monnify.",
    );
  }

  return result.responseBody.accessToken;
}

async function monnifyFetch<T>(
  path: string,
  init: RequestInit,
) {
  const token = await getAccessToken();

  const response = await fetch(
    `${BASE_URL}${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );

  const result =
    (await response.json()) as MonnifyResponse<T>;

  if (
    !response.ok ||
    !result.requestSuccessful
  ) {
    throw new Error(
      result.responseMessage ??
        "Monnify request failed.",
    );
  }

  return result.responseBody as T;
}

function normalizeStatus(
  status: string | undefined,
): PaymentInitialization["status"] {
  switch (status) {
    case "PAID":
      return "confirmed";

    case "FAILED":
    case "REJECTED":
      return "failed";

    case "PENDING":
      return "pending";

    case "OVERPAID":
    case "PARTIALLY_PAID":
      return "pending";

    case "REVERSED":
      return "reversed";

    case "EXPIRED":
      return "abandoned";

    default:
      return "pending";
  }
}

function isSandbox() {
  return BASE_URL === "https://sandbox.monnify.com";
}

function verifyWebhookSignature(
  rawBody: string,
  signature: string,
): boolean {
  if (!SECRET_KEY) {
    return false;
  }

  const expected = crypto
    .createHmac("sha512", SECRET_KEY)
    .update(rawBody)
    .digest("hex");

  const receivedBuffer = Buffer.from(
    signature.trim(),
    "utf8",
  );

  const expectedBuffer = Buffer.from(
    expected,
    "utf8",
  );

  if (
    receivedBuffer.length !==
    expectedBuffer.length
  ) {
    return false;
  }

  return crypto.timingSafeEqual(
    receivedBuffer,
    expectedBuffer,
  );
}

export const monnifyProvider: PaymentProvider = {
  name: "monnify",

  async initialize(
    request: PaymentRequest,
  ): Promise<PaymentInitialization> {
    if (!request.customerEmail) {
      throw new Error(
        "A customer email is required for Monnify.",
      );
    }

    const environment = requireMonnifyConfig();
    if (environment !== "sandbox") throw new Error("Live initialization is disabled.");
    const paymentReference = request.merchantReference;

    const transaction =
      await monnifyFetch<MonnifyTransaction>(
        "/api/v1/merchant/transactions/init-transaction",
        {
          method: "POST",
          body: JSON.stringify({
            amount: providerAmount(request.amount),
            customerEmail:
              request.customerEmail,
            paymentReference,
            paymentDescription:
              `ClutchTopUp order ${request.orderNumber}`,
            currencyCode: request.currency,
            contractCode: CONTRACT_CODE,
            redirectUrl:
              `${APP_URL}/orders/${request.orderNumber}`,
            paymentMethods: [
              "CARD",
              "ACCOUNT_TRANSFER",
              "USSD",
              "PHONE_NUMBER",
            ],
            metadata: {
              orderId: request.orderId,
              orderNumber:
                request.orderNumber,
            },
          }),
        },
      );

    // Initialization is not evidence of payment. Accept only the exact
    // merchant reference and the provider's corresponding hosted checkout.
    return validateMonnifyInitialization(transaction, paymentReference, environment);
  },

  async verify(
    providerReference: string,
  ): Promise<PaymentVerification> {
    const transaction =
      await monnifyFetch<MonnifyTransaction>(
        `/api/v2/merchant/transactions/query?transactionReference=${encodeURIComponent(
          providerReference,
        )}`,
        {
          method: "GET",
        },
      );

    return {
      providerReference:
        transaction.transactionReference,
      status: normalizeStatus(
        transaction.paymentStatus,
      ),
      amount: Number(
        transaction.amountPaid ?? 0,
      ),
      currency:
        transaction.currencyCode ?? "NGN",
      rawResponse: transaction,
    };
  },

  async parseWebhook(
    payload: unknown,
    signature?: string,
    rawBody?: string,
  ): Promise<PaymentWebhook> {
    if (
      typeof rawBody !== "string"
    ) {
      throw new Error(
        "Raw webhook body is required.",
      );
    }

    /*
     * Monnify does not include the signature
     * on sandbox webhook notifications.
     *
     * Production must always provide and pass
     * HMAC-SHA512 verification.
     */
    if (!signature) {
      if (!isSandbox()) {
        throw new Error(
          "Invalid Monnify webhook signature.",
        );
      }
    } else if (
      !verifyWebhookSignature(
        rawBody,
        signature,
      )
    ) {
      throw new Error(
        "Invalid Monnify webhook signature.",
      );
    }

    if (
      !payload ||
      typeof payload !== "object"
    ) {
      throw new Error(
        "Invalid Monnify webhook payload.",
      );
    }

    const data =
      payload as Record<
        string,
        unknown
      >;

    if (
      data.eventType !==
      "SUCCESSFUL_TRANSACTION"
    ) {
      throw new Error(
        "Unsupported Monnify webhook event.",
      );
    }

    const event =
      data.eventData;

    if (
      !event ||
      typeof event !== "object"
    ) {
      throw new Error(
        "Invalid Monnify webhook payload.",
      );
    }

    const eventData =
      event as Record<
        string,
        unknown
      >;

    if (
      typeof eventData.transactionReference !==
      "string" ||
      eventData.transactionReference.length ===
        0
    ) {
      throw new Error(
        "Invalid Monnify transaction reference.",
      );
    }

    const status =
      normalizeStatus(
        typeof eventData.paymentStatus ===
          "string"
          ? eventData.paymentStatus
          : undefined,
      );

    const amountPaid =
      Number(
        eventData.amountPaid ??
          0,
      );

    if (
      !Number.isFinite(amountPaid) ||
      amountPaid <= 0
    ) {
      throw new Error(
        "Invalid Monnify payment amount.",
      );
    }

    return {
      providerReference:
        eventData.transactionReference,
      status,
      amount: amountPaid,
      currency:
        typeof eventData.currency ===
        "string"
          ? eventData.currency
          : undefined,
      rawPayload: payload,
    };
  },
};