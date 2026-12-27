import Link from "next/link";
import { categories } from "@/lib/catalog/categories";
import type { MarketplaceCategory } from "@/lib/catalog/categories";

function CategoryCard({ category }: { category: MarketplaceCategory }) {
  if (category.state === "browse") {
    return (
      <li className="category-card category-card-browse">
        <div>
          <h3>{category.name}</h3>
          <p>{category.description}</p>
        </div>
        <Link className="category-action" href={category.href}>
          Browse games <span aria-hidden="true">→</span>
        </Link>
      </li>
    );
  }

  return (
    <li className="category-card category-card-unavailable">
      <div>
        <h3>{category.name}</h3>
        <p>{category.description}</p>
      </div>
      <span className="category-status">Not available</span>
    </li>
  );
}

export function CategoryDirectory() {
  return (
    <section className="market-section" id="services" aria-labelledby="services-heading">
      <div className="section-heading">
        <div>
          <h2 id="services-heading">Explore services</h2>
          <p className="section-description">
            Browse the gaming catalogue. Other categories are not yet available to order.
          </p>
        </div>
      </div>
      <ul className="category-grid">
        {categories.map((category) => (
          <CategoryCard key={category.id} category={category} />
        ))}
      </ul>
    </section>
  );
}
