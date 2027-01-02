import Link from "next/link";
import { GameArtwork } from "./GameArtwork";
import { StorefrontIcon } from "./StorefrontIcon";

type GameCardProps = {
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  headingLevel?: 2 | 3;
};

export function GameCard({ name, slug, description, imageUrl, headingLevel = 2 }: GameCardProps) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <Link href={`/games/${encodeURIComponent(slug)}`} className="game-card">
      <GameArtwork imageUrl={imageUrl} />
      <div className="game-card-content">
        <div>
          <Heading>{name}</Heading>
          {description && <p>{description}</p>}
        </div>
        <span className="game-card-action" aria-hidden="true"><StorefrontIcon name="arrow" /></span>
      </div>
    </Link>
  );
}
