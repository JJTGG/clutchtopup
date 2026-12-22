import { parseCollectionWebhook, parseProviderJson, parseVerification } from "../verification-contract.ts";
import { validateMonnifyInitialization, monnifyEnvironment, providerAmount } from "../contract.ts";

import type { PaymentProvider } from "../provider.ts";
import type {
  PaymentInitialization,
  PaymentRequest,
  PaymentVerification,
  PaymentWebhook,
} from "../types.ts";

export type MonnifyConfig = {
  baseUrl: string;
  apiKey?: string;
  secretKey?: string;
  contractCode?: string;
  appUrl?: string;
};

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

// The dependency-injected transport is also used by the isolated sandbox probe.
export function createMonnifyTransport(config: MonnifyConfig, requestFetch: typeof fetch = fetch) {
  const { baseUrl: BASE_URL, apiKey: API_KEY, secretKey: SECRET_KEY,
    contractCode: CONTRACT_CODE, appUrl: APP_URL } = config;
  function requireMonnifyConfig() {
    const environment = monnifyEnvironment(BASE_URL);
    if (!API_KEY || !SECRET_KEY || !CONTRACT_CODE ||
        [API_KEY, SECRET_KEY, CONTRACT_CODE].some(value => /[\s\x00-\x1f\x7f]/.test(value))) {
      throw new Error("Monnify is not configured.");
    }

    if (!APP_URL) {
      throw new Error("APP_URL is not configured.");
    }
    const url = new URL(APP_URL);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
        (APP_URL !== url.origin && APP_URL !== url.origin+"/") ||
        (url.protocol !== "https:" && !(environment === "sandbox" &&
          url.protocol === "http:" && ["localhost","127.0.0.1"].includes(url.hostname)))) {
      throw new Error("APP_URL is invalid.");
    }
    return environment;
  }

  async function getAccessToken() {
    if (requireMonnifyConfig() !== "sandbox") throw new Error("Live authentication is disabled.");

    const credentials = Buffer.from(
      `${API_KEY}:${SECRET_KEY}`,
    ).toString("base64");

    const response = await requestFetch(
      `${BASE_URL}/api/v1/auth/login`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/json",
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

    const response = await requestFetch(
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

  const monnifyProvider: PaymentProvider = {
    name: "monnify",

    async initialize(
      request: PaymentRequest,
    ): Promise<PaymentInitialization> {
      if (!request.customerEmail || request.currency !== "NGN" ||
          typeof request.merchantReference !== "string" || request.merchantReference.length !== 40 ||
          !/^CTP-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(request.merchantReference) ||
          typeof request.orderNumber !== "string" || request.orderNumber.length !== 15 ||
          !/^CT-[A-F0-9]{12}$/.test(request.orderNumber)) {
        throw new Error(
          "Invalid Monnify initialization request.",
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
                `${new URL(APP_URL!).origin}/orders/${request.orderNumber}`,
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
      if (typeof providerReference !== "string" || providerReference.trim() !== providerReference || !/^[A-Za-z0-9_|-]{1,256}$/.test(providerReference))
        throw new Error("Invalid verification reference.");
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
  return {
    provider: monnifyProvider,
    requireConfig: requireMonnifyConfig,
    async authenticate(): Promise<void> { await getAccessToken(); },
    async verifyByMerchant(merchantReference: string): Promise<PaymentVerification> {
      if (typeof merchantReference !== "string" || merchantReference.length !== 40 || !/^CTP-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(merchantReference))
        throw new Error("Invalid merchant reference.");
      if (requireMonnifyConfig() !== "sandbox") throw new Error("Live verification is disabled.");
      const transaction = await monnifyFetch<unknown>(
        `/api/v2/merchant/transactions/query?paymentReference=${encodeURIComponent(merchantReference)}`,
        {method:"GET"}, true,
      );
      return parseVerification(transaction);
    },
  };
}
