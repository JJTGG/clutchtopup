import assert from "node:assert/strict";
import {test} from "node:test";
import {parseDetail,parseCursor,parseAck,statusLabel,money,parseCase} from "../lib/orders/lifecycle-contract.ts";
const id="10000000-0000-4000-8000-000000000001",at="2026-12-22T12:00:00.123456+00:00";
const detail={id,order_number:"CT-123456789ABC",created_at:at,currency:"NGN",total:"9999999999999999.99",payment_state:"unstarted",delivery_state:"waiting",review_required:false,can_pay:true,items:[],transactions:[]};
test("exact money and timestamp cursor preserve precision",()=>{
 assert.equal(money("NGN",detail.total),"NGN 9,999,999,999,999,999.99");
 assert.deepEqual(parseCursor(at,id),{p_before_at:at,p_before_id:id});
 for(const [a,b] of [[at,undefined],[[at],id],["bad",id],[at,[id]]])assert.throws(()=>parseCursor(a,b));
});
test("customer projection strips secrets and fails closed for payment review",()=>{
 const v=parseDetail({...detail,provider_reference:"secret",recipient:{player:"secret"},review_required:true});
 assert.equal(v.can_pay,false);assert.equal(statusLabel(v),"Needs attention");assert.equal("provider_reference" in v,false);
 assert.equal(parseDetail({...detail,payment_state:"verification_pending"}).can_pay,false);
 assert.throws(()=>parseDetail({...detail,total:1.01}));
 assert.throws(()=>parseDetail({...detail,delivery_state:"unexpected"}));
});
test("only proven payment and delivery are presented as delivered",()=>{
 assert.equal(statusLabel({...detail,payment_state:"confirmed",delivery_state:"delivered"}),"Delivered");
 assert.notEqual(statusLabel({...detail,delivery_state:"delivered"}),"Delivered");
 assert.notEqual(statusLabel({...detail,payment_state:"confirmed",delivery_state:"delivered",review_required:true}),"Delivered");
});
test("acknowledgement only accepts bounded exact revision and rejects duplicate fields",()=>{
 const form=new FormData();for(const [k,v] of Object.entries({kind:"dispatch",id,state:"review",at}))form.append(k,v);
 assert.deepEqual(parseAck(form),{p_kind:"dispatch",p_case_id:id,p_state:"review",p_observed_at:at});
 form.append("id",id);assert.throws(()=>parseAck(form));
 assert.throws(()=>parseCase({case_id:id,state:"review",updated_at:at,order_number:null,provider_reference:null,reason:"unknown",acknowledged:"true"}));
});

test("contradictory states have the same conservative status in history and detail",()=>{
 for(const o of [
  {...detail,delivery_state:"delivered"},
  {...detail,delivery_state:"processing"},
  {...detail,payment_state:"confirmed",delivery_state:"waiting"}
 ])assert.equal(statusLabel(o),"Needs attention");
 assert.equal(statusLabel({...detail,payment_state:"confirmed",delivery_state:"not_started"}),"Payment confirmed — awaiting delivery");
});
