import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { exerciseOrderContract } from "./fixtures/order-contract.mjs";

test("order RPC candidate on disposable PostgreSQL 17", async t => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL("./fixtures/order-schema.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../db/candidates/001_order_creation_v1.sql", import.meta.url), "utf8"));
    await exerciseOrderContract(db, async (name, fn) => {
      const result = await t.test(name, fn);
      return result;
    });
  } finally {
    await db.close();
  }
});

test("candidate rejects schema drift without installing either RPC", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL("./fixtures/order-schema.sql", import.meta.url), "utf8"));
    await db.exec("drop index public.orders_user_id_idempotency_key_uidx");
    const sql = await readFile(new URL("../db/candidates/001_order_creation_v1.sql", import.meta.url), "utf8");
    const assert = await import("node:assert/strict");
    await assert.rejects(() => db.exec(sql), /idempotency index is missing or incompatible/);
    await db.exec("ROLLBACK");
    const { rows } = await db.query("select count(*)::int as n from pg_proc where proname='create_order_v1'");
    assert.equal(rows[0].n, 0);
  } finally {
    await db.close();
  }
});
