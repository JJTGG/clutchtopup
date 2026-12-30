import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const a="81000000-0000-4000-8000-000000000001",b="81000000-0000-4000-8000-000000000002",admin="81000000-0000-4000-8000-000000000003",
 game="82000000-0000-4000-8000-000000000001",product="83000000-0000-4000-8000-000000000001",provider="84000000-0000-4000-8000-000000000001",mapping="85000000-0000-4000-8000-000000000001";
export async function exerciseOperations(db,run=async(n,fn)=>{await fn();console.log("PASS",n);}) {
 const q=(s,p=[])=>db.query(s,p),one=async(s,p=[])=>(await q(s,p)).rows[0];
 const owner=()=>db.exec("RESET ROLE");
 const service=async()=>{await owner();await db.exec("SET ROLE service_role");};
 async function user(id){await owner();await q("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec("SET ROLE authenticated");}
 await owner();
 for(const id of [a,b,admin])await q("insert into auth.users(id) values($1)",[id]);
 const role=await one("insert into public.roles(name) values('admin') on conflict(name) do update set name=excluded.name returning id");
 await q("insert into public.user_roles(user_id,role_id) values($1,$2)",[admin,role.id]);
 await q("insert into public.games(id,name,slug) values($1,'Operations fixture','ops-fixture')",[game]);
 await q("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values($1,$2,'Operations fixture','ops-fixture',10.25,'NGN',$3)",[product,game,JSON.stringify({fields:[],regionRequired:false})]);
 await q("insert into public.catalog_providers(id,slug,name) values($1,'ops-fixture','Operations fixture')",[provider]);
 await q("insert into public.product_provider_mappings(id,product_id,provider_id,provider_product_id,currency,provider_cost) values($1,$2,$3,'ops-product','NGN',4)",[mapping,product,provider]);
 await q("insert into public.supplier_capacity_v1(provider_id,currency,remaining,valid_until) values($1,'NGN',1000,clock_timestamp()+interval '4 minutes')",[provider]);
 let seq=0;
 async function create(uid=a){await user(uid);return one("select * from public.create_order_v1($1,2,'{}'::jsonb,$2)",[product,"ops-"+(++seq)]);}
 async function detail(o,uid=a){await user(uid);return (await one("select public.customer_order_v1($1) v",[o.order_number])).v;}
 async function claim(o,uid=a){await service();return one("select * from public.claim_payment_v1($1,$2)",[o.order_id,uid]);}
 async function confirm(o){
   const p=await claim(o),ref="MNFY|ops"+seq;
   await service();const e=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,$2,$3)",[createHash("sha256").update(ref).digest("hex"),ref,p.merchant_reference]);
   await one("select * from public.reconcile_payment_v1($1,$2,$3,'PAID','20.50','NGN')",[e.event_id,ref,p.merchant_reference]);return {...p,ref};
 }
 async function queue(kind,uid=admin){await user(uid);return (await q("select * from public.operations_queue_v1($1,null,null)",[kind])).rows;}
 async function ack(kind,row,uid=admin){await user(uid);return (await one("select public.acknowledge_operation_v1($1,$2,$3,$4) ok",[kind,row.case_id,row.state,row.updated_at])).ok;}
 await run("history and tracking are owner-only even for administrators; no raw data or direct API writes",async()=>{
   const o=await create(a);const other=await create(b);
   const d=await detail(o);assert.equal(d.total,"20.50");assert.equal(d.payment_state,"unstarted");assert.equal(d.can_pay,true);
   assert.deepEqual(Object.keys(d).sort(),["can_pay","created_at","currency","delivery_state","id","items","order_number","payment_state","review_required","total","transactions"].sort());
   assert.equal(await detail(o,b),null);assert.equal(await detail(o,admin),null);assert.equal(await detail(other,a),null);
   await user(a);assert.equal((await q("select * from public.customer_orders_v1(null,null)")).rows.length,1);
   await q("select set_config('request.jwt.claim.is_anonymous','true',false)");
   assert.equal((await q("select * from public.customer_orders_v1(null,null)")).rows.length,0);
   assert.equal((await one("select public.customer_order_v1($1) v",[o.order_number])).v,null);
   await q("select set_config('request.jwt.claim.is_anonymous','false',false)");
   await user(admin);
   for(const table of ["orders","payments","transactions","order_items","order_fulfillment_data","fulfillment_requests","fulfillment_provider_orders","refunds"]){
     await assert.rejects(()=>q("select * from public."+table),e=>e.code==="42501");
   }
   await assert.rejects(()=>q("update public.orders set status='completed'"),e=>e.code==="42501");
   await owner();await db.exec("SET ROLE anon");
   await assert.rejects(()=>q("select public.customer_order_v1('anything')"),e=>e.code==="42501");
 });
 await run("forged paid status and historical orders cannot claim verification or delivery",async()=>{
   const o=await create();
   await owner();await q("update public.orders set status='completed' where id=$1",[o.order_id]);
   let d=await detail(o);assert.equal(d.review_required,true);assert.equal(d.payment_state,"review");assert.notEqual(d.delivery_state,"delivered");assert.equal(d.can_pay,false);
   await owner();await q("update public.order_items set product_snapshot='{}' where order_id=$1",[o.order_id]);
   d=await detail(o);assert.equal(d.payment_state,"legacy");assert.equal(d.delivery_state,"legacy");assert.equal(d.can_pay,false);
 });
 await run("lost checkout claim, ready replay and review cannot reopen payment",async()=>{
   const o=await create(),p=await claim(o);
   let d=await detail(o);assert.equal(d.payment_state,"verification_pending");assert.equal(d.can_pay,false);
   await assert.rejects(()=>claim(o),/reconciliation/);
   await service();const ref="MNFY|checkout";
   await q("select * from public.finalize_payment_v1($1,$2,$3,$4)",[p.payment_id,p.merchant_reference,ref,"https://sandbox.sdk.monnify.com/checkout/MNFY|checkout"]);
   d=await detail(o);assert.equal(d.payment_state,"checkout_ready");assert.equal(d.can_pay,true);
   assert.equal((await claim(o)).disposition,"ready");
   await service();const e=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,$2,$3)",[createHash("sha256").update(ref).digest("hex"),ref,p.merchant_reference]);
   d=await detail(o);assert.equal(d.can_pay,false);
   await assert.rejects(()=>claim(o),/reconciliation/);
   await service();await q("select * from public.reconcile_payment_v1($1,$2,$3,'PAID','20.49','NGN')",[e.event_id,ref,p.merchant_reference]);
   d=await detail(o);assert.equal(d.payment_state,"review");assert.equal(d.review_required,true);
   await assert.rejects(()=>claim(o),/reconciliation/);
 });
 await run("verified payment and independently verified delivery are reflected without supplier data",async()=>{
   const o=await create(),p=await confirm(o);
   let d=await detail(o);assert.equal(d.payment_state,"confirmed");assert.equal(d.delivery_state,"not_started");assert.equal(d.transactions.length,1);
   assert.deepEqual(Object.keys(d.transactions[0]).sort(),["amount","created_at","currency","id","status","type"].sort());
   await service();const c=await one("select * from public.claim_fulfillment_v1($1,$2,'8.00')",[o.order_id,mapping]);
   d=await detail(o);assert.equal(d.delivery_state,"processing");
   await service();await q("select * from public.observe_fulfillment_v1($1,'submission','fixture-ref',$2,'ops-product',2,2,'8.00','NGN','completed','{}',null)",[c.dispatch_id,c.external_reference]);
   d=await detail(o);assert.equal(d.delivery_state,"processing");
   await service();await q("select * from public.observe_fulfillment_v1($1,'lookup','fixture-ref',$2,'ops-product',2,2,'8.00','NGN','completed','{}',null)",[c.dispatch_id,c.external_reference]);
   d=await detail(o);assert.equal(d.delivery_state,"delivered");assert.equal(d.review_required,false);
   assert.equal(JSON.stringify(d).includes("fixture-ref"),false);
   await service();const e=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,$2,$3)",[createHash("sha256").update("reverse"+p.ref).digest("hex"),p.ref,p.merchant_reference]);
   await q("select * from public.reconcile_payment_v1($1,$2,$3,'REVERSED','20.50','NGN')",[e.event_id,p.ref,p.merchant_reference]);
   d=await detail(o);assert.equal(d.review_required,true);assert.notEqual(d.delivery_state,"delivered");
 });
 await run("only admins can review cases; acknowledgement is idempotent and changes no financial state",async()=>{
   const o=await create();const p=await claim(o);
   const found=(await queue("payment_claim")).find(x=>x.case_id===p.payment_id);
   assert.ok(found);assert.equal(found.acknowledged,false);
   await assert.rejects(()=>queue("payment_claim",a),e=>e.code==="42501");
   await assert.rejects(()=>ack("payment_claim",found,a),e=>e.code==="42501");
   assert.equal(await ack("payment_claim",found),true);assert.equal(await ack("payment_claim",found),true);
   assert.equal((await queue("payment_claim")).find(x=>x.case_id===p.payment_id).acknowledged,true);
   await user(admin);await assert.rejects(()=>q("delete from public.operation_acknowledgements_v1"),e=>e.code==="42501");
   await owner();assert.equal((await one("select count(*)::int n from public.operation_acknowledgements_v1 where case_id=$1",[p.payment_id])).n,1);
   assert.equal((await one("select actor_id from public.operation_acknowledgements_v1 where case_id=$1",[p.payment_id])).actor_id,admin);
   assert.equal((await one("select status::text from public.payments where id=$1",[p.payment_id])).status,"pending");
   await service();await q("select * from public.finalize_payment_v1($1,$2,'MNFY|ack','https://sandbox.sdk.monnify.com/checkout/MNFY|ack')",[p.payment_id,p.merchant_reference]);
   assert.equal(await ack("payment_claim",found),false);
   assert.equal((await queue("payment_claim")).find(x=>x.case_id===p.payment_id).acknowledged,false);
 });
 await run("unmatched payment events remain reviewable and never expose customer records",async()=>{
   await service();const e=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,'MNFY|unknown','unknown')",[createHash("sha256").update("ops-unknown").digest("hex")]);
   await q("select * from public.reconcile_payment_v1($1,'MNFY|unknown','unknown','PAID','20.50','NGN')",[e.event_id]);
   const r=(await queue("payment_event")).find(x=>x.case_id===e.event_id);assert.ok(r);assert.equal(r.order_number,null);assert.equal(r.state,"review");assert.equal(await ack("payment_event",r),true);
 });
 await run("merchant identity mismatch review blocks later confirmation and supplier claim",async()=>{
   const o=await create(),p=await claim(o);
   await service();
   const e=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,'MNFY|mistaken',$2)",[createHash("sha256").update("ops-mistaken"+p.payment_id).digest("hex"),p.merchant_reference]);
   assert.equal((await one("select * from public.reconcile_payment_v1($1,'MNFY|other',$2,'PAID','20.50','NGN')",[e.event_id,p.merchant_reference])).reason,"provider_identity_mismatch");
   const later=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,'MNFY|correct',$2)",[createHash("sha256").update("ops-correct"+p.payment_id).digest("hex"),p.merchant_reference]);
   assert.equal((await one("select * from public.reconcile_payment_v1($1,'MNFY|correct',$2,'PAID','20.50','NGN')",[later.event_id,p.merchant_reference])).reason,"unresolved_prior_review");
   assert.equal((await detail(o)).payment_state,"review");
   await service();
   await assert.rejects(()=>q("select * from public.finalize_payment_v1($1,$2,'MNFY|correct','https://sandbox.sdk.monnify.com/checkout/MNFY|correct')",[p.payment_id,p.merchant_reference]),/reconciliation/);
   const paid=await create(),cp=await confirm(paid);await service();
   const mismatch=await one("select * from public.enqueue_payment_verification_v1('reconciliation',$1,'MNFY|mistaken-paid',$2)",[createHash("sha256").update("ops-paid"+cp.payment_id).digest("hex"),cp.merchant_reference]);
   await q("select * from public.reconcile_payment_v1($1,'MNFY|other-paid',$2,'PAID','20.50','NGN')",[mismatch.event_id,cp.merchant_reference]);
   await assert.rejects(()=>q("select * from public.claim_fulfillment_v1($1,$2,'8.00')",[paid.order_id,mapping]),/Verified payment required/);
 });
 await run("pending refund record blocks supplier claim even without reversal transaction",async()=>{
   const o=await create(),p=await confirm(o);
   await owner();await q("insert into public.refunds(order_id,payment_id,amount,currency,status) values($1,$2,20.50,'NGN','pending')",[o.order_id,p.payment_id]);
   const d=await detail(o);assert.equal(d.review_required,true);assert.equal(d.can_pay,false);
   await service();await assert.rejects(()=>q("select * from public.claim_fulfillment_v1($1,$2,'8.00')",[o.order_id,mapping]),/Verified payment required/);
 });
 await run("keyset history is bounded and non-overlapping even for same timestamps",async()=>{
   for(let j=0;j<27;j++)await create(b);
   await owner();await q("update public.orders set created_at='2026-01-01 00:00:00+00' where user_id=$1",[b]);
   await user(b);const rows=(await q("select * from public.customer_orders_v1(null,null)")).rows;
   assert.equal(rows.length,26);const last=rows[24];
   const next=(await q("select * from public.customer_orders_v1($1,$2)",[last.created_at,last.id])).rows;
   assert.equal(next.length,3);assert.equal(next.some(x=>rows.slice(0,25).some(r=>r.id===x.id)),false);
 });
 await run("admin inspection is role-bound, minimized, exact and read-only",async()=>{
   const o=await create(a),paid=await create(a);const pp=await confirm(paid);
   await user(a);
   await assert.rejects(()=>q("select * from public.admin_orders_v1(null,null,null)"),e=>e.code==="42501");
   await assert.rejects(()=>q("select public.admin_order_v1($1)",[o.order_number]),e=>e.code==="42501");
   await assert.rejects(()=>q("select private.admin_order_v1($1)",[o.order_number]),e=>e.code==="42501");
   await service();await assert.rejects(()=>q("select public.admin_order_v1($1)",[o.order_number]),e=>e.code==="42501");
   await user(admin);
   await q("select set_config('request.jwt.claim.is_anonymous','true',false)");
   await assert.rejects(()=>q("select public.admin_order_v1($1)",[o.order_number]),e=>e.code==="42501");
   await q("select set_config('request.jwt.claim.is_anonymous','false',false)");
   const list=(await q("select * from public.admin_orders_v1($1,null,null)",[o.order_number])).rows;
   assert.equal(list.length,1);assert.equal(list[0].total,"20.50");
   assert.equal(list[0].payment_state,"unstarted");
   const d=(await one("select public.admin_order_v1($1) v",[paid.order_number])).v;
   assert.equal(d.payment_state,"confirmed");assert.equal(d.can_pay,false);assert.equal(d.payments.length,1);
   assert.equal(d.payments[0].id,pp.payment_id);assert.equal(d.transactions.length,1);
   assert.equal(d.observations.length,1);assert.equal(d.observations[0].amount,"20.50");assert.equal(d.observations[0].disposition,"confirmed");
   assert.equal(d.refunds.length,0);
   assert.deepEqual(Object.keys(d.payments[0]).sort(),["id","provider","status","amount","currency","created_at"].sort());
   assert.deepEqual(Object.keys(d.observations[0]).sort(),["id","payment_id","disposition","reason","amount","currency","created_at"].sort());
   assert.ok(!JSON.stringify(d).includes("merchant_reference"));assert.ok(!JSON.stringify(d).includes("checkout_url"));assert.ok(!JSON.stringify(d).includes(a));
   assert.equal((await one("select public.admin_order_v1('does-not-exist') v")).v,null);
   await assert.rejects(()=>q("select * from public.admin_orders_v1('bad%filter',null,null)"),/Invalid order query/);
   await assert.rejects(()=>q("select * from public.admin_orders_v1(null,now(),null)"),/Invalid order query/);
   const first=(await q("select * from public.admin_orders_v1(null,null,null)")).rows;assert.equal(first.length,26);
   const last=first[24];const second=(await q("select * from public.admin_orders_v1(null,$1,$2)",[last.created_at,last.id])).rows;
   assert.ok(second.length>0);assert.ok(!second.some(r=>first.slice(0,25).some(x=>x.id===r.id)));
   await assert.rejects(()=>q("update public.payments set status='refunded' where id=$1",[pp.payment_id]),e=>e.code==="42501");
   await owner();await q("insert into public.refunds(order_id,payment_id,amount,currency,status) values($1,$2,20.50,'NGN','pending')",[paid.order_id,pp.payment_id]);
   await user(admin);const r=(await one("select public.admin_order_v1($1) v",[paid.order_number])).v;
   assert.equal(r.review_required,true);assert.equal(r.refunds[0].status,"pending");
 });

}
