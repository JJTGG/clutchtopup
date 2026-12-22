import "server-only";
import { createMonnifyTransport } from "./monnify-http.ts";

const transport = createMonnifyTransport({
  baseUrl: process.env.MONNIFY_BASE_URL ?? "https://sandbox.monnify.com",
  apiKey: process.env.MONNIFY_API_KEY,
  secretKey: process.env.MONNIFY_SECRET_KEY,
  contractCode: process.env.MONNIFY_CONTRACT_CODE,
  appUrl: process.env.APP_URL,
});

export const requireMonnifyConfig = transport.requireConfig;
export const monnifyProvider = transport.provider;
