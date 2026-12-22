import {readFile} from "node:fs/promises";
import {test} from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {exercisePaymentContract} from "./fixtures/payment-contract.mjs";
test("payment initialization candidate on disposable PostgreSQL 17",async t=>{
  const db=new PGlite();
  try {
    for(const path of ["./fixtures/order-schema.sql","./fixtures/payment-schema.sql","../db/candidates/001_order_creation_v1.sql","../db/candidates/002_payment_initialization_v1.sql"]){
      await db.exec(await readFile(new URL(path,import.meta.url),"utf8"));
    }
    await exercisePaymentContract(db,(name,fn)=>t.test(name,fn));
  } finally {await db.close();}
});

test("payment candidate rejects reference-index drift before installing any v1 payment RPC",async()=>{
  const db=new PGlite();
  try {
    for(const path of ["./fixtures/order-schema.sql","./fixtures/payment-schema.sql","../db/candidates/001_order_creation_v1.sql"]){
      await db.exec(await readFile(new URL(path,import.meta.url),"utf8"));
    }
    await db.exec("drop index public.payments_provider_reference_uidx");
    const sql=await readFile(new URL("../db/candidates/002_payment_initialization_v1.sql",import.meta.url),"utf8");
    const assert=await import("node:assert/strict");
    await assert.rejects(()=>db.exec(sql),/Provider reference index missing or incompatible/);
    await db.exec("ROLLBACK");
    const {rows}=await db.query("select count(*)::int n from pg_proc where proname in ('claim_payment_v1','finalize_payment_v1')");
    assert.equal(rows[0].n,0);
  } finally {await db.close();}
});
