import assert from "node:assert/strict";

const user="51000000-0000-4000-8000-000000000001";
const other="51000000-0000-4000-8000-000000000002";
const game="52000000-0000-4000-8000-000000000001";
const product="53000000-0000-4000-8000-000000000001";
const provider="54000000-0000-4000-8000-000000000001";
const url=ref=>"https://sandbox.sdk.monnify.com/checkout/"+ref;
const config={fields:[],regionRequired:false};

export async function exercisePaymentContract(db,run=async(name,fn)=>{await fn();console.log("PASS",name);}) {
  const q=(sql,params=[])=>db.query(sql,params);
  const owner=()=>db.exec("RESET ROLE");
  async function as(role,id=user){
    await owner();await q("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec("SET ROLE "+role);
  }
  const rejects=(fn,code)=>assert.rejects(fn,e=>e.code===code);
  await owner();
  await q("insert into auth.users(id) values ($1),($2)",[user,other]);
  await q("insert into public.games(id,name,slug) values ($1,'Payment fixture','payment-fixture')",[game]);
  await q("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values ($1,$2,'Payment fixture','payment-fixture',10.25,'NGN',$3::jsonb)",[product,game,JSON.stringify(config)]);
  await q("insert into public.catalog_providers(id,slug,name) values ($1,'payment-fixture','Payment fixture')",[provider]);
  await q("insert into public.product_provider_mappings(product_id,provider_id,provider_product_id,currency,provider_cost) values ($1,$2,'payment-fixture','NGN',1)",[product,provider]);

  async function newOrder(key,id=user){
    await as("authenticated",id);
    const {rows}=await q("select * from public.create_order_v1($1,2,'{}'::jsonb,$2)",[product,key]);
    return rows[0].order_id;
  }
  const claim=async(order,id=user)=>(await q("select * from public.claim_payment_v1($1,$2)",[order,id])).rows[0];
  const finalize=async(c,ref,checkout=url(ref),merchant=c.merchant_reference)=>(await q("select * from public.finalize_payment_v1($1,$2,$3,$4)",[c.payment_id,merchant,ref,checkout])).rows[0];
  const count=async(id)=>{await owner();return (await q("select count(*)::int n from public.payments where order_id=$1",[id])).rows[0].n;};
  const a=await newOrder("pay-a"), b=await newOrder("pay-b"), c=await newOrder("pay-c");
  let first,second;
  await run("only trusted service role can claim/finalize and owner is checked",async()=>{
    await as("authenticated");
    await rejects(()=>claim(a),"42501");
    await rejects(()=>q("select * from public.finalize_payment_v1(null,null,null,null)"),"42501");
    await rejects(()=>q("select public.initialize_payment_atomic($1,'monnify','old')",[a]),"42501");
    await as("anon");await rejects(()=>claim(a),"42501");
    await as("service_role");await rejects(()=>claim(a,other),"CT011");
    assert.equal(await count(a),0);
  });
  await run("claim persists exact amount and merchant ID before provider call; retry blocks",async()=>{
    await as("service_role");first=await claim(a);
    assert.equal(first.disposition,"initialize");assert.equal(first.amount,"20.50");
    assert.equal(first.merchant_reference,"CTP-"+first.payment_id);
    assert.equal(first.provider_reference,null);assert.equal(first.checkout_url,null);
    await rejects(()=>claim(a),"CT012");
    assert.equal(await count(a),1);
    const row=(await q("select status,metadata from public.payments where order_id=$1",[a])).rows[0];
    assert.equal(row.status,"pending");assert.equal(row.metadata.initialization_state,"claimed");
    await rejects(()=>q("insert into public.payments(order_id,provider,idempotency_key,amount,currency,status,metadata) values ($1,'monnify','duplicate-v1',20.50,'NGN','pending',jsonb_build_object('initialization_contract','v1'))",[a]),"23505");
  });
  await run("finalization is immutable and exact ready replay does not create another payment",async()=>{
    await as("service_role");
    await rejects(()=>finalize(first,"MNFY|123",url("MNFY|123"),"wrong"),"CT013");
    await rejects(()=>finalize(first,"MNFY|123","https://sandbox.sdk.monnify.com.evil/checkout/MNFY|123"),"CT013");
    const result=await finalize(first,"MNFY|123");
    assert.equal(result.payment_id,first.payment_id);
    assert.deepEqual(await finalize(first,"MNFY|123"),result);
    await rejects(()=>finalize(first,"MNFY|999"),"CT012");
    await rejects(()=>finalize(first,"MNFY|123",url("MNFY|123")+"?changed=1"),"CT013");
    await rejects(()=>finalize(first,"MNFY|123",url("MNFY|different")),"CT013");
    const ready=await claim(a);assert.equal(ready.disposition,"ready");assert.equal(ready.checkout_url,url("MNFY|123"));
    assert.equal(await count(a),1);
    assert.equal((await q("select status from public.orders where id=$1",[a])).rows[0].status,"pending");
  });
  await run("provider reference cannot be reused on another payment",async()=>{
    await as("service_role");second=await claim(b);
    await rejects(()=>finalize(second,"MNFY|123"),"23505");
    await rejects(()=>claim(b),"CT012");
    assert.equal(await count(b),1);
    const row=(await q("select provider_reference,metadata from public.payments where order_id=$1",[b])).rows[0];
    assert.equal(row.provider_reference,null);assert.equal(row.metadata.initialization_state,"claimed");
  });
  await run("expired checkout or terminal order/payment blocks replay and new attempt",async()=>{
    await owner();await q("update public.payments set metadata=metadata || jsonb_build_object('checkout_expires_at',now()-interval '1 second') where id=$1",[first.payment_id]);
    await as("service_role");await rejects(()=>claim(a),"CT012");await rejects(()=>finalize(first,"MNFY|123"),"CT012");
    await owner();await q("update public.payments set status='failed' where id=$1",[second.payment_id]);
    await as("service_role");await rejects(()=>claim(b),"CT012");await rejects(()=>finalize(second,"MNFY|456"),"CT012");
    await owner();await q("update public.orders set status='cancelled' where id=$1",[c]);
    await as("service_role");await rejects(()=>claim(c),"CT011");
    assert.equal(await count(c),0);
  });
  await run("legacy, inconsistent, unsupported-currency and oversized orders fail closed",async()=>{
    const legacy=await newOrder("pay-legacy"), legacyPayment=await newOrder("pay-legacy-row"), currency=await newOrder("pay-currency"), oversized=await newOrder("pay-oversized");
    await owner();
    await q("update public.order_items set product_snapshot=product_snapshot-'order_contract' where order_id=$1",[legacy]);
    await q("insert into public.payments(order_id,provider,idempotency_key,amount,currency,status) values ($1,'monnify','legacy-payment',20.50,'NGN','pending')",[legacyPayment]);
    await q("update public.orders set currency='USD' where id=$1",[currency]);
    await q("update public.orders set subtotal=1000000000000.00,total=1000000000000.00 where id=$1",[oversized]);
    await as("service_role");
    for(const id of [legacy,currency,oversized])await rejects(()=>claim(id),"CT011");
    await rejects(()=>claim(legacyPayment),"CT012");
    assert.equal(await count(legacy),0);assert.equal(await count(legacyPayment),1);
  });
  await run("late finalization after order state changes cannot rewrite payment",async()=>{
    const d=await newOrder("pay-state");
    await as("service_role");const attempt=await claim(d);
    await owner();await q("update public.orders set status='paid' where id=$1",[d]);
    await as("service_role");await rejects(()=>finalize(attempt,"MNFY|456"),"CT012");
    assert.equal(await count(d),1);
    assert.equal((await q("select provider_reference from public.payments where id=$1",[attempt.payment_id])).rows[0].provider_reference,null);
  });
}
