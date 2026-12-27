import Link from "next/link";
import { CategoryDirectory } from "@/components/storefront/CategoryDirectory";
import { GameCard } from "@/components/storefront/GameCard";
import { StorefrontLayout } from "@/components/storefront/StorefrontLayout";
import { getActiveGames } from "@/lib/catalog/queries";

export default async function HomePage() {
  let games: Awaited<ReturnType<typeof getActiveGames>> | null = null;
  try {
    games = await getActiveGames();
  } catch {
    // The category directory remains navigable when the catalogue is unavailable.
    // Never substitute invented products or imply availability.
  }

  return (
    <StorefrontLayout current="marketplace" className="marketplace-page">
      <section className="market-hero" aria-labelledby="market-heading">
        <div className="market-hero-copy">
          <h1 id="market-heading">Your digital world,<br className="hero-break" /> topped up.</h1>
          <p>Explore digital services in one place, starting with game credits and top-ups.</p>
          <div className="market-actions">
            <a href="#services" className="primary-action">Explore services <span aria-hidden="true">↓</span></a>
            <Link href="/orders" className="secondary-action">Track orders</Link>
          </div>
        </div>
        <div className="market-hero-guide">
          <h2>How to order</h2>
          <ol>
            <li><strong>Choose a product</strong><span>Review the details and price.</span></li>
            <li><strong>Verify the recipient</strong><span>Sign in and enter the required information.</span></li>
            <li><strong>Follow your order</strong><span>Track payment and delivery separately.</span></li>
          </ol>
        </div>
      </section>

      <CategoryDirectory />

      <section className="market-section" aria-labelledby="games-heading">
        <div className="section-heading">
          <div>
            <h2 id="games-heading">Gaming catalogue</h2>
            <p className="section-description">Select a game to check its listed products.</p>
          </div>
          <Link href="/games" className="section-link">View all games <span aria-hidden="true">→</span></Link>
        </div>
        {games === null ? (
          <div className="empty-state"><p>The gaming catalogue could not be loaded. Please try again later.</p></div>
        ) : games.length === 0 ? (
          <div className="empty-state"><p>No games are currently listed.</p></div>
        ) : (
          <div className="game-grid market-game-grid">
            {games.slice(0, 4).map((game) => (
              <GameCard key={game.id} name={game.name} slug={game.slug} description={game.description} imageUrl={game.image_url} headingLevel={3} />
            ))}
          </div>
        )}
      </section>
    </StorefrontLayout>
  );
}
