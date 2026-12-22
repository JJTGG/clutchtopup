import assert from "node:assert/strict";
import {test} from "node:test";
import {createHmac} from "node:crypto";
import {parseCollectionWebhook,parseProviderJson,parseVerification,exactAmount,processPaymentVerification} from "../lib/payments/verification-contract.ts";

const secret="synthetic-only";
const body=Buffer.from(JSON.stringify({eventType:"SUCCESSFUL_TRANSACTION",eventData:{transactionReference:"MNFY|123",paymentReference:"CTP-123",amountPaid:0.01,customer:{email:"ignored@example.invalid"}}}));
const signature=raw=>createHmac("sha512",secret).update(raw).digest("hex");
test("signed raw bytes accepted; missing, invalid, mutated and oversized bodies rejected",()=>{
  const event=parseCollectionWebhook(body,signature(body),secret);
  assert.deepEqual(Object.keys(event).sort(),["digest","merchantReference","providerReference"]);
  assert.equal(event.providerReference,"MNFY|123");
  for(const bad of [null,"x","0".repeat(128),signature(body)+"\n"])assert.throws(()=>parseCollectionWebhook(body,bad,secret));
  const changed=Buffer.concat([body,Buffer.from(" ")]);
  assert.throws(()=>parseCollectionWebhook(changed,signature(body),secret));
  const huge=Buffer.alloc(65537);assert.throws(()=>parseCollectionWebhook(huge,signature(huge),secret));
});
test("unrelated signed event ignored and missing collection references rejected",()=>{
  const unrelated=Buffer.from('{"eventType":"SUCCESSFUL_DISBURSEMENT"}');
  assert.equal(parseCollectionWebhook(unrelated,signature(unrelated),secret),null);
  const malformed=Buffer.from('{"eventType":"SUCCESSFUL_TRANSACTION","eventData":{}}');
  assert.throws(()=>parseCollectionWebhook(malformed,signature(malformed),secret));
});
test("provider numeric token stays exact; malformed money and missing currency fail closed",()=>{
  const parse=amount=>parseVerification(parseProviderJson('{"transactionReference":"MNFY|123","paymentReference":"CTP-123","paymentStatus":"PAID","currencyCode":"NGN","amountPaid":'+amount+'}'));
  assert.equal(parse("20.50").amount,"20.50");
  assert.equal(parse('"20.5"').amount,"20.50");
  assert.equal(parse("9999999999999999.99").amount,"9999999999999999.99");
  for(const amount of ["20.500000000000001","1e2","-1","null",'"NaN"','"20.50\n"'])assert.throws(()=>parse(amount));
  assert.throws(()=>parseVerification({transactionReference:"MNFY|123",paymentReference:"CTP-123",paymentStatus:"PAID",amountPaid:"20.50"}));
  assert.throws(()=>exactAmount(20.50));
});
test("durable enqueue precedes verification and no provider calls after terminal event",async()=>{
  const event={...parseCollectionWebhook(body,signature(body),secret),source:"webhook"};
  let calls=[];
  const verified={providerReference:"MNFY|123",merchantReference:"CTP-123",providerStatus:"PAID",amount:"20.50",currency:"NGN"};
  const deps={enqueue:async()=>{calls.push("enqueue");return {event_id:"event",event_state:"pending"};},verify:async()=>{calls.push("verify");return verified;},reconcile:async(id,v)=>{calls.push("reconcile");assert.deepEqual(v,verified);return {event_state:"confirmed",reason:"exact"};}};
  assert.equal(await processPaymentVerification(event,deps),"confirmed");assert.deepEqual(calls,["enqueue","verify","reconcile"]);
  const fail=()=>{throw Error("unexpected call");};
  assert.equal(await processPaymentVerification(event,{enqueue:async()=>({event_id:"event",event_state:"review"}),verify:fail,reconcile:fail}),"review");
  await assert.rejects(()=>processPaymentVerification(event,{enqueue:async()=>{throw Error("DB unavailable");},verify:fail,reconcile:fail}));
  await assert.rejects(()=>processPaymentVerification(event,{...deps,verify:async()=>{throw Error("timeout");},reconcile:fail}));
});
