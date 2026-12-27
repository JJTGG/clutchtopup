import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import { GameCard } from "@/components/storefront/GameCard";
import { getActiveGames } from "@/lib/catalog/queries";

export default async function GamesPage() {
  let games: Awaited<ReturnType<typeof getActiveGames>> | null = null;
  try {
    games = await getActiveGames();
  } catch {
    // Treat failed catalogue loading differently from an empty catalogue.
  }

  return (
    <StorefrontLayout current="games">
        <section className="page-intro">
          <p className="eyebrow">MARKETPLACE / GAMING</p>
          <h1>Choose a game.</h1>
          <p className="lead">
            Select a game to check its listed top-ups.
          </p>
        </section>

        {games === null ? (
          <div className="empty-state">
            <p>The gaming catalogue could not be loaded. Please try again later.</p>
          </div>
        ) : games.length === 0 ? (
          <div className="empty-state">
            <p>No games are currently listed.</p>
          </div>
        ) : (
          <section className="game-grid game-grid-large">
            {games.map((game) => (
              <GameCard
                key={game.id}
                name={game.name}
                slug={game.slug}
                description={game.description}
                imageUrl={game.image_url}
              />
            ))}
          </section>
        )}

    </StorefrontLayout>
  );
}
