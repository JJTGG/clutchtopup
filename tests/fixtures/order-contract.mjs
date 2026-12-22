import assert from "node:assert/strict";

const user1="10000000-0000-4000-8000-000000000001";
const user2="10000000-0000-4000-8000-000000000002";
const game="20000000-0000-4000-8000-000000000001";
const product="30000000-0000-4000-8000-000000000001";
const provider="40000000-0000-4000-8000-000000000001";
const config={fields:[{key:"player",label:"Player",type:"text",required:true},{key:"server",label:"Server",type:"select",required:true,options:["A","B"]},{key:"number",label:"Number",type:"number",required:false}],regionRequired:true};
const recipient={player:"00001",server:"A",region:"NG"};
const rpc="select * from public.create_order_v1($1,$2,$3::jsonb,$4)";

export async function exerciseOrderContract(db, run = async(name, fn) => { await fn(); console.log("PASS",name); }) {
  const q=(sql,params=[])=>db.query(sql,params);
  const owner=()=>db.exec("RESET ROLE");
  async function asUser(id,role="authenticated"){
    await owner();
    await q("select set_config('request.jwt.claim.sub',$1,false)",[id??""]);
    await db.exec("SET ROLE "+role);
  }
  const order=async(key,data=recipient,quantity=2,productId=product)=>(await q(rpc,[productId,quantity,JSON.stringify(data),key])).rows[0];
  const counts=async()=>{
    await owner();
    return (await q("select (select count(*) from public.orders)::int as orders, (select count(*) from public.order_items)::int as items,(select count(*) from public.order_fulfillment_data)::int as recipient")).rows[0];
  };
  const rejects=async(fn,code)=>assert.rejects(fn,e=>e.code===code);
  await owner();
  await q("insert into auth.users(id) values ($1),($2)",[user1,user2]);
  await q("insert into public.games(id,name,slug) values ($1,'Synthetic','synthetic')",[game]);
  await q("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values ($1,$2,'Synthetic','synthetic',12.35,'NGN',$3::jsonb)",[product,game,JSON.stringify(config)]);
  await q("insert into public.catalog_providers(id,slug,name) values ($1,'synthetic','Synthetic')",[provider]);
  await q("insert into public.product_provider_mappings(product_id,provider_id,provider_product_id,currency,provider_cost) values ($1,$2,'synthetic','NGN',10)",[product,provider]);

  let first;
  await run("authenticated order creates exactly one header, item and recipient row",async()=>{
    await asUser(user1);
    first=await order("first");
    assert.equal(first.total,"24.70");assert.equal(first.order_status,"pending");assert.equal(first.currency,"NGN");
    assert.match(first.order_number,/^CT-[A-F0-9]{12}$/);
    assert.deepEqual(await counts(),{orders:1,items:1,recipient:1});
  });
  await run("exact replay after repricing and disabling catalog returns original order and current state",async()=>{
    await owner();
    await q("update public.products set price=99,is_active=false where id=$1",[product]);
    await q("update public.orders set status='paid' where id=$1",[first.order_id]);
    await asUser(user1);
    const replay=await order("first",{region:"NG",server:"A",player:"00001"});
    assert.equal(replay.order_id,first.order_id);assert.equal(replay.total,"24.70");assert.equal(replay.order_status,"paid");
    await rejects(()=>order("new"),"CT002");
    assert.deepEqual(await counts(),{orders:1,items:1,recipient:1});
    await q("update public.products set price=12.35,is_active=true where id=$1",[product]);
  });
  await run("same key rejects changed quantity, product or recipient",async()=>{
    await asUser(user1);
    await rejects(()=>order("first",recipient,3),"CT003");
    await rejects(()=>order("first",{...recipient,player:"different"}),"CT003");
    await rejects(()=>order("first",recipient,2,game),"CT003");
    assert.deepEqual(await counts(),{orders:1,items:1,recipient:1});
  });
  await run("other customer can use same key without accessing first order",async()=>{
    await asUser(user2);
    const other=await order("first");
    assert.notEqual(other.order_id,first.order_id);
    const visible=(await q("select id from public.orders")).rows;
    assert.ok(visible.some(r=>r.id===other.order_id));assert.ok(!visible.some(r=>r.id===first.order_id));
    assert.deepEqual(await counts(),{orders:2,items:2,recipient:2});
  });
  await run("old RPC, unauthenticated callers and direct writes denied",async()=>{
    await asUser(user1);
    await rejects(()=>q("select public.create_order_atomic($1,1,'{}'::jsonb,'old')",[product]),"42501");
    await rejects(()=>q("insert into public.orders(order_number,user_id,status,currency,subtotal,discount,total,idempotency_key) values ('invalid',$1,'paid','NGN',0,0,0,'direct')",[user1]),"42501");
    await asUser(null);await rejects(()=>order("no-user"),"CT004");
    await asUser(user1);await q("select set_config('request.jwt.claim.is_anonymous','true',false)");
    await rejects(()=>order("anonymous-session"),"CT004");
    await q("select set_config('request.jwt.claim.is_anonymous','false',false)");
    await asUser(null,"anon");await rejects(()=>order("anon"),"42501");
    await asUser(user1,"service_role");await rejects(()=>order("service"),"42501");
    assert.deepEqual(await counts(),{orders:2,items:2,recipient:2});
  });
  await run("malformed and undeclared fields, invalid numeric and quantity rejected",async()=>{
    await asUser(user1);
    for(const data of [null,[],{...recipient,player:true},{...recipient,player:" "},{...recipient,region:""},{...recipient,server:"X"},{...recipient,extra:"x"},{...recipient,player:"x".repeat(1025)},{...recipient,player:"abc\n"},{...recipient,number:"0x10"},{...recipient,number:"1e999"},{...recipient,number:"1.25"},{...recipient,number:"2 "}]){
      await rejects(()=>order("invalid",data),"CT001");
    }
    for(const qty of [0,101,-1,null])await rejects(()=>order("invalid",recipient,qty),"CT001");
    await rejects(()=>order(" invalid"),"CT001");
    await rejects(()=>order("invalid\n"),"CT001");
    assert.deepEqual(await counts(),{orders:2,items:2,recipient:2});
  });
  await run("inactive provider or unavailable mapping rejects creation",async()=>{
    await owner();await q("update public.catalog_providers set is_active=false where id=$1",[provider]);
    await asUser(user1);await rejects(()=>order("provider-off"),"CT002");
    await owner();await q("update public.catalog_providers set is_active=true where id=$1",[provider]);await q("update public.product_provider_mappings set available=false where product_id=$1",[product]);
    await asUser(user1);await rejects(()=>order("mapping-off"),"CT002");
    await owner();await q("update public.product_provider_mappings set available=true where product_id=$1",[product]);
    assert.deepEqual(await counts(),{orders:2,items:2,recipient:2});
  });
  await run("invalid catalog config and excessive total fail closed; exact decimal survives",async()=>{
    await owner();await q("update public.products set fulfillment_config='{}'::jsonb where id=$1",[product]);
    await asUser(user1);await rejects(()=>order("bad-config"),"CT002");
    await owner();await q("update public.products set fulfillment_config=$2::jsonb,currency='USD' where id=$1",[product,JSON.stringify(config)]);
    await asUser(user1);await rejects(()=>order("unsupported-currency"),"CT002");
    await owner();await q("update public.products set currency='NGN' where id=$1",[product]);
    await owner();await q("update public.products set fulfillment_config=$2::jsonb,price=999999999999.99 where id=$1",[product,JSON.stringify(config)]);
    await asUser(user1);await rejects(()=>order("overflow"),"CT002");
    const exact=await order("exact",recipient,1);assert.equal(exact.total,"999999999999.99");
    assert.deepEqual(await counts(),{orders:3,items:3,recipient:3});
    await q("update public.products set price=12.35 where id=$1",[product]);
  });
  await run("failure after header and item insert rolls back all writes",async()=>{
    await owner();
    await db.exec("create function private.test_failure() returns trigger language plpgsql as $$ begin raise exception using errcode='CT999', message='synthetic failure'; end; $$; create trigger test_failure before insert on public.order_fulfillment_data for each row execute function private.test_failure()");
    await asUser(user1);await rejects(()=>order("rollback"),"CT999");
    assert.deepEqual(await counts(),{orders:3,items:3,recipient:3});
    await db.exec("drop trigger test_failure on public.order_fulfillment_data; drop function private.test_failure()");
    await asUser(user1);
    const retry=await order("rollback");assert.equal(retry.total,"24.70");
    assert.deepEqual(await counts(),{orders:4,items:4,recipient:4});
  });
}
