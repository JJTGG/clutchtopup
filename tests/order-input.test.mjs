import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOrderForm, validateOrderInput } from "../lib/orders/input.ts";

const productId="30000000-0000-4000-8000-000000000001";
function form(overrides={}) {
  const data=new FormData();
  for(const [k,v] of Object.entries({productId,quantity:"2",idempotencyKey:"request_1",player:"00001",...overrides}))data.set(k,v);
  return data;
}
test("preserves identifiers and excludes framework metadata",()=>{
  const data=form({"$ACTION_ID_x":"framework"});
  const result=parseOrderForm(data);
  assert.equal(result.fulfillmentData.player,"00001");
  assert.deepEqual(Object.keys(result.fulfillmentData),["player"]);
  assert.equal(result.quantity,2);
});
test("rejects ambiguous duplicates and files",()=>{
  for(const key of ["quantity","player","productId","idempotencyKey"]){
    const data=form();data.append(key,"second");
    assert.throws(()=>parseOrderForm(data),/Invalid checkout form/);
  }
  const data=form();data.set("player",new Blob(["x"]),"x.txt");
  assert.throws(()=>parseOrderForm(data),/Invalid checkout form/);
});
test("rejects malformed, omitted and out-of-range quantities",()=>{
  for(const quantity of ["","0","-1","101","1.0","1e1","0x10","001","1\n"," 1 ","999999999999"]){
    assert.throws(()=>parseOrderForm(form({quantity})),/Invalid quantity/);
  }
  const data=form();data.delete("quantity");
  assert.throws(()=>parseOrderForm(data),/Invalid quantity/);
});
test("rejects unsafe keys, values and invalid product / request identifiers",()=>{
  for(const idempotencyKey of [""," ","a\n","a".repeat(129)])assert.throws(()=>parseOrderForm(form({idempotencyKey})),/Invalid request key/);
  assert.throws(()=>parseOrderForm(form({productId:"not-uuid"})),/Invalid product/);
  for(const key of ["__proto__","constructor","prototype","bad key","player\n"]){
    const data=form();data.set(key,"x");assert.throws(()=>parseOrderForm(data),/Invalid recipient/);
  }
  for(const player of ["a\n","é".repeat(513)])assert.throws(()=>parseOrderForm(form({player})),/Invalid recipient/);
  assert.throws(()=>validateOrderInput({productId,quantity:1,idempotencyKey:"k",fulfillmentData:{player:12}}),/Invalid recipient/);
});
