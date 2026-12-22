import assert from "node:assert/strict";
import {test} from "node:test";
import {createMonnifyTransport} from "../lib/payments/providers/monnify-http.ts";

const config={baseUrl:"https://sandbox.monnify.com",apiKey:"fixture-key",secretKey:"fixture-secret",contractCode:"fixture-contract",appUrl:"https://example.invalid"};
const id="53000000-0000-4000-8000-000000000001", merchant="CTP-"+id, reference="MNFY|123";
const input={orderId:id,orderNumber:"CT-123456ABCDEF",amount:"100.00",currency:"NGN",merchantReference:merchant,customerEmail:"fixture@example.invalid"};
const success=(body)=>new Response(JSON.stringify({requestSuccessful:true,responseBody:body}),{status:200});
const token=()=>success({accessToken:"fixture-token"});
const fail=()=>{throw new Error("unexpected network call");};

test("sandbox transport authenticates, initializes and independently queries both identities",async()=>{
  const calls=[];
  const provider=createMonnifyTransport(config,async(url,opts)=>{
    calls.push([url,opts]);
    assert.equal(new URL(url).origin,config.baseUrl);
    assert.equal(opts.redirect,"error");
    assert.equal(opts.cache,"no-store");
    assert.ok(opts.signal instanceof AbortSignal);
    if(url.endsWith("/auth/login")){
      assert.equal(opts.method,"POST");
      assert.equal(opts.headers.Authorization,"Basic "+Buffer.from("fixture-key:fixture-secret").toString("base64"));
      return token();
    }
    assert.equal(opts.headers.Authorization,"Bearer fixture-token");
    if(url.endsWith("/init-transaction")){
      assert.equal(opts.method,"POST");
      const body=JSON.parse(opts.body);
      assert.equal(body.paymentReference,merchant);
      assert.equal(body.amount,100);
      assert.equal(body.contractCode,"fixture-contract");
      assert.equal(body.redirectUrl,"https://example.invalid/orders/CT-123456ABCDEF");
      return success({paymentReference:merchant,transactionReference:reference,checkoutUrl:"https://sandbox.sdk.monnify.com/checkout/"+reference});
    }
    assert.equal(opts.method,"GET");
    assert.match(url,/\/api\/v2\/merchant\/transactions\/query\?/);
    return new Response('{"requestSuccessful":true,"responseBody":{"transactionReference":"MNFY|123","paymentReference":"'+merchant+'","currencyCode":"NGN","paymentStatus":"PENDING","amountPaid":0.00}}');
  });
  await provider.authenticate();
  const init=await provider.provider.initialize(input);
  assert.equal(init.providerReference,reference);
  assert.deepEqual(await provider.verifyByMerchant(merchant),await provider.provider.verify(reference));
  assert.equal(calls.filter(([url])=>url.endsWith("/init-transaction")).length,1);
  assert.equal(calls.filter(([url])=>url.includes("paymentReference="+merchant)).length,1);
  assert.equal(calls.filter(([url])=>url.includes("transactionReference=MNFY%7C123")).length,1);
});

test("no network call for production, malformed origin, missing credentials or invalid inputs",async()=>{
  for(const cfg of [{...config,baseUrl:"https://api.monnify.com"},{...config,baseUrl:"https://sandbox.monnify.com.evil"},{...config,secretKey:""},{...config,appUrl:"https://example.invalid/unsafe"}]){
    const transport=createMonnifyTransport(cfg,fail);
    await assert.rejects(()=>transport.authenticate(),/disabled|invalid|configured/);
    await assert.rejects(()=>transport.provider.initialize(input),/disabled|invalid|configured/);
    await assert.rejects(()=>transport.provider.verify(reference),/disabled|invalid|configured/);
  }
  const transport=createMonnifyTransport(config,fail);
  await assert.rejects(()=>transport.verifyByMerchant("bad"),/Invalid merchant/);
  await assert.rejects(()=>transport.provider.verify("bad?ref"),/Invalid verification/);
  await assert.rejects(()=>transport.provider.verify(reference+"\n"),/Invalid verification/);
  await assert.rejects(()=>transport.verifyByMerchant(merchant+"\n"),/Invalid merchant/);
  await assert.rejects(()=>transport.provider.initialize({...input,orderNumber:input.orderNumber+"\n"}),/Invalid Monnify/);
  await assert.rejects(()=>transport.provider.initialize({...input,currency:"USD"}),/Invalid Monnify/);
});

test("lost initialization, invalid checkout and declined authentication are not retried",async()=>{
  for(const mode of ["timeout","unsafe","denied"]){
    let auth=0, init=0;
    const transport=createMonnifyTransport(config,async(url)=>{
      if(url.endsWith("/auth/login")){auth++;return mode==="denied"?new Response("{}",{status:401}):token();}
      init++;
      if(mode==="timeout")throw Error("timeout");
      return success({paymentReference:merchant,transactionReference:reference,checkoutUrl:"https://evil.invalid/checkout/"+reference});
    });
    await assert.rejects(()=>transport.provider.initialize(input));
    assert.equal(auth,1);assert.equal(init,mode==="denied"?0:1);
  }
});
