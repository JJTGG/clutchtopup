import Link from "next/link";
import { StorefrontIcon } from "./StorefrontIcon";
import { SectionHeading } from "./SectionHeading";
import { categories } from "@/lib/catalog/categories";
import type { MarketplaceCategory } from "@/lib/catalog/categories";

function CategoryCard({ category }: { category: MarketplaceCategory }) {
  if (category.state === "browse") {
    return (
      <li className="category-card category-card-browse">
        <span className="category-icon"><StorefrontIcon name="gaming" /></span>
        <div>
          <h3>{category.name}</h3>
          <p>{category.description}</p>
        </div>
        <Link className="category-action" href={category.href}>
          Browse games <StorefrontIcon name="arrow" />
        </Link>
      </li>
    );
  }

  return (
    <li className="category-card category-card-unavailable">
      <span className="category-icon"><StorefrontIcon name={category.id === "airtime" || category.id === "data" || category.id === "gift-cards" || category.id === "utilities" || category.id === "connectivity" || category.id === "mobility" ? category.id : "marketplace"} /></span>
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
      <SectionHeading id="services-heading" title="Explore services"
        description="Browse the gaming catalogue. Other categories are not yet available to order." />
      <ul className="category-grid">
        {categories.map((category) => (
          <CategoryCard key={category.id} category={category} />
        ))}
      </ul>
    </section>
  );
}
