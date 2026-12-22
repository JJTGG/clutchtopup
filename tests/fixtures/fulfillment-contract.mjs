import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const user="71000000-0000-4000-8000-000000000001",game="72000000-0000-4000-8000-000000000001",
 product="73000000-0000-4000-8000-000000000001",provider="74000000-0000-4000-8000-000000000001",
 mapping="75000000-0000-4000-8000-000000000001",provider2="74000000-0000-4000-8000-000000000002",
 mapping2="75000000-0000-4000-8000-000000000002";
export async function exerciseFulfillment(db,run=async(n,fn)=>{await fn();console.log("PASS",n);}) {
 const q=(s,p=[])=>db.query(s,p);
 const owner=()=>db.exec("RESET ROLE");
 const service=async()=>{await owner();await db.exec("SET ROLE service_role");};
 const one=async(s,p=[]) => (await q(s,p)).rows[0];
 await owner();
 await q("insert into auth.users(id) values($1)",[user]);
 await q("insert into public.games(id,name,slug) values($1,'Fulfillment fixture','fulfillment-fixture')",[game]);
 const fields=[{key:"player",type:"text",label:"Player",required:true}];
 await q("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values($1,$2,'Fulfillment fixture','fulfillment-fixture',10.25,'NGN',$3)",[product,game,JSON.stringify({fields,regionRequired:false})]);
 for(const [pr,map,slug] of [[provider,mapping,"fixture-one"],[provider2,mapping2,"fixture-two"]]){
   await q("insert into public.catalog_providers(id,slug,name) values($1,$2,$2)",[pr,slug]);
   await q("insert into public.product_provider_mappings(id,product_id,provider_id,provider_product_id,currency,provider_cost,fulfillment_fields) values($1,$2,$3,'fixture-product','NGN',4.00,$4)",[map,product,pr,JSON.stringify(fields)]);
 }
 let seq=0;
 async function create(confirmed=true){
   await owner();await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec("SET ROLE authenticated");
   const o=await one("select * from public.create_order_v1($1,2,'{\"player\":\"000123\"}'::jsonb,$2)",[product,"dispatch-"+(++seq)]);
   await service();const p=await one("select * from public.claim_payment_v1($1,$2)",[o.order_id,user]);
   const ref="MNFY|dispatch"+seq;
   if(confirmed){
     const e=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,$2,$3)",[createHash("sha256").update(ref).digest("hex"),ref,p.merchant_reference]);
     await one("select * from public.reconcile_payment_v1($1,$2,$3,'PAID','20.50','NGN')",[e.event_id,ref,p.merchant_reference]);
   }
   return {...o,...p,ref};
 }
 async function fund(n,pr=provider,expiry="3 minutes"){
   await owner();await q("insert into public.supplier_capacity_v1(provider_id,currency,remaining,valid_until) values($1,'NGN',$2,clock_timestamp()+$3::interval) on conflict(provider_id) do update set remaining=excluded.remaining,valid_until=excluded.valid_until",[pr,n,expiry]);
 }
 async function claim(o,map=mapping,cost="8.00"){await service();return one("select * from public.claim_fulfillment_v1($1,$2,$3)",[o.order_id,map,cost]);}
 async function observe(c,override={}){
   const v={source:"lookup",ref:"supplier-"+c.dispatch_id,external:c.external_reference,product:c.provider_product,quantity:2,delivered:2,cost:"8.00",currency:"NGN",status:"completed",recipient:JSON.stringify({player:"000123"}),region:null,...override};
   await service();return one("select * from public.observe_fulfillment_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",[c.dispatch_id,...Object.values(v)]);
 }
 async function status(o){await owner();return (await one("select status::text from public.orders where id=$1",[o.order_id])).status;}
 async function remaining(pr=provider){await owner();return (await one("select remaining::text from public.supplier_capacity_v1 where provider_id=$1",[pr])).remaining;}
 await run("unpaid or forged paid status cannot dispatch; customer cannot claim or read",async()=>{
   const o=await create(false);await fund(100);await assert.rejects(()=>claim(o),/not dispatchable/);
   await owner();await q("update public.orders set status='paid' where id=$1",[o.order_id]);
   await assert.rejects(()=>claim(o),/Verified payment required/);
   await owner();await db.exec("SET ROLE authenticated");
   await assert.rejects(()=>q("select * from public.claim_fulfillment_v1(null,null,null)"),e=>e.code==="42501");
   await assert.rejects(()=>q("select * from public.fulfillment_dispatch_v1"),e=>e.code==="42501");
   await assert.rejects(()=>q("select * from public.supplier_capacity_v1"),e=>e.code==="42501");
   await assert.rejects(()=>q("select * from private.claim_fulfillment_v1(null,null,null)"),e=>e.code==="42501");
   await service();
   await assert.rejects(()=>q("update public.supplier_capacity_v1 set remaining=999"),e=>e.code==="42501");
   await assert.rejects(()=>q("update public.fulfillment_dispatch_v1 set state='completed'"),e=>e.code==="42501");
   await assert.rejects(()=>q("delete from public.fulfillment_observations_v1"),e=>e.code==="42501");
 });
 await run("zero, stale, missing or insufficient capacity and mismatched cost fail closed",async()=>{
   const o=await create();await owner();await q("delete from public.supplier_capacity_v1");
   await assert.rejects(()=>claim(o),/capacity unavailable/);
   await fund(0);await assert.rejects(()=>claim(o),/capacity unavailable/);
   await fund(7.99);await assert.rejects(()=>claim(o),/capacity unavailable/);
   await fund(100,provider,"-1 minute");await assert.rejects(()=>claim(o),/capacity unavailable/);
   await fund(100);await assert.rejects(()=>claim(o,mapping,"7.99"),/cost mismatch/);
   assert.equal(await status(o),"paid");assert.equal(await remaining(),"100.00");
 });
 await run("atomic claim reserves capacity once across providers and orders; lost response never redispatches",async()=>{
   await fund(8);await fund(100,provider2);
   const o=await create(),c=await claim(o);assert.equal(c.recipient.player,"000123");assert.equal(await remaining(),"0.00");assert.equal(await status(o),"processing");
   await assert.rejects(()=>claim(o),/not dispatchable/);await assert.rejects(()=>claim(o,mapping2),/not dispatchable/);
   const next=await create();await assert.rejects(()=>claim(next),/capacity unavailable/);
   assert.equal((await observe(c)).dispatch_state,"completed");assert.equal(await status(o),"completed");assert.equal(await remaining(),"0.00");
   assert.equal((await observe(c)).dispatch_state,"completed");
 });
 await run("submission receipt alone cannot complete; independent lookup must match exact delivery",async()=>{
   await fund(100);const o=await create(),c=await claim(o);
   assert.equal((await observe(c,{source:"submission"})).dispatch_state,"pending");assert.equal(await status(o),"processing");
   assert.equal((await observe(c,{status:"pending",delivered:0})).dispatch_state,"pending");
   assert.equal((await observe(c)).dispatch_state,"completed");assert.equal(await status(o),"completed");
 });
 await run("partial delivery, wrong cost, reference collision and supplier identity mismatch hold review",async()=>{
   await fund(100);
   for(const change of [{delivered:1},{cost:"8.01"},{external:"CTF-other"},{product:"other"},{recipient:JSON.stringify({player:"999999"})},{status:"failed"}]){
     const o=await create(),c=await claim(o);assert.equal((await observe(c,change)).dispatch_state,"review");
     assert.equal((await observe(c)).reason,"unresolved_review");assert.equal(await status(o),"processing");
   }
   const a=await create(),b=await create(),ca=await claim(a),cb=await claim(b);
   await observe(ca,{ref:"shared-ref"});assert.equal((await observe(cb,{ref:"shared-ref"})).dispatch_state,"review");
   assert.equal(await status(b),"processing");
 });
 await run("payment review and reversal block both claim and completion",async()=>{
   await fund(100);const o=await create(),c=await claim(o);
   await service();const e=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,$2,$3)",[createHash("sha256").update("reverse-"+o.ref).digest("hex"),o.ref,o.merchant_reference]);
   await one("select * from public.reconcile_payment_v1($1,$2,$3,'REVERSED','20.50','NGN')",[e.event_id,o.ref,o.merchant_reference]);
   assert.equal((await observe(c)).reason,"payment_or_order_changed");assert.equal(await status(o),"processing");
   const b=await create();await owner();await q("update public.payments set status='reversed' where id=$1",[b.payment_id]);
   await assert.rejects(()=>claim(b),/Verified payment required/);
 });
 await run("unmapped recipient or disabled mapping cannot reserve supplier capacity",async()=>{
   await fund(100);const o=await create();
   await owner();await q("update public.product_provider_mappings set fulfillment_fields='[]' where id=$1",[mapping]);
   await assert.rejects(()=>claim(o),/Unmapped recipient/);
   await owner();await q("update public.product_provider_mappings set fulfillment_fields=$2,available=false where id=$1",[mapping,JSON.stringify(fields)]);
   await assert.rejects(()=>claim(o),/mapping unavailable/);assert.equal(await remaining(),"100.00");
   await owner();await q("update public.product_provider_mappings set available=true where id=$1",[mapping]);
 });
 await run("database failure after budget decrement rolls back entire claim",async()=>{
   await fund(100);const o=await create();await owner();
   await db.exec("create function private.fail_dispatch() returns trigger language plpgsql as $$ begin raise exception 'synthetic failure'; end; $$; create trigger fail_dispatch before insert on public.fulfillment_dispatch_v1 for each row execute function private.fail_dispatch()");
   await assert.rejects(()=>claim(o),/synthetic failure/);assert.equal(await remaining(),"100.00");assert.equal(await status(o),"paid");
   await db.exec("drop trigger fail_dispatch on public.fulfillment_dispatch_v1; drop function private.fail_dispatch()");
   await claim(o);assert.equal(await remaining(),"92.00");
 });
}
