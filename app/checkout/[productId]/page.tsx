import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import {createClient} from "@/lib/supabase/server";
import {checkoutPrice} from "@/lib/orders/checkout-contract";
import {money} from "@/lib/orders/lifecycle-contract";
import { notFound } from "next/navigation";

import { getProductById } from "@/lib/catalog/queries";
import { parseFulfillmentConfig } from "@/lib/fulfillment/config";

import { CheckoutForm } from "./checkout-form";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;

  const product = await getProductById(productId);

  if (!product || !product.fulfillment_config) {
    notFound();
  }

  let config,price;
  try {config=parseFulfillmentConfig(product.fulfillment_config);price=checkoutPrice(product.price,product.currency);}
  catch {notFound();}
  const client=await createClient();
  const {data:{user},error}=await client.auth.getUser();
  const eligible=!error&&user&&!user.is_anonymous&&user.email&&user.email_confirmed_at;
  const next="/checkout/"+product.id;

  const game = Array.isArray(product.games)
    ? product.games[0]
    : product.games;

  return (
    <StorefrontLayout className="checkout-page">
        <div className="checkout-heading">
          <a href={`/games/${encodeURIComponent(game.slug)}`} className="back-link">
            ← Back to {game.name}
          </a>

          <p className="eyebrow">CHECKOUT</p>

          <h1>Prepare your top-up.</h1>

          <p className="lead">
            Enter and review the recipient details for this product. You will review the stored order total before making a separate payment.
          </p>
        </div>

        <div className="checkout-layout">
          <section className="checkout-main">
            <div className="checkout-section">
              <div className="checkout-section-heading">
                <div>
                  <p className="eyebrow">PRODUCT</p>
                  <h2>{product.name}</h2>
                </div>

                <span className="checkout-product-game">
                  {game.name}
                </span>
              </div>

              {product.description && (
                <p className="checkout-description">
                  {product.description}
                </p>
              )}
            </div>

            {eligible?<CheckoutForm key={product.id} productId={product.id} config={config} price={price}
              currency={product.currency} idempotencyKey={randomUUID()}/>:<section className="checkout-section">
              <h2>Sign in before creating an order</h2>
              <p>A permanent account with a verified email is required to track your order and pay securely.</p>
              <Link href={"/auth/login?"+new URLSearchParams({next})}>Log in or create an account</Link>
            </section>}
          </section>

          <aside className="checkout-summary">
            <h2>Product details</h2>

            <div className="checkout-summary-product">
              <span>{game.name}</span>
              <strong>{product.name}</strong>
            </div>

            <div className="checkout-summary-row">
              <span>Unit price</span>
              <strong>
                {money(product.currency,price)}
              </strong>
            </div>

            <p>The estimated total updates in the review section. The final amount is determined when the order is created.</p>

            <p className="checkout-summary-note">
              Your order will be created before payment. Payment
              instructions will appear on the order page.
            </p>
          </aside>
        </div>
    </StorefrontLayout>
  );
}
