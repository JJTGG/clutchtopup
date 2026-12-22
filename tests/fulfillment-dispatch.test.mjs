import assert from "node:assert/strict";
import {test} from "node:test";
import {dispatchOnce,reconcileDispatch} from "../lib/fulfillment/dispatch-contract.ts";
const id="10000000-0000-4000-8000-000000000001",order="10000000-0000-4000-8000-000000000002",mapping="10000000-0000-4000-8000-000000000003";
const claim={dispatch_id:id,provider:"fixture",provider_product:"product",external_reference:"CTF-"+id,quantity:2,cost:"8.00",currency:"NGN",recipient:{player:"000123"},region:null};
const obs={providerReference:"supplier-1",externalReference:claim.external_reference,product:"product",quantity:2,delivered:2,cost:"8.00",currency:"NGN",status:"completed",recipient:{player:"000123"},region:null};
const fail=()=>{throw Error("Unexpected call");};
test("claim must precede external submission and only a pending result is allowed",async()=>{
 const calls=[];
 const store={claim:async()=>{calls.push("claim");return claim;},observe:async(_,source,v)=>{assert.equal(source,"submission");assert.deepEqual(v,obs);calls.push("persist");return "pending";},load:fail};
 const adapter={name:"fixture",submit:async c=>{assert.deepEqual(c,claim);calls.push("submit");return obs;},lookup:fail};
 assert.deepEqual(await dispatchOnce(order,mapping,"8.00",store,adapter),{dispatchId:id,state:"pending"});
 assert.deepEqual(calls,["claim","submit","persist"]);
 await assert.rejects(()=>dispatchOnce(order,mapping,"8.00",{...store,claim:fail},{...adapter,submit:fail}),/Unexpected call/);
 await assert.rejects(()=>dispatchOnce(order,mapping,"8.00",{...store,observe:async()=>"completed"},adapter),/Invalid submission state/);
});
test("ambiguous supplier response, wrong provider and malformed result cannot cause a second submission",async()=>{
 let sent=0;let claimed=false;
 const store={claim:async()=>{if(claimed)throw Error("already claimed");claimed=true;return claim;},observe:fail,load:fail};
 const adapter={name:"fixture",submit:async()=>{sent++;throw Error("lost response");},lookup:fail};
 await assert.rejects(()=>dispatchOnce(order,mapping,"8.00",store,adapter),/lost response/);
 await assert.rejects(()=>dispatchOnce(order,mapping,"8.00",store,adapter),/already claimed/);
 assert.equal(sent,1);
 await assert.rejects(()=>dispatchOnce(order,mapping,"8.00",{...store,claim:async()=>({...claim,provider:"different"})},{...adapter,submit:fail}),/Invalid dispatch claim/);
 await assert.rejects(()=>dispatchOnce(order,mapping,"8.00",{...store,claim:async()=>claim},{...adapter,submit:async()=>({...obs,cost:8})}),/Invalid supplier observation/);
});
test("recovery performs only read-only lookup by saved external identity; review is not retried",async()=>{
 const store={claim:fail,load:async()=>({...claim,state:"claimed"}),observe:async(_,source,v)=>{assert.equal(source,"lookup");assert.deepEqual(v,obs);return "completed";}};
 const adapter={name:"fixture",submit:fail,lookup:async ext=>{assert.equal(ext,claim.external_reference);return obs;}};
 assert.equal(await reconcileDispatch(id,store,adapter),"completed");
 assert.equal(await reconcileDispatch(id,{...store,load:async()=>({...claim,state:"review"})},{...adapter,lookup:fail}),"review");
 await assert.rejects(()=>reconcileDispatch(id,{...store,load:async()=>({...claim,external_reference:"other"})},{...adapter,lookup:fail}),/Invalid dispatch identity/);
});
