"use client";

import { useActionState } from "react";

import {
  startPayment,
  type InitializePaymentState,
} from "@/app/actions/payments";

export default function PayButton({
  orderId,
}: {
  orderId: string;
}) {
  const [state, formAction, pending] =
    useActionState(
      startPayment,
      null,
    );

  return (
    <form action={formAction} aria-busy={pending}>
      <input
        type="hidden"
        name="orderId"
        value={orderId}
      />

      <button
        type="submit"
        disabled={pending||Boolean(state?.error)}
      >
        {pending
          ? "Preparing payment..."
          : "Pay now"}
      </button>

      {state?.error && (
        <p role="alert">
          {state.error} Refresh the order status before attempting payment again.
        </p>
      )}
    </form>
  );
}