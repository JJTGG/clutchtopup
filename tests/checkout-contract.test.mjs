import assert from "node:assert/strict";
import {test} from "node:test";
import {checkoutPrice,checkoutReturn,quoteTotal} from "../lib/orders/checkout-contract.ts";
import {parseFulfillmentConfig} from "../lib/fulfillment/config.ts";
const url="/checkout/10000000-0000-4000-8000-000000000001";
test("login return is limited to a local checkout UUID",()=>{
 assert.equal(checkoutReturn(url),url);
 for(const value of ["//evil.invalid","https://evil.invalid","/admin","/checkout/../admin",url+"?x=1",url+"\n",[url],null])assert.equal(checkoutReturn(value),"/account");
});
test("checkout uses exact integer cents and refuses unsupported totals",()=>{
 assert.equal(checkoutPrice(12.35,"NGN"),"12.35");assert.equal(quoteTotal("0.10",3),"0.30");
 assert.equal(quoteTotal("999999999999.99",1),"999999999999.99");
 for(const val of ["1e2","0.001","-1","0","1000000000000.00",Infinity])assert.throws(()=>checkoutPrice(val,"NGN"));
 assert.throws(()=>checkoutPrice("1.00","USD"));assert.throws(()=>quoteTotal("999999999999.99",2));assert.throws(()=>quoteTotal("1.00",101));
});
test("malformed or reserved catalog fields and unusable options are not rendered",()=>{
 const f={key:"player",label:"Player",type:"text",required:true};
 for(const fields of [[f,f],[{...f,key:"constructor"}],[{...f,key:"region"}],[{...f,type:"select",options:[]}],[{...f,type:"select",options:["A","A"]}]])
  assert.throws(()=>parseFulfillmentConfig({fields,regionRequired:false}));
 assert.deepEqual(parseFulfillmentConfig({fields:[f],regionRequired:false}).fields,[f]);
});
