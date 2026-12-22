import { createClient } from "@/lib/supabase/server";
import { validateOrderInput } from "@/lib/orders/input";
import type { CreateOrderInput, CreateOrderResult } from "@/lib/orders/types";

export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  validateOrderInput(input);
  const supabase = await createClient();

  // The versioned RPC is authoritative for validation, price, availability,
  // ownership and replay. Missing migration => fail closed, never use legacy RPC.
  const { data, error } = await supabase.rpc("create_order_v1", {
    p_product_id: input.productId,
    p_quantity: input.quantity,
    p_fulfillment_data: input.fulfillmentData,
    p_idempotency_key: input.idempotencyKey,
  });

  if (error || !Array.isArray(data) || data.length !== 1) {
    const publicErrors: Record<string, string> = {
      CT001: "Invalid checkout information.",
      CT002: "Product fulfillment is currently unavailable.",
      CT003: "This checkout was already used for different details. Start a new checkout.",
      CT004: "Authentication required.",
    };
    throw new Error(error && Object.hasOwn(publicErrors, error.code)
      ? publicErrors[error.code]
      : "Unable to create order. Please try again.");
  }

  const row = data[0];
  if (!row || typeof row !== "object" || typeof row.order_id !== "string" || typeof row.order_number !== "string" ||
      row.order_number.length !== 15 || !/^CT-[A-F0-9]{12}$/.test(row.order_number) ||
      !["pending", "paid", "processing", "completed", "cancelled", "failed"].includes(row.order_status) ||
      typeof row.total !== "string" || !/^[0-9]+\.[0-9]{2}$/.test(row.total) ||
      typeof row.currency !== "string") {
    throw new Error("Unable to create order. Please try again.");
  }
  return {
    orderId: row.order_id,
    orderNumber: row.order_number,
    status: row.order_status,
    total: row.total,
    currency: row.currency,
  };
}
