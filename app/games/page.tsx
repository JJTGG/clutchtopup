import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import { GameCard } from "@/components/storefront/GameCard";
import { CatalogueSearch } from "@/components/storefront/CatalogueSearch";
import { CatalogueState } from "@/components/storefront/CatalogueState";
import { getActiveGames } from "@/lib/catalog/queries";
import { filterCatalogue, parseSearchQuery } from "@/lib/catalog/discovery";

export default async function GamesPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const query = parseSearchQuery((await searchParams).q);
  let games: Awaited<ReturnType<typeof getActiveGames>> | null = null;
  try {
    games = await getActiveGames();
  } catch {
    // A failed catalogue is distinct from an empty one.
  }
  const matches = games === null ? [] : filterCatalogue(games, query);

  return (
    <StorefrontLayout current="games">
      <section className="page-intro">
        <p className="eyebrow">MARKETPLACE / GAMING</p>
        <h1>Choose a game.</h1>
        <p className="lead">Select a game to check its listed top-ups.</p>
      </section>

      <CatalogueSearch action="/games" scope="games" query={query} />
      {games === null ? (
        <CatalogueState message="The gaming catalogue could not be loaded. Please try again later." action={{ href: "/games", label: "Reload catalogue" }} />
      ) : query.state === "invalid" ? (
        <CatalogueState message="Search could not be completed. Edit your search above." />
      ) : games.length === 0 ? (
        <CatalogueState message="No games are currently listed." />
      ) : matches.length === 0 ? (
        <CatalogueState message="No games match your search." />
      ) : (
        <>
          <p className="catalogue-result-count">{matches.length} {matches.length === 1 ? "game" : "games"} found</p>
          <section className="game-grid game-grid-large" aria-label="Matching games">
            {matches.map(game => (
              <GameCard key={game.id} name={game.name} slug={game.slug} description={game.description} imageUrl={game.image_url} />
            ))}
          </section>
        </>
      )}
    </StorefrontLayout>
  );
}
