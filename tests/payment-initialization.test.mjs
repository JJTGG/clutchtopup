import assert from "node:assert/strict";
import {test} from "node:test";
import {checkoutUrl, monnifyEnvironment, parsePaymentOrder, providerAmount, validateMonnifyInitialization, PAYMENT_REVIEW_MESSAGE} from "../lib/payments/contract.ts";
import {executePaymentClaim} from "../lib/payments/initialize-contract.ts";
const id="53000000-0000-4000-8000-000000000001";
const claim={payment_id:id,disposition:"initialize",merchant_reference:"CTP-"+id,amount:"20.50",currency:"NGN",order_number:"CT-123456ABCDEF",provider_reference:null,checkout_url:null};
const ref="MNFY|123";
const url="https://sandbox.sdk.monnify.com/checkout/"+ref;
const result={providerReference:ref,checkoutUrl:url,status:"pending"};
const execute=deps=>executePaymentClaim(id,"fixture@example.invalid","sandbox",deps);
const fail=()=>{throw Error("unexpected call");};

test("only canonical environments and checkout reference-bound URLs are accepted",()=>{
  assert.equal(monnifyEnvironment("https://sandbox.monnify.com"),"sandbox");
  assert.equal(monnifyEnvironment("https://api.monnify.com"),"live");
  for(const base of ["https://sandbox.monnify.com.evil","https://sandbox.monnify.com/","http://sandbox.monnify.com"])assert.throws(()=>monnifyEnvironment(base));
  assert.equal(checkoutUrl(url,ref,"sandbox"),url);
  assert.equal(checkoutUrl(url.replace("|","%7C"),ref,"sandbox"),url.replace("|","%7C"));
  for(const bad of [
    "https://sandbox.sdk.monnify.com.evil/checkout/"+ref,
    "https://sandbox.sdk.monnify.com@evil/checkout/"+ref,
    "https://sdk.monnify.com/checkout/"+ref,
    url+"?next=https://evil",url+"#fragment",url.replace("123","456"),
    "javascript:alert(1)","https://sandbox.sdk.monnify.com:443/checkout/"+ref,
    url+"\n",
  ])assert.throws(()=>checkoutUrl(bad,ref,"sandbox"));
});
test("decimal input remains exact at provider boundary and rejects invalid amounts",()=>{
  for(const amount of ["0.01","20.50","999999999999.99"])assert.equal(providerAmount(amount).toFixed(2),amount);
  for(const amount of ["0.00","-1.00","1.000","01.00","1e2","NaN","1000000000000.00","20.50\n",20.5])assert.throws(()=>providerAmount(amount));
});
test("form rejects duplicate, malformed and file order IDs",()=>{
  let form=new FormData();form.set("orderId",id);assert.equal(parsePaymentOrder(form),id);
  form.append("orderId",id);assert.throws(()=>parsePaymentOrder(form));
  form=new FormData();form.set("orderId",id+"\n");assert.throws(()=>parsePaymentOrder(form));
  form.set("orderId",new Blob(["x"]),"x.txt");assert.throws(()=>parsePaymentOrder(form));
});
test("new claim calls provider once and validates saved response",async()=>{
  let calls=0;
  const got=await execute({claim:async()=>claim,initialize:async request=>{
    calls++;assert.equal(request.amount,"20.50");assert.equal(request.merchantReference,claim.merchant_reference);return result;
  },finalize:async(paymentId,merchant,reference,checkout)=>({payment_id:paymentId,provider_reference:reference,checkout_url:checkout})});
  assert.equal(calls,1);assert.deepEqual(got,result);
});
test("ready claim returns stored checkout without contacting provider",async()=>{
  assert.deepEqual(await execute({claim:async()=>({...claim,disposition:"ready",provider_reference:ref,checkout_url:url}),initialize:fail,finalize:fail}),result);
});
test("ambiguous claim or malformed response never starts second call",async()=>{
  for(const corrupted of [null,{...claim,disposition:"blocked"},{...claim,merchant_reference:"incorrect"},{...claim,amount:"bad"}]){
    await assert.rejects(()=>execute({claim:async()=>corrupted,initialize:fail,finalize:fail}),{message:PAYMENT_REVIEW_MESSAGE});
  }
  let calls=0;
  await assert.rejects(()=>execute({claim:async()=>claim,initialize:async()=>{calls++;throw Error("network timeout");},finalize:fail}),{message:PAYMENT_REVIEW_MESSAGE});
  assert.equal(calls,1);
  await assert.rejects(()=>execute({claim:async()=>{throw Error(PAYMENT_REVIEW_MESSAGE);},initialize:fail,finalize:fail}),{message:PAYMENT_REVIEW_MESSAGE});
});
test("unsafe provider result or lost finalization fails closed",async()=>{
  await assert.rejects(()=>execute({claim:async()=>claim,initialize:async()=>({...result,checkoutUrl:"https://evil.example"}),finalize:fail}),{message:PAYMENT_REVIEW_MESSAGE});
  await assert.rejects(()=>execute({claim:async()=>claim,initialize:async()=>result,finalize:async()=>{throw Error("lost DB response");}}),{message:PAYMENT_REVIEW_MESSAGE});
  await assert.rejects(()=>execute({claim:async()=>claim,initialize:async()=>result,finalize:async()=>({payment_id:id,provider_reference:"wrong",checkout_url:url})}),{message:PAYMENT_REVIEW_MESSAGE});
});

test("Monnify response must echo the exact merchant reference and matching checkout",()=>{
  const response={paymentReference:claim.merchant_reference,transactionReference:ref,checkoutUrl:url};
  assert.deepEqual(validateMonnifyInitialization(response,claim.merchant_reference,"sandbox"),result);
  for(const bad of [null,{...response,paymentReference:"other"},{...response,transactionReference:"different"},{...response,checkoutUrl:"https://evil.example"}]){
    assert.throws(()=>validateMonnifyInitialization(bad,claim.merchant_reference,"sandbox"));
  }
});
