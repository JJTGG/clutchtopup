import assert from "node:assert/strict";
import { test } from "node:test";
import { validateFulfillmentData } from "../lib/fulfillment/validate.ts";

const config = {
  fields: [
    { key: "player", label: "Player", type: "text", required: true },
    { key: "server", label: "Server", type: "select", required: true, options: ["A", "B"] },
    { key: "number", label: "Number", type: "number", required: false },
  ],
  regionRequired: true,
};
const valid = { player: "000123", server: "A", region: "NG" };

test("accepts browser strings and preserves leading zeros", () => {
  const data = { ...valid, number: "00042" };
  validateFulfillmentData(config, data);
  assert.equal(data.number, "00042");
  assert.equal(data.player, "000123");
});

test("allows omitted or blank optional field", () => {
  for (const value of [undefined, null, "", "  "]) {
    assert.doesNotThrow(() => validateFulfillmentData(config, { ...valid, number: value }));
  }
});

test("rejects missing and blank required fields", () => {
  for (const value of [undefined, null, "", " \t"]) {
    assert.throws(() => validateFulfillmentData(config, { ...valid, player: value }), /Player is required/);
  }
});

test("rejects non-string values rather than coercing them", () => {
  for (const value of [true, 1, [], {}, { toString() { throw Error("coerced"); } }]) {
    for (const key of ["player", "number", "server"]) {
      assert.throws(() => validateFulfillmentData(config, { ...valid, [key]: value }), /must be text/);
    }
  }
});

test("rejects non-decimal and non-finite numeric input", () => {
  for (const value of ["NaN", "Infinity", "0x10", "0b10", "1e999", "12abc", " 12 ", "12\n", "1_2","-3","+4","1.2",".5","2e3"]) {
    assert.throws(() => validateFulfillmentData(config, { ...valid, number: value }), /valid number/);
  }
});

test("accepts digit identifiers without rewriting them", () => {
  for (const value of ["0","3","0004","123456789012345678901234567890"]) {
    assert.doesNotThrow(() => validateFulfillmentData(config, { ...valid, number: value }));
  }
});

test("rejects select values outside the configured options", () => {
  for (const value of ["C", "a", " A ", "__proto__"]) {
    assert.throws(() => validateFulfillmentData(config, { ...valid, server: value }), /available option/);
  }
});

test("fails closed if a required select has no options", () => {
  const missing = { ...config, fields: [{ ...config.fields[1], options: undefined }] };
  assert.throws(() => validateFulfillmentData(missing, valid), /available option/);
});

test("rejects missing, blank or non-string regions", () => {
  for (const region of [undefined, null, "", " ", true, 0, []]) {
    assert.throws(() => validateFulfillmentData(config, { ...valid, region }), /Region is required/);
  }
});

test("inherited properties do not satisfy required fields", () => {
  assert.throws(() => validateFulfillmentData(config, Object.create(valid)), /Player is required/);
  const data = Object.assign(Object.create({ region: "NG" }), { player: "1", server: "A" });
  assert.throws(() => validateFulfillmentData(config, data), /Region is required/);
});
