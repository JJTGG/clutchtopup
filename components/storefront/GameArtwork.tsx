"use client";

import { catalogueArtworkUrl } from "@/lib/catalog/artwork";
import { StorefrontIcon } from "./StorefrontIcon";

/** Decorative media only; the game's accessible name is its separate heading. */
export function GameArtwork({ imageUrl, eager = false }: { imageUrl: string | null; eager?: boolean }) {
  const src = catalogueArtworkUrl(imageUrl);
  return (
    <div className="game-artwork" aria-hidden="true">
      <StorefrontIcon name="gaming" />
      {src && (
        // Existing catalogue URLs only; no proxy, added provider or referrer.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async"
          referrerPolicy="no-referrer" ref={(element) => { if (element?.complete && element.naturalWidth === 0) element.hidden = true; }} onError={(event) => { event.currentTarget.hidden = true; }} />
      )}
    </div>
  );
}
