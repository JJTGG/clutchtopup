import { randomUUID } from "node:crypto";
import Link from "next/link";
import {createClient} from "@/lib/supabase/server";
import {checkoutPrice} from "@/lib/orders/checkout-contract";
import {money} from "@/lib/orders/lifecycle-contract";
import { notFound } from "next/navigation";

import { SiteFooter } from "@/components/storefront/SiteFooter";
import { SiteHeader } from "@/components/storefront/SiteHeader";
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
    <>
      <SiteHeader />

      <main className="storefront-shell checkout-page">
        <div className="checkout-heading">
          <a href={`/games/${game.slug}`} className="back-link">
            ← Back to {game.name}
          </a>

          <p className="eyebrow">CHECKOUT</p>

          <h1>Prepare your top-up.</h1>

          <p className="lead">
            Enter the player information required to deliver this
            purchase.
          </p>
        </div>

        <div className="checkout-layout">
          <section className="checkout-main">
            <div className="checkout-section">
              <div className="checkout-section-heading">
                <div>
                  <p className="eyebrow">01 / PRODUCT</p>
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

            {eligible?<CheckoutForm productId={product.id} config={config} price={price}
              currency={product.currency} idempotencyKey={randomUUID()}/>:<section className="checkout-section">
              <h2>Sign in before creating an order</h2>
              <p>A permanent account with a verified email is required to track your order and pay securely.</p>
              <Link href={"/auth/login?"+new URLSearchParams({next})}>Log in or create an account</Link>
            </section>}
          </section>

          <aside className="checkout-summary">
            <p className="eyebrow">ORDER SUMMARY</p>

            <div className="checkout-summary-product">
              <span>{game.name}</span>
              <strong>{product.name}</strong>
            </div>

            <div className="checkout-summary-row">
              <span>Price</span>
              <strong>
                {money(product.currency,price)}
              </strong>
            </div>

            <p>Final total is shown in the checkout form, subject to the current catalog price when the order is created.</p>

            <p className="checkout-summary-note">
              Your order will be created before payment. Payment
              instructions will appear on the order page.
            </p>
          </aside>
        </div>
      </main>

      <div className="storefront-shell">
        <SiteFooter />
      </div>
    </>
  );
}