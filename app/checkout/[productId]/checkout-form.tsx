"use client";

import { useEffect, useState } from "react";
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
  const [requestKey] = useState(idempotencyKey);
  const [previewReady,setPreviewReady] = useState(false);
  useEffect(()=>setPreviewReady(true),[]);
  // Keep entered values only in this mounted form. Never persist recipient
  // data in a URL, storage, analytics, or action metadata.
  const [recipient, setRecipient] = useState<Record<string,string>>(() =>
    Object.fromEntries(config.fields.map(field => [field.key,""])));
  const [region, setRegion] = useState("");
  function updateRecipient(key:string,value:string) {
    setRecipient(previous => ({...previous,[key]:value}));
  }
  let total:string|null=null;
  try {if(/^[1-9][0-9]{0,2}$/.test(quantity)) total=quoteTotal(price,Number(quantity));}catch{}

  return (
    <form action={formAction} className="checkout-form" aria-busy={pending}>
      <input
        type="hidden"
        name="productId"
        value={productId}
      />

      <input
        type="hidden"
        name="idempotencyKey"
        value={requestKey}
      />

      <div className="checkout-input-panel">
      <section className="checkout-section checkout-recipient" aria-labelledby="checkout-recipient-heading">
        <h2 id="checkout-recipient-heading">Recipient details</h2>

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
                  value={recipient[field.key]}
                  onChange={event=>updateRecipient(field.key,event.target.value)}
                  disabled={pending}
                  required={field.required}
                >
                  <option value="" disabled={field.required}>
                    {field.required ? field.placeholder ?? "Select an option" : "Not provided"}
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
                  value={recipient[field.key]}
                  onChange={event=>updateRecipient(field.key,event.target.value)}
                  readOnly={pending}
                  autoComplete="off"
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
                maxLength={1024}
                value={region}
                onChange={event=>setRegion(event.target.value)}
                readOnly={pending}
                autoComplete="off"
                required
              />
            </label>
          )}
        </div>

        <p className="checkout-helper">
          Enter only the details required by this product. Incorrect recipient information can prevent successful delivery.
        </p>
      </section>

      <section className="checkout-section checkout-quantity-section" aria-labelledby="checkout-quantity-heading">
        <h2 id="checkout-quantity-heading">Quantity</h2>

        <label className="checkout-field checkout-quantity">
          <span>Quantity</span>

          <input
            name="quantity"
            type="number"
            min="1"
            max={MAX_ORDER_QUANTITY}
            step="1"
            aria-describedby="checkout-quantity-help"
            aria-invalid={total === null || undefined}
            value={quantity}
            readOnly={pending}
            onChange={(event) => {
              setQuantity(event.target.value);
            }}
            required
          />
        </label>
        <p id="checkout-quantity-help" className="checkout-helper">Choose a whole number from 1 to {MAX_ORDER_QUANTITY}.</p>
      </section>
      </div>

      <section className="checkout-section checkout-review" aria-labelledby="checkout-review-heading">
        <h2 id="checkout-review-heading">Review your order</h2>
        <p className="checkout-helper">Check the recipient and quantity carefully before creating the order.</p>
        {previewReady?<><dl className="checkout-review-list" aria-label="Recipient details to review">
          {config.fields.map(field=>(
            <div key={field.key}><dt>{field.label}</dt><dd>{recipient[field.key]|| (field.required?"Not entered":"Not provided")}</dd></div>
          ))}
          {config.regionRequired&&<div><dt>Region</dt><dd>{region||"Not entered"}</dd></div>}
          {config.fields.length===0&&!config.regionRequired&&<div><dt>Recipient</dt><dd>No recipient details required</dd></div>}
        </dl>
        <dl className="checkout-review-list checkout-review-price" aria-label="Estimated order amount">
          <div><dt>Unit price</dt><dd>{money(currency,price)}</dd></div>
          <div><dt>Quantity</dt><dd>{total===null?"Invalid quantity or total":quantity}</dd></div>
          <div className="checkout-review-total"><dt>Estimated total</dt><dd aria-live="polite">{total===null?"Unavailable":money(currency,total)}</dd></div>
        </dl></>:<p className="checkout-helper">Live preview requires JavaScript. Review the entered fields above and the stored order amount before paying.</p>}
        <p className="checkout-helper">The estimate is not a charge. The server determines the final amount when creating the order; review the stored total before payment.</p>
        {state?.error && <div className="checkout-error" role="alert">
          <strong>{state.error}</strong>
          <p>If you are unsure whether an order was created, check your <a href="/orders">order history</a> before changing the details or starting another checkout.</p>
        </div>}
        <div className="checkout-submit">
          <p>Creating an order does not take payment.</p>
          <button type="submit" disabled={pending||total===null}>
            {pending?"Creating order...":"Create order"}
          </button>
        </div>
      </section>
    </form>
  );
}
