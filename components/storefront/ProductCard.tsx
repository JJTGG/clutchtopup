import Link from "next/link";

// Display the existing catalogue price without currency conversion or
// client-side arithmetic. Checkout independently revalidates eligibility.
export function ProductCard({ id, name, description, currency, price }: {
  id: string; name: string; description: string | null;
  currency: string; price: string | number;
}) {
  return (
    <article className="product-card">
      <div className="product-card-copy">
        <h3>{name}</h3>
        {description && <p>{description}</p>}
      </div>
      <div className="product-card-footer">
        <strong>{currency} {price}</strong>
        <Link href={`/checkout/${encodeURIComponent(id)}`} className="product-action" aria-label={`Select ${name}`}>
          Select <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}
