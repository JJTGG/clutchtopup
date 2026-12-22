import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const user="61000000-0000-4000-8000-000000000001";
const game="62000000-0000-4000-8000-000000000001";
const product="63000000-0000-4000-8000-000000000001";
const provider="64000000-0000-4000-8000-000000000001";
export async function exerciseConfirmationContract(db,run=async(name,fn)=>{await fn();console.log("PASS",name);}) {
  const q=(sql,params=[])=>db.query(sql,params);
  const owner=()=>db.exec("RESET ROLE");
  const service=async()=>{await owner();await db.exec("SET ROLE service_role");};
  const rejects=(fn,code)=>assert.rejects(fn,e=>e.code===code);
  await owner();
  await q("insert into auth.users(id) values ($1)",[user]);
  await q("insert into public.games(id,name,slug) values ($1,'Confirmation fixture','confirmation-fixture')",[game]);
  await q("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values ($1,$2,'Confirmation fixture','confirmation-fixture',10.25,'NGN',$3::jsonb)",[product,game,JSON.stringify({fields:[],regionRequired:false})]);
  await q("insert into public.catalog_providers(id,slug,name) values ($1,'confirmation-fixture','Confirmation fixture')",[provider]);
  await q("insert into public.product_provider_mappings(product_id,provider_id,provider_product_id,currency,provider_cost) values ($1,$2,'confirmation-fixture','NGN',1)",[product,provider]);
  async function create(key){
    await owner();await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec("SET ROLE authenticated");
    const order=(await q("select * from public.create_order_v1($1,2,'{}'::jsonb,$2)",[product,key])).rows[0];
    await service();
    const payment=(await q("select * from public.claim_payment_v1($1,$2)",[order.order_id,user])).rows[0];
    return {...payment,order_id:order.order_id};
  }
  async function enqueue(key,ref,merchant,source="webhook"){
    await service();
    return (await q("select * from public.enqueue_payment_verification_v1($1,$2,$3,$4)",[source,createHash("sha256").update(key).digest("hex"),ref,merchant])).rows[0];
  }
  async function observe(event,ref,merchant,status="PAID",amount="20.50",currency="NGN"){
    await service();
    return (await q("select * from public.reconcile_payment_v1($1,$2,$3,$4,$5,$6)",[event.event_id,ref,merchant,status,amount,currency])).rows[0];
  }
  async function state(p){
    await owner();
    return (await q("select o.status::text order_status,p.status::text payment_status,p.provider_reference,(select count(*)::int from public.transactions t where t.order_id=o.id) transactions from public.orders o join public.payments p on p.order_id=o.id where p.id=$1",[p.payment_id])).rows[0];
  }
  await run("durable inbox deduplicates authenticated delivery and denies customer API access",async()=>{
    const p=await create("confirm-auth");const ev=await enqueue("auth","MNFY|auth",p.merchant_reference);
    assert.deepEqual(await enqueue("auth","MNFY|auth",p.merchant_reference),ev);
    await assert.rejects(()=>enqueue("auth","MNFY|different",p.merchant_reference),/conflict/);
    await owner();await db.exec("SET ROLE authenticated");
    await rejects(()=>q("select * from public.payment_verification_inbox_v1"),"42501");
    await rejects(()=>q("select * from public.payment_verification_observations_v1"),"42501");
    await rejects(()=>q("select * from public.reconcile_payment_v1(null,null,null,null,null,null)"),"42501");
    await rejects(()=>q("select * from public.confirm_payment_atomic(null,null,null,null)"),"42501");
    await owner();await db.exec("SET ROLE anon");await rejects(()=>q("select * from public.enqueue_payment_verification_v1(null,null,null,null)"),"42501");
  });
  await run("exact payment after lost initialization response is confirmed atomically and replay is harmless",async()=>{
    const p=await create("confirm-exact");const ref="MNFY|exact";const ev=await enqueue("exact",ref,p.merchant_reference);
    assert.equal((await observe(ev,ref,p.merchant_reference)).event_state,"confirmed");
    assert.deepEqual(await state(p),{order_status:"paid",payment_status:"confirmed",provider_reference:ref,transactions:1});
    assert.equal((await observe(ev,ref,p.merchant_reference)).reason,"already_recorded");
    const different=await enqueue("exact-different-delivery",ref,p.merchant_reference);
    assert.equal((await observe(different,ref,p.merchant_reference)).reason,"already_confirmed");
    assert.equal((await state(p)).transactions,1);
  });
  await run("pending verification remains retryable and later exact payment confirms",async()=>{
    const p=await create("confirm-pending");const ref="MNFY|pending";const ev=await enqueue("pending",ref,p.merchant_reference);
    assert.equal((await observe(ev,ref,p.merchant_reference,"PENDING","0.00")).event_state,"pending");
    assert.equal((await state(p)).transactions,0);
    assert.equal((await observe(ev,ref,p.merchant_reference)).event_state,"confirmed");
    assert.equal((await state(p)).transactions,1);
  });
  await run("underpayment, overpayment, wrong currency, unknown merchant and identity mismatch are review observations",async()=>{
    for(const [key,status,amount,currency] of [["under","PARTIALLY_PAID","10.00","NGN"],["over","OVERPAID","21.00","NGN"],["wrong-amount","PAID","20.51","NGN"],["wrong-currency","PAID","20.50","USD"]]){
      const p=await create("confirm-"+key);const ref="MNFY|"+key;const ev=await enqueue(key,ref,p.merchant_reference);
      assert.equal((await observe(ev,ref,p.merchant_reference,status,amount,currency)).event_state,"review");
      assert.equal((await state(p)).transactions,0);
    }
    const reviewed=await create("confirm-reviewed");const reviewRef="MNFY|reviewed";
    const initial=await enqueue("reviewed-initial",reviewRef,reviewed.merchant_reference);
    assert.equal((await observe(initial,reviewRef,reviewed.merchant_reference,"PAID","20.49")).event_state,"review");
    const later=await enqueue("reviewed-later",reviewRef,reviewed.merchant_reference);
    assert.equal((await observe(later,reviewRef,reviewed.merchant_reference)).reason,"unresolved_prior_review");
    assert.equal((await state(reviewed)).transactions,0);
    let ev=await enqueue("unknown","MNFY|unknown","unknown");
    assert.equal((await observe(ev,"MNFY|unknown","unknown")).event_state,"review");
    const p=await create("confirm-mismatch");ev=await enqueue("mismatch","MNFY|mismatch",p.merchant_reference);
    assert.equal((await observe(ev,"MNFY|other",p.merchant_reference)).reason,"provider_identity_mismatch");
    assert.equal((await state(p)).transactions,0);
    await owner();assert.ok((await q("select count(*)::int n from public.payment_verification_observations_v1 where disposition='review'")).rows[0].n>=6);
  });
  await run("late settlement and conflicting provider reference never credit an order",async()=>{
    const p=await create("confirm-late");await owner();await q("update public.orders set status='cancelled' where id=$1",[p.order_id]);
    const ev=await enqueue("late","MNFY|late",p.merchant_reference);
    assert.equal((await observe(ev,"MNFY|late",p.merchant_reference)).reason,"late_or_inconsistent_settlement");
    assert.equal((await state(p)).transactions,0);
    const other=await create("confirm-conflict");
    await service();await q("select * from public.finalize_payment_v1($1,$2,$3,$4)",[other.payment_id,other.merchant_reference,"MNFY|bound","https://sandbox.sdk.monnify.com/checkout/MNFY|bound"]);
    const conflict=await enqueue("conflict","MNFY|different",other.merchant_reference);
    assert.equal((await observe(conflict,"MNFY|different",other.merchant_reference)).reason,"conflicting_provider_reference");
    assert.equal((await state(other)).transactions,0);
    const cross=await create("confirm-cross-reference");
    const crossEvent=await enqueue("cross-reference","MNFY|bound",cross.merchant_reference);
    assert.equal((await observe(crossEvent,"MNFY|bound",cross.merchant_reference)).reason,"reference_owned_by_other_payment");
    assert.equal((await state(cross)).transactions,0);
  });
  await run("forced financial insert failure rolls back payment, order and observation",async()=>{
    const p=await create("confirm-rollback");const ref="MNFY|rollback";const ev=await enqueue("rollback",ref,p.merchant_reference);
    await owner();await db.exec("create function private.fail_transaction() returns trigger language plpgsql as $$ begin raise exception using errcode='CT999',message='synthetic'; end; $$; create trigger fail_transaction before insert on public.transactions for each row execute function private.fail_transaction()");
    await rejects(()=>observe(ev,ref,p.merchant_reference),"CT999");
    assert.deepEqual(await state(p),{order_status:"pending",payment_status:"pending",provider_reference:null,transactions:0});
    assert.equal((await q("select state from public.payment_verification_inbox_v1 where id=$1",[ev.event_id])).rows[0].state,"pending");
    assert.equal((await q("select count(*)::int n from public.payment_verification_observations_v1 where inbox_id=$1",[ev.event_id])).rows[0].n,0);
    await db.exec("drop trigger fail_transaction on public.transactions; drop function private.fail_transaction()");
    assert.equal((await observe(ev,ref,p.merchant_reference)).event_state,"confirmed");
  });
  await run("independent reconciliation source can recover missing webhook; reversal is review only",async()=>{
    const p=await create("confirm-independent");const ref="MNFY|independent";
    const ev=await enqueue("independent",ref,p.merchant_reference,"reconciliation");
    assert.equal((await observe(ev,ref,p.merchant_reference)).event_state,"confirmed");
    const reverse=await enqueue("reversal",ref,p.merchant_reference,"reconciliation");
    assert.equal((await observe(reverse,ref,p.merchant_reference,"REVERSED")).event_state,"review");
    assert.equal((await state(p)).transactions,1);
  });
}
