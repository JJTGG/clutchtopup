import "server-only";

// The old retry-on-missing-reference path could duplicate supplier charges.
// No live adapter is approved for the V1 dispatch contract.
export async function submitFulfillment(_orderId: string, _providerName: string): Promise<never> {
  throw new Error("Supplier submission is disabled pending V1 release gates.");
}
