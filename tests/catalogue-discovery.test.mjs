import test from "node:test";
import assert from "node:assert/strict";
import { parseSearchQuery, filterCatalogue, MAX_SEARCH_LENGTH } from "../lib/catalog/discovery.ts";

const rows = [
  { id: 1, name: "Synthetic game", description: "Local fixture" },
  { id: 2, name: "Space credits", description: null },
  { id: 3, name: "Ｃａｆé", description: "Voucher" },
];

test("empty and whitespace searches preserve order and do not mutate the source", () => {
  for (const q of [undefined, "", "   "]) {
    const result = filterCatalogue(rows, parseSearchQuery(q));
    assert.deepEqual(result, rows);
    assert.notEqual(result, rows);
  }
});

test("literal Unicode-normalized case-insensitive search matches all terms across public text", () => {
  assert.deepEqual(filterCatalogue(rows, parseSearchQuery("  SYNTHETIC   fixture ")).map(r=>r.id), [1]);
  assert.deepEqual(filterCatalogue(rows, parseSearchQuery("café")).map(r=>r.id), [3]);
  assert.deepEqual(filterCatalogue(rows, parseSearchQuery("credits other")), []);
  for (const q of ["%", "_", ".*", "<script>", "' OR 1=1", "https://example.invalid"]) {
    assert.deepEqual(filterCatalogue(rows, parseSearchQuery(q)), []);
  }
});

test("ambiguous, oversized and control-character search requests fail closed", () => {
  for (const q of [["game","credits"], ["game"], null, 1, {}, "x".repeat(MAX_SEARCH_LENGTH+1), "\u0000", "\u202e", "\ud800", "ﬃ".repeat(30)]) {
    const parsed = parseSearchQuery(q);
    assert.deepEqual(parsed, {state:"invalid",text:""});
    assert.deepEqual(filterCatalogue(rows, parsed), []);
  }
  assert.equal(parseSearchQuery("x".repeat(MAX_SEARCH_LENGTH)).state, "valid");
});

test("search cannot introduce an ineligible product from outside its supplied collection", () => {
  const eligible = [rows[0]];
  assert.deepEqual(filterCatalogue(eligible, parseSearchQuery("credits")), []);
  assert.deepEqual(filterCatalogue(eligible, parseSearchQuery(undefined)), eligible);
});
