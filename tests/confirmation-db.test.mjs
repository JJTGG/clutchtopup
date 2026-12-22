import {readFile} from "node:fs/promises";
import {test} from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {exerciseConfirmationContract} from "./fixtures/confirmation-contract.mjs";
test("confirmation and reconciliation candidate on disposable PostgreSQL 17",async t=>{
  const db=new PGlite();
  try {
    for(const path of ["./fixtures/order-schema.sql","./fixtures/payment-schema.sql","./fixtures/confirmation-schema.sql","../db/candidates/001_order_creation_v1.sql","../db/candidates/002_payment_initialization_v1.sql","../db/candidates/003_payment_confirmation_v1.sql"]){
      await db.exec(await readFile(new URL(path,import.meta.url),"utf8"));
    }
    await exerciseConfirmationContract(db,(name,fn)=>t.test(name,fn));
  } finally {await db.close();}
});

test("confirmation candidate rejects transaction-reference schema drift before creating inbox",async()=>{
  const db=new PGlite();
  try {
    for(const path of ["./fixtures/order-schema.sql","./fixtures/payment-schema.sql","./fixtures/confirmation-schema.sql","../db/candidates/001_order_creation_v1.sql","../db/candidates/002_payment_initialization_v1.sql"]){
      await db.exec(await readFile(new URL(path,import.meta.url),"utf8"));
    }
    await db.exec("alter table public.transactions drop constraint transactions_reference_key");
    const candidate=await readFile(new URL("../db/candidates/003_payment_confirmation_v1.sql",import.meta.url),"utf8");
    const {default:assert}=await import("node:assert/strict");
    await assert.rejects(()=>db.exec(candidate),/prerequisites missing/);
    await db.exec("rollback");
    assert.equal((await db.query("select to_regclass('public.payment_verification_inbox_v1') as relation")).rows[0].relation,null);
  } finally {await db.close();}
});
