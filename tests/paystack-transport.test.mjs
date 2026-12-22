import assert from "node:assert/strict";
import {test} from "node:test";
import {createHmac} from "node:crypto";
import {createPaystackTestTransport,toKobo,parsePaystackJson,parsePaystackVerification} from "../lib/payments/providers/paystack-http.ts";
import {parsePaystackTestWebhook} from "../lib/payments/providers/paystack-webhook.ts";

const ref="CTPS-53000000-0000-4000-8000-000000000001";
const secret="sk_test_fixture", email="fixture@example.invalid", amount="100.00";
const body={id:123,domain:"test",reference:ref,amount:10000,currency:"NGN",status:"abandoned"};
const response=data=>Response.json({status:true,data});
const deny=()=>{throw Error("unexpected network call");};

test("Paystack uses exact kobo and rejects malformed or rounded input",()=>{
  for(const [value,cents] of [["0.01",1],["20.50",2050],["100.00",10000],["999999999999.99",99999999999999]])assert.equal(toKobo(value),cents);
  for(const bad of ["0.00","-1.00","1.005","01.00","1e2","1000000000000.00","1.00\n",1])assert.throws(()=>toKobo(bad));
  for(const raw of ['{"amount":10000.0000000000001}','{"amount":1e4}','{"amount":9007199254740993}','{"id":1.5}'])assert.throws(()=>parsePaystackJson(raw));
});

test("Paystack test checkout and independent verification use exact reference, no redirects or live keys",async()=>{
  const calls=[];
  const p=createPaystackTestTransport(secret,async(url,opts)=>{
    calls.push(url);
    assert.equal(new URL(url).origin,"https://api.paystack.co");
    assert.equal(opts.headers.Authorization,"Bearer "+secret);
    assert.equal(opts.redirect,"error");
    assert.equal(opts.cache,"no-store");assert.ok(opts.signal instanceof AbortSignal);
    if(url.endsWith("/initialize")){
      assert.equal(opts.method,"POST");
      assert.deepEqual(JSON.parse(opts.body),{email,amount:10000,currency:"NGN",reference:ref,callback_url:"https://example.invalid"});
      return response({reference:ref,authorization_url:"https://checkout.paystack.com/fixture123",access_code:"fixture123"});
    }
    assert.equal(opts.method,"GET");assert.equal(url,"https://api.paystack.co/transaction/verify/"+ref);
    return response(body);
  });
  p.requireConfig();
  assert.deepEqual(await p.initialize(ref,amount,email),{reference:ref,checkoutUrl:"https://checkout.paystack.com/fixture123",status:"pending"});
  assert.deepEqual(await p.verify(ref,amount),{reference:ref,transactionId:"123",domain:"test",status:"abandoned",amount,currency:"NGN"});
  assert.equal(calls.length,2);
});

test("live or missing secrets and unsafe references are rejected before any request",async()=>{
  for(const key of [undefined,"sk_live_fixture","rk_test_fixture","pk_test_fixture","sk_test_","sk_test_fixture\n"]){
    const p=createPaystackTestTransport(key,deny);
    await assert.rejects(()=>p.initialize(ref,amount,email),/test secret/);
    await assert.rejects(()=>p.verify(ref,amount),/test secret/);
  }
  const p=createPaystackTestTransport(secret,deny);
  for(const reference of [ref+"\n",ref+"/other","other"]){
    await assert.rejects(()=>p.verify(reference,amount),/Invalid test reference/);
    await assert.rejects(()=>p.initialize(reference,amount,email),/Invalid test checkout/);
  }
  await assert.rejects(()=>p.initialize(ref,"1.001",email),/Invalid NGN/);
});

test("Paystack verification rejects live domain, wrong identity, amount and unsupported states",()=>{
  for(const bad of [{domain:"live"},{reference:ref+"x"},{currency:"USD"},{amount:9999},{amount:10001},{amount:"10000"},{id:0},{status:"succeeded"}]){
    assert.throws(()=>parsePaystackVerification({...body,...bad},ref,amount),/Invalid Paystack verification/);
  }
  for(const status of ["failed","abandoned","ongoing","pending","processing","queued","reversed","success"]){
    assert.equal(parsePaystackVerification({...body,status},ref,amount).status,status);
  }
});

test("ambiguous initialization, hostile checkout URL and provider errors never cause retries",async()=>{
  for(const mode of ["timeout","wrong-ref","wrong-url","wrong-code","redirect","declined"]){
    let calls=0;
    const p=createPaystackTestTransport(secret,async()=>{
      calls++;
      if(mode==="timeout")throw Error("timeout");
      if(mode==="redirect")return new Response("",{status:302,headers:{location:"https://evil.invalid"}});
      if(mode==="declined")return Response.json({status:false});
      return response({reference:mode==="wrong-ref"?"other":ref,access_code:"code",authorization_url:mode==="wrong-url"?"https://checkout.paystack.com.evil.invalid/code":mode==="wrong-code"?"https://checkout.paystack.com/other":"https://checkout.paystack.com/code"});
    });
    await assert.rejects(()=>p.initialize(ref,amount,email));assert.equal(calls,1);
  }
});

const key={id:"whk_fixture",secret:"whsec_fixture"}, next={id:"whk_next",secret:"whsec_next"}, now=1760270400;
const payload=(overrides={},event="charge.success")=>Buffer.from(JSON.stringify({event,data:{...body,status:"success",...overrides}}));
const sign=(raw,t=now,k=key)=>createHmac("sha512",k.secret).update(t+".").update(raw).digest("hex");
const header=(raw,t=now,k=key)=>"t="+t+",v1="+k.id+":"+sign(raw,t,k);

test("timestamped webhook uses raw bytes, test domain and stable dedupe identity across retries and rotation",()=>{
  const raw=payload(), a=parsePaystackTestWebhook(raw,header(raw),[key],now);
  const b=parsePaystackTestWebhook(raw,header(raw,now+1,next)+",v1="+key.id+":"+sign(raw,now+1,key),[key,next],now+1);
  assert.equal(a.reference,ref);assert.equal(a.transactionId,"123");assert.equal(a.dedupeKey,b.dedupeKey);
  assert.equal(parsePaystackTestWebhook(payload({},"charge.failed"),header(payload({},"charge.failed")),[key],now),null);
});

test("webhook rejects tampering, replay outside window, wrong key, duplicates, malformed and live events",()=>{
  const raw=payload();
  for(const h of [null,header(raw,now-301),header(raw,now+301),header(raw)+",t="+now,header(raw)+",v1="+key.id+":"+sign(raw),header(raw,now,next),"t="+now+",v1="+key.id+":abcd","t="+now+",v1="+next.id+":"+sign(raw)]){
    assert.throws(()=>parsePaystackTestWebhook(raw,h,[key],now));
  }
  assert.throws(()=>parsePaystackTestWebhook(Buffer.concat([raw,Buffer.from(" ")]),header(raw),[key],now));
  for(const d of [{domain:"live"},{status:"pending"},{currency:"USD"},{reference:"other"},{amount:0},{id:-1}]){
    const raw=payload(d);assert.throws(()=>parsePaystackTestWebhook(raw,header(raw),[key],now));
  }
  assert.throws(()=>parsePaystackTestWebhook(raw,header(raw),[],now));
});
