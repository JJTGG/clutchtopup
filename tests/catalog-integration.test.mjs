import {readFile} from "node:fs/promises";
import {test} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
test("public catalog eligibility uses private mapping evidence without leaking financial fields",async()=>{
 const db=new PGlite();
 const game="91000000-0000-4000-8000-000000000001",product="92000000-0000-4000-8000-000000000001",provider="93000000-0000-4000-8000-000000000001";
 try{
  for(const f of ["order","payment","confirmation","fulfillment","operations"])await db.exec(await readFile(new URL("./fixtures/"+f+"-schema.sql",import.meta.url),"utf8"));
  for(const f of ["001_order_creation_v1","002_payment_initialization_v1","003_payment_confirmation_v1","004_fulfillment_integrity_v1","005_order_operations_v1","006_storefront_integration_v1"])await db.exec(await readFile(new URL("../db/candidates/"+f+".sql",import.meta.url),"utf8"));
  await db.query("insert into public.games(id,name,slug) values($1,'Catalog fixture','catalog-fixture')",[game]);
  await db.query("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values($1,$2,'Catalog fixture','catalog-fixture',10.25,'NGN','{}')",[product,game]);
  await db.query("insert into public.catalog_providers(id,slug,name) values($1,'catalog-fixture','Catalog fixture')",[provider]);
  await db.query("insert into public.product_provider_mappings(product_id,provider_id,provider_product_id,currency,provider_cost) values($1,$2,'test','NGN',1)",[product,provider]);
  const query=()=>db.query("select * from public.catalog_sellable_v1(array[$1::uuid])",[product]);
  await db.exec("SET ROLE anon");
  assert.deepEqual((await query()).rows,[{product_id:product}]);
  await assert.rejects(()=>db.query("select * from public.product_provider_mappings"),e=>e.code==="42501");
  for(const sql of ["update public.catalog_providers set is_active=false","update public.catalog_providers set is_active=true; update public.product_provider_mappings set provider_cost=10.25","update public.product_provider_mappings set provider_cost=1,currency='USD'"]){
    await db.exec("RESET ROLE");await db.exec(sql);await db.exec("SET ROLE anon");assert.deepEqual((await query()).rows,[]);
  }
 }finally{await db.close();}
});
