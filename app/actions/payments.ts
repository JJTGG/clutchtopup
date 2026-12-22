"use server";
import { redirect } from "next/navigation";
import { initializePayment } from "@/lib/payments/initialize";
import { parsePaymentOrder, PAYMENT_REVIEW_MESSAGE } from "@/lib/payments/contract";

export type InitializePaymentState = { error?: string } | null;

export async function startPayment(
  _previousState: InitializePaymentState,
  formData: FormData,
): Promise<InitializePaymentState> {
  let payment;
  try {
    payment = await initializePayment(parsePaymentOrder(formData));
  } catch (error) {
    const messages = [
      "Invalid payment request.", "Payment checkout is not enabled.",
      "Sign in with a verified email to pay.", "Order is not available for payment.",
      PAYMENT_REVIEW_MESSAGE,
    ];
    return {error: error instanceof Error && messages.includes(error.message)
      ? error.message : "Unable to start payment."};
  }
  redirect(payment.checkoutUrl);
}
