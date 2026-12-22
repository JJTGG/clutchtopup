import type { CreateOrderInput } from "./types";

export const MAX_ORDER_QUANTITY = 100;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requestKey = /^[A-Za-z0-9_-]{1,128}$/;
const fieldKey = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const reserved = new Set(["productId", "quantity", "idempotencyKey", "constructor", "prototype"]);

function boundedField(key: string, value: unknown): value is string {
  return key.trim() === key && fieldKey.test(key) && !reserved.has(key) &&
    typeof value === "string" && new TextEncoder().encode(value).length <= 1024 &&
    !/[\u0000-\u001f\u007f]/.test(value);
}

export function validateOrderInput(input: CreateOrderInput): void {
  if (typeof input.productId !== "string" || input.productId.trim() !== input.productId || !uuid.test(input.productId)) {
    throw new Error("Invalid product.");
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_ORDER_QUANTITY) {
    throw new Error("Invalid quantity.");
  }
  if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim() !== input.idempotencyKey || !requestKey.test(input.idempotencyKey)) {
    throw new Error("Invalid request key.");
  }
  if (!input.fulfillmentData || typeof input.fulfillmentData !== "object" || Array.isArray(input.fulfillmentData)) {
    throw new Error("Invalid recipient information.");
  }
  const fields = Object.entries(input.fulfillmentData);
  if (fields.length > 33 || fields.some(([key, value]) => !boundedField(key, value))) {
    throw new Error("Invalid recipient information.");
  }
}

export function parseOrderForm(formData: FormData): CreateOrderInput {
  const fields: Record<string, string> = Object.create(null);
  const controls: Record<string, string> = Object.create(null);
  for (const [key, value] of formData.entries()) {
    // React/Next may add action metadata; never persist it as recipient data.
    if (key.startsWith("$ACTION_")) continue;
    const target = ["productId", "quantity", "idempotencyKey"].includes(key) ? controls : fields;
    if (typeof value !== "string" || Object.hasOwn(target, key)) {
      throw new Error("Invalid checkout form.");
    }
    target[key] = value;
  }
  if (controls.quantity?.trim() !== controls.quantity || !/^[1-9][0-9]{0,2}$/.test(controls.quantity ?? "")) {
    throw new Error("Invalid quantity.");
  }
  const input = {
    productId: controls.productId,
    quantity: Number(controls.quantity),
    idempotencyKey: controls.idempotencyKey,
    fulfillmentData: fields,
  };
  validateOrderInput(input);
  return input;
}
