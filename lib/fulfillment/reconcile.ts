import "server-only";

// Legacy reconciliation lacks the V1 binding and atomic verification contract.
export async function reconcileFulfillment(_requestId: string): Promise<never> {
  throw new Error("Legacy fulfillment reconciliation is disabled.");
}
