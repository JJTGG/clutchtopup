"use client";

import { useState } from "react";
import { useActionState } from "react";

import { submitOrder } from "@/app/actions/orders";
import {quoteTotal} from "@/lib/orders/checkout-contract";
import {money} from "@/lib/orders/lifecycle-contract";
import { MAX_ORDER_QUANTITY } from "@/lib/orders/input";
import type { FulfillmentConfig } from "@/lib/fulfillment/config";

export function CheckoutForm({
  productId,
  config,
  price,
  currency,
  idempotencyKey,
}: {
  productId: string;
  config: FulfillmentConfig;
  price: string;
  idempotencyKey: string;
  currency: string;
}) {
  const [state, formAction, pending] = useActionState(
    submitOrder,
    null,
  );

  const [quantity, setQuantity] = useState("1");
  let total:string|null=null;
  try {if(/^[1-9][0-9]{0,2}$/.test(quantity)) total=quoteTotal(price,Number(quantity));}catch{}

  return (
    <form action={formAction} className="checkout-form">
      <input
        type="hidden"
        name="productId"
        value={productId}
      />

      <input
        type="hidden"
        name="idempotencyKey"
        value={idempotencyKey}
      />

      <section className="checkout-section">
        <div className="checkout-section-heading">
          <div>
            <p className="eyebrow">02 / PLAYER INFORMATION</p>
            <h2>Where should we send it?</h2>
          </div>
        </div>

        <div className="checkout-fields">
          {config.fields.map((field) => (
            <label
              key={field.key}
              className="checkout-field"
            >
              <span>
                {field.label}
                {field.required && (
                  <span className="required-mark"> *</span>
                )}
              </span>

              {field.type === "select" ? (
                <select
                  name={field.key}
                  defaultValue=""
                  required={field.required}
                >
                  <option value="" disabled>
                    {field.placeholder ?? "Select an option"}
                  </option>

                  {(field.options ?? []).map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  name={field.key}
                  type="text"
                  placeholder={field.placeholder}
                  required={field.required}
                  maxLength={field.type==="number"?64:1024}
                  pattern={field.type==="number"?"[0-9]{1,64}":undefined}
                  inputMode={
                    field.type === "number"
                      ? "numeric"
                      : "text"
                  }
                />
              )}
            </label>
          ))}

          {config.regionRequired && (
            <label className="checkout-field">
              <span>
                Region
                <span className="required-mark"> *</span>
              </span>

              <input
                name="region"
                type="text"
                placeholder="Enter the required region"
                required
              />
            </label>
          )}
        </div>

        <p className="checkout-helper">
          Double-check your Player ID and other details before
          continuing. Incorrect player information can prevent
          successful delivery.
        </p>
      </section>

      <section className="checkout-section">
        <div className="checkout-section-heading">
          <div>
            <p className="eyebrow">03 / QUANTITY</p>
            <h2>How many?</h2>
          </div>
        </div>

        <label className="checkout-field checkout-quantity">
          <span>Quantity</span>

          <input
            name="quantity"
            type="number"
            min="1"
            max={MAX_ORDER_QUANTITY}
            step="1"
            value={quantity}
            onChange={(event) => {
              setQuantity(event.target.value);
            }}
            required
          />
        </label>
      </section>

      {state?.error && (
        <p className="checkout-error" role="alert">
          {state.error}
        </p>
      )}

      <div className="checkout-submit">
        <div>
          <span className="eyebrow">TOTAL</span>

          <strong>
            {total===null?"Unavailable":money(currency,total)}
          </strong>
        </div>

        <button type="submit" disabled={pending||total===null}>
          {pending
            ? "Creating order..."
            : "Create order"}
        </button>
      </div>
    </form>
  );
}