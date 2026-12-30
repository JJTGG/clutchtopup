import test from "node:test";
import assert from "node:assert/strict";
import {parseAdminSearch,parseAdminOrder,evidenceLabel} from "../lib/orders/admin-inspection-contract.ts";
const id="a1000000-0000-4000-8000-000000000001",at="2026-12-30T10:00:00.123456Z";
const detail={id,order_number:"CT-123",created_at:at,currency:"NGN",total:"30.75",payment_state:"confirmed",delivery_state:"not_started",review_required:false,can_pay:false,items:[],transactions:[],payments:[],refunds:[],observations:[]};
test("admin inspection search is exact and cursor validated",()=>{
 assert.deepEqual(parseAdminSearch("CT-123",at,id),{p_order_number:"CT-123",p_before_at:at,p_before_id:id});
 assert.equal(parseAdminSearch("",undefined,undefined).p_order_number,null);
 for(const q of ["%"," CT-123","x".repeat(101),["CT-123"]])assert.throws(()=>parseAdminSearch(q,undefined,undefined));
 assert.throws(()=>parseAdminSearch(undefined,at,undefined));
});
test("admin projection strips unknown fields and rejects malformed financial records",()=>{
 const parsed=parseAdminOrder({...detail,metadata:{secret:"never return"},payments:[{id,provider:"monnify",status:"confirmed",amount:"30.75",currency:"NGN",created_at:at,checkout_url:"not returned"}]});
 assert.equal(parsed.payments[0].amount,"30.75");assert.equal(parsed.payments[0].checkout_url,undefined);assert.equal(parsed.metadata,undefined);
 assert.throws(()=>parseAdminOrder({...detail,can_pay:true}));
 assert.throws(()=>parseAdminOrder({...detail,payments:[{id,provider:"monnify",status:"confirmed",amount:30.75,currency:"NGN",created_at:at}]}));
 assert.throws(()=>parseAdminOrder({...detail,refunds:Array(27).fill({})}));
 assert.equal(evidenceLabel(parsed),"Payment evidence verified");
 assert.equal(evidenceLabel({...parsed,review_required:true}),"Review required");
 assert.equal(evidenceLabel({...parsed,payment_state:"unstarted",delivery_state:"waiting"}),"Payment not verified");
});
