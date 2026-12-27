import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import Link from "next/link";
import { CatalogueSearch } from "@/components/storefront/CatalogueSearch";
import { CatalogueState } from "@/components/storefront/CatalogueState";
import { SectionHeading } from "@/components/storefront/SectionHeading";
import { ProductCard } from "@/components/storefront/ProductCard";
import { filterCatalogue, parseSearchQuery } from "@/lib/catalog/discovery";
import { notFound } from "next/navigation";
import { getGameBySlug } from "@/lib/catalog/queries";

export default async function GamePage({
  params, searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { slug } = await params;
  const game = await getGameBySlug(slug);

  if (!game) {
    notFound();
  }

  const products = game.products.filter(
    (product) => product.fulfillment_config !== null,
  );

  const query = parseSearchQuery((await searchParams).q);
  const matches = filterCatalogue(products, query);

  return (
    <StorefrontLayout>
        <Link href="/games" className="back-link">
          ← Games
        </Link>

        <section
          className="game-hero"
          style={
            game.image_url
              ? {
                  backgroundImage: `linear-gradient(
                    90deg,
                    rgba(8, 9, 11, 0.96) 0%,
                    rgba(8, 9, 11, 0.76) 45%,
                    rgba(8, 9, 11, 0.22) 100%
                  ), url("${game.image_url}")`,
                }
              : undefined
          }
        >
          <div>
            <p className="eyebrow">GAME</p>
            <h1>{game.name}</h1>

            {game.description && (
              <p className="lead">{game.description}</p>
            )}
          </div>
        </section>

        <section className="storefront-section" aria-labelledby="topups-heading">
          <SectionHeading id="topups-heading" title="Select your top-up." />
          <CatalogueSearch action={`/games/${encodeURIComponent(game.slug)}`} scope="top-ups" query={query} />
          {query.state === "invalid" ? (
            <CatalogueState message="Search could not be completed. Edit your search above." />
          ) : products.length === 0 ? (
            <CatalogueState message="No top-ups are currently available for this game." />
          ) : matches.length === 0 ? (
            <CatalogueState message="No top-ups match your search." />
          ) : (
            <>
              <p className="catalogue-result-count">{matches.length} {matches.length === 1 ? "top-up" : "top-ups"} found</p>
              <div className="product-grid">
                {matches.map(product => (
                  <ProductCard key={product.id} id={product.id} name={product.name}
                    description={product.description} currency={product.currency} price={product.price} />
                ))}
              </div>
            </>
          )}
        </section>

    </StorefrontLayout>
  );
}
