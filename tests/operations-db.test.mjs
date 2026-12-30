import {readFile} from "node:fs/promises";
import {test} from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {exerciseOperations} from "./fixtures/operations-contract.mjs";
test("order operations candidate on disposable PostgreSQL 17",async t=>{
 const db=new PGlite();
 try{
  for(const p of ["./fixtures/order-schema.sql","./fixtures/payment-schema.sql","./fixtures/confirmation-schema.sql","./fixtures/fulfillment-schema.sql","./fixtures/operations-schema.sql","../db/candidates/001_order_creation_v1.sql","../db/candidates/002_payment_initialization_v1.sql","../db/candidates/003_payment_confirmation_v1.sql","../db/candidates/004_fulfillment_integrity_v1.sql","../db/candidates/005_order_operations_v1.sql","../db/candidates/006_storefront_integration_v1.sql","../db/candidates/007_admin_order_inspection_v1.sql"])
   await db.exec(await readFile(new URL(p,import.meta.url),"utf8"));
  await exerciseOperations(db,(name,fn)=>t.test(name,fn));
 }finally{await db.close();}
});
