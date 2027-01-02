import test from "node:test";
import assert from "node:assert/strict";
import { catalogueArtworkUrl } from "../lib/catalog/artwork.ts";

test("catalogue images accept explicit HTTPS only, without credential or CSS injection", () => {
  assert.equal(catalogueArtworkUrl("https://cdn.example.invalid/game.webp"), "https://cdn.example.invalid/game.webp");
  for (const value of [null, 1, "", "//cdn.example.invalid/x", "http://cdn.example.invalid/x", "data:image/svg+xml,abc", "javascript:alert(1)", "https://user:pass@cdn.example.invalid/x", "https://cdn.example.invalid/x\n", "https://cdn.example.invalid\\x", "https://", "https://cdn.example.invalid/" + "a".repeat(2048)]) {
    assert.equal(catalogueArtworkUrl(value), null, String(value));
  }
});
