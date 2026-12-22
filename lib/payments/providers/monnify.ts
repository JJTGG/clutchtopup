import "server-only";

import { parseCollectionWebhook, parseProviderJson, parseVerification } from "@/lib/payments/verification-contract";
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
    result?.requestSuccessful !== true ||
    typeof result.responseBody?.accessToken !== "string" || !result.responseBody.accessToken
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
  preserveAmount = false,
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

  const result = (preserveAmount ? parseProviderJson(await response.text()) : await response.json()) as MonnifyResponse<T>;

  if (
    !response.ok ||
    result?.requestSuccessful !== true
  ) {
    throw new Error(
      "Monnify request failed.",
    );
  }

  return result.responseBody as T;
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

  async verify(providerReference: string): Promise<PaymentVerification> {
    if (requireMonnifyConfig() !== "sandbox") throw new Error("Live verification is disabled.");
    const transaction = await monnifyFetch<unknown>(
      `/api/v2/merchant/transactions/query?transactionReference=${encodeURIComponent(providerReference)}`,
      {method:"GET"}, true,
    );
    return parseVerification(transaction);
  },

  parseWebhook(rawBody: Uint8Array, signature: string | null): PaymentWebhook | null {
    return parseCollectionWebhook(rawBody,signature,SECRET_KEY ?? "");
  },
};
