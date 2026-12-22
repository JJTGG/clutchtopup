"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { createOrder } from "@/lib/orders/create";
import { parseOrderForm } from "@/lib/orders/input";

export type SubmitOrderState = {
  error?: string;
} | null;

export async function submitOrder(
  _previousState: SubmitOrderState,
  formData: FormData,
): Promise<SubmitOrderState> {
  let input;
  try {
    input = parseOrderForm(formData);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Invalid checkout form." };
  }

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const { error } =
      await supabase.auth.signInAnonymously();

    if (error) {
      return {
        error:
          "Unable to start checkout. Please try again.",
      };
    }
  }

  let result;
  try {
    result = await createOrder(input);
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Unable to create order.",
    };
  }

  redirect(`/orders/${result.orderNumber}`);
}