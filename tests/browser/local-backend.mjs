// Loopback-only synthetic Supabase HTTP shim, backed by disposable PGlite.
// Not an authentication emulator or production server. Never use real credentials.
import {createServer} from "node:http";
import {createHmac} from "node:crypto";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
const db=new PGlite();
const port=49101;
const ids={buyer:"a1000000-0000-4000-8000-000000000001",other:"a1000000-0000-4000-8000-000000000002",admin:"a1000000-0000-4000-8000-000000000003",game:"a2000000-0000-4000-8000-000000000001",product:"a3000000-0000-4000-8000-000000000001",provider:"a4000000-0000-4000-8000-000000000001"};
const q=(s,p=[])=>db.query(s,p);
for(const f of ["order","payment","confirmation","fulfillment","operations"])await db.exec(await readFile(new URL("../fixtures/"+f+"-schema.sql",import.meta.url),"utf8"));
for(const f of ["001_order_creation_v1","002_payment_initialization_v1","003_payment_confirmation_v1","004_fulfillment_integrity_v1","005_order_operations_v1","006_storefront_integration_v1","007_admin_order_inspection_v1"])await db.exec(await readFile(new URL("../../db/candidates/"+f+".sql",import.meta.url),"utf8"));
const user=(id,email)=>({id,aud:"authenticated",role:"authenticated",email,email_confirmed_at:"2026-01-01T00:00:00Z",created_at:"2026-01-01T00:00:00Z",app_metadata:{provider:"email",providers:["email"]},user_metadata:{},is_anonymous:false});
const actors=Object.fromEntries(["buyer","other","admin"].map(name=>[name,user(ids[name],name+"@example.invalid")]));
for(const u of Object.values(actors))await q("insert into auth.users(id) values($1)",[u.id]);
await q("insert into public.roles(name) values('admin')");
await q("insert into public.user_roles(user_id,role_id) select $1,id from public.roles where name='admin'",[ids.admin]);
const game={id:ids.game,name:"Synthetic game",slug:"synthetic",description:"Local fixture",image_url:null,is_active:true};
const config={fields:[{key:"player",label:"Player ID",type:"number",required:true}],regionRequired:false};
const product={id:ids.product,name:"Synthetic top-up",slug:"synthetic-topup",description:"Local fixture",price:10.25,currency:"NGN",fulfillment_config:config,games:game,is_active:true};
await q("insert into public.games(id,name,slug) values($1,$2,$3)",[game.id,game.name,game.slug]);
await q("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values($1,$2,$3,$4,10.25,'NGN',$5)",[product.id,game.id,product.name,product.slug,JSON.stringify(config)]);
const unmapped={...product,id:"a3000000-0000-4000-8000-000000000002",name:"Unmapped fixture product",slug:"unmapped-fixture"};
await q("insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config) values($1,$2,$3,$4,10.25,'NGN',$5)",[unmapped.id,game.id,unmapped.name,unmapped.slug,JSON.stringify(config)]);
await q("insert into public.catalog_providers(id,slug,name) values($1,'test','Fixture')",[ids.provider]);
await q("insert into public.product_provider_mappings(product_id,provider_id,provider_product_id,currency,provider_cost) values($1,$2,'fixture','NGN',1)",[ids.product,ids.provider]);
const issued=new Map();
function issue(u){
 const now=Math.floor(Date.now()/1000),part=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
 const body=part({alg:"HS256",typ:"JWT"})+"."+part({sub:u.id,aud:"authenticated",role:"authenticated",exp:now+3600,iat:now,is_anonymous:false,email:u.email});
 const access_token=body+"."+createHmac("sha256","local-fixture-only").update(body).digest("base64url");
 issued.set(access_token,u);
 return {access_token,token_type:"bearer",expires_in:3600,expires_at:now+3600,refresh_token:"local-refresh-"+u.id,user:u};
}
function json(res,status,data){res.writeHead(status,{"content-type":"application/json"});res.end(JSON.stringify(data));}
async function body(req){let data="";for await(const chunk of req){data+=chunk;if(data.length>65536)throw Error("body too large");}return data?JSON.parse(data):{};}
const rpc={
 catalog_sellable_v1:["select * from public.catalog_sellable_v1($1)",["p_product_ids"]],
 create_order_v1:["select * from public.create_order_v1($1,$2,$3,$4)",["p_product_id","p_quantity","p_fulfillment_data","p_idempotency_key"]],
 customer_order_v1:["select public.customer_order_v1($1) v",["p_order_number"],true],
 customer_orders_v1:["select * from public.customer_orders_v1($1,$2)",["p_before_at","p_before_id"]],
 admin_orders_v1:["select * from public.admin_orders_v1($1,$2,$3)",["p_order_number","p_before_at","p_before_id"]],
 admin_order_v1:["select public.admin_order_v1($1) v",["p_order_number"],true],
 operations_queue_v1:["select * from public.operations_queue_v1($1,$2,$3)",["p_kind","p_before_at","p_before_id"]],
 acknowledge_operation_v1:["select public.acknowledge_operation_v1($1,$2,$3,$4) v",["p_kind","p_case_id","p_state","p_observed_at"],true],
};
let queue=Promise.resolve();
let catalogueMode="normal";
let accountMode="normal";
let operationsMode="normal";
const server=createServer((req,res)=>{
 queue=queue.catch(()=>{}).then(async()=>{
  const url=new URL(req.url,"http://127.0.0.1:"+port),path=url.pathname,token=req.headers.authorization?.replace(/^Bearer /,""),actor=issued.get(token);
  try{
   if(path==="/auth/v1/token"&&req.method==="POST"){
    const v=await body(req),u=Object.values(actors).find(x=>x.email===v.email);
    return u&&v.password==="fixture-password"?json(res,200,issue(u)):json(res,400,{code:"invalid_credentials",msg:"Invalid login"});
   }
   if(path==="/auth/v1/user")return actor?json(res,200,actor):json(res,401,{code:"bad_jwt",msg:"No fixture session"});
   if(path==="/auth/v1/logout"){
    if(accountMode==="logout_error")return json(res,400,{code:"fixture_error",msg:"Synthetic sign-out failure"});
    return json(res,200,{});
   }
   if(path==="/fixture/account-mode"&&req.method==="POST"){
    const v=await body(req);
    if(!["normal","history_error","logout_error"].includes(v.mode))return json(res,400,{message:"Invalid fixture mode"});
    accountMode=v.mode;
    return json(res,200,{mode:accountMode});
   }
   // Synthetic unmatched payment event, never a confirmed payment or dispatch.
   if(path==="/fixture/operations-mode"&&req.method==="POST"){
    const v=await body(req);
    if(!["normal","payment_error","seed"].includes(v.mode))return json(res,400,{message:"Invalid fixture mode"});
    if(v.mode==="seed"){
     await q("insert into public.payment_verification_inbox_v1(id,source,dedupe_key,transaction_reference,merchant_reference,state) values($1,'webhook',$2,'fixture-reference','fixture-unmatched','pending') on conflict(id) do nothing",["a5000000-0000-4000-8000-000000000001","a".repeat(64)]);
     operationsMode="normal";
    }else operationsMode=v.mode;
    return json(res,200,{mode:operationsMode});
   }
   // Exercise a fully synthetic confirmation using only local SQL contracts.
   if(path==="/fixture/confirm-buyer-order"&&req.method==="POST"){
    const {rows}=await q("select id from public.orders where user_id=$1 and total=30.75 and status='pending'",[ids.buyer]);
    if(rows.length!==1)return json(res,409,{message:"Expected exactly one pending synthetic order"});
    await db.exec("SET ROLE service_role");
    const claim=(await q("select * from public.claim_payment_v1($1,$2)",[rows[0].id,ids.buyer])).rows[0];
    const ref="MNFY|synthetic-inspection";
    const event=(await q("select * from public.enqueue_payment_verification_v1('reconciliation',$1,$2,$3)",["b".repeat(64),ref,claim.merchant_reference])).rows[0];
    const observed=(await q("select * from public.reconcile_payment_v1($1,$2,$3,'PAID','30.75','NGN')",[event.event_id,ref,claim.merchant_reference])).rows[0];
    return json(res,200,observed);
   }
   // Test-only switch for verifying empty and unavailable catalogues; the
   // server is loopback-only and all records are synthetic.
   if(path==="/fixture/catalogue-mode"&&req.method==="POST"){
    const v=await body(req);
    if(!["normal","empty","error","artwork"].includes(v.mode))return json(res,400,{message:"Invalid fixture mode"});
    catalogueMode=v.mode;
    return json(res,200,{mode:catalogueMode});
   }
   if(path==="/rest/v1/games"){
    if(catalogueMode==="error")return json(res,503,{message:"Synthetic catalogue unavailable"});
    if(catalogueMode==="empty")return url.searchParams.has("slug")?json(res,406,{code:"PGRST116",message:"No game"}):json(res,200,[]);
    if(catalogueMode==="artwork"&&!url.searchParams.has("slug")){
      const sample=(n,name,image_url)=>({...game,id:`fixture-artwork-${n}`,slug:`artwork-${n}`,name,image_url});
      return json(res,200,[game,
        sample(1,"Fixture artwork","https://catalogue.example.invalid/ok.png"),
        sample(2,"Fixture missing artwork","https://catalogue.example.invalid/missing.png"),
        sample(3,"Fixture invalid artwork","javascript:alert(1)"),
        sample(4,"Fixture long name "+"Catalogues".repeat(12),null)]);
    }
    return json(res,200,url.searchParams.has("slug")?game:[game]);
   }
   if(path==="/rest/v1/products"){
    const products=[product,unmapped];
    if(url.searchParams.has("id")){
      const match=products.find(p=>url.searchParams.get("id")==="eq."+p.id);
      return match?json(res,200,match):json(res,406,{code:"PGRST116",message:"No product"});
    }
    return json(res,200,products);
   }
   if(req.method==="GET"&&path==="/rest/v1/catalog_providers"&&token==="synthetic-local-service"){
    return json(res,200,[{id:ids.provider,slug:"test",name:"Fixture",is_active:true}]);
   }
   if(req.method==="GET"&&path==="/rest/v1/product_provider_mappings"&&actor?.id===ids.admin){
    return json(res,200,[{id:"a5000000-0000-4000-8000-000000000001",product_id:ids.product,provider_product_id:"fixture",available:true,catalog_providers:{name:"Fixture",slug:"test"}}]);
   }
   if(path==="/rest/v1/user_roles"&&token==="synthetic-local-service"){
    return json(res,200,url.searchParams.get("user_id")==="eq."+ids.admin?[{roles:{name:"admin"}}]:[]);
   }
   if(path.startsWith("/rest/v1/rpc/")&&req.method==="POST"){
    const name=path.slice("/rest/v1/rpc/".length),def=Object.hasOwn(rpc,name)?rpc[name]:null;
    if(!def)return json(res,404,{code:"PGRST202",message:"Unknown fixture RPC"});
    if(name==="customer_orders_v1"&&accountMode==="history_error")return json(res,503,{message:"Synthetic history unavailable"});
    const v=await body(req);
    if(name==="operations_queue_v1"&&v.p_kind==="payment_event"&&operationsMode==="payment_error")return json(res,503,{message:"Synthetic review queue unavailable"});
    await db.exec("RESET ROLE");
    await q("select set_config('request.jwt.claim.sub',$1,false)",[actor?.id??""]);
    await db.exec(actor?"SET ROLE authenticated":"SET ROLE anon");
    const rows=(await q(def[0],def[1].map(k=>v[k]))).rows;
    return json(res,200,def[2]?rows[0].v:rows);
   }
   // Fixture inspection only: synthetic, loopback and not used by app.
   if(path==="/fixture/counts"){await db.exec("RESET ROLE");return json(res,200,(await q("select (select count(*) from public.orders)::int orders,(select count(*) from public.payments)::int payments,(select count(*) from public.fulfillment_dispatch_v1)::int dispatches")).rows[0]);}
   return json(res,404,{code:"fixture_unimplemented",message:"Not implemented in local shim"});
  }catch(e){return json(res,e.code==="42501"?403:400,{code:e.code??"fixture_error",message:"Fixture request rejected"});}
  finally{await db.exec("RESET ROLE");}
 });
});
server.listen(port,"127.0.0.1",()=>console.log("FIXTURE READY "+port));
for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>server.close(async()=>{await db.close();process.exit(0);}));
