import test from "node:test";
import assert from "node:assert/strict";
import { categories } from "../lib/catalog/categories.ts";

test("presentation category IDs are unique; only gaming links to a real collection", () => {
  assert.equal(categories.length, 7);
  assert.equal(new Set(categories.map(x => x.id)).size, categories.length);
  assert.deepEqual(categories.filter(x => x.state === "browse").map(x => [x.id, x.href]), [["gaming", "/games"]]);
  for (const category of categories.filter(x => x.state === "unavailable")) {
    assert.equal(Object.hasOwn(category, "href"), false);
  }
});
