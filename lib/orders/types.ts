export type CreateOrderInput = {
  productId: string;
  quantity: number;
  fulfillmentData: Record<string, unknown>;
  idempotencyKey: string;
};

export type OrderStatus = "pending" | "paid" | "processing" | "completed" | "cancelled" | "failed";

export type CreateOrderResult = {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  // PostgreSQL numeric stays decimal text; never round money through JS Number.
  total: string;
  currency: string;
};
