import test from "node:test";
import assert from "node:assert/strict";
import {purchaseView} from "../lib/orders/purchase-view.ts";
const base={id:"10000000-0000-4000-8000-000000000001",order_number:"CT-123456789ABC",created_at:"2026-12-22T12:00:00Z",currency:"NGN",total:"30.75",payment_state:"unstarted",delivery_state:"waiting",review_required:false,can_pay:true,items:[],transactions:[]};

test("checkout requires both existing eligibility and activation and a compatible state",()=>{
 for(const payment_state of ["unstarted","checkout_ready"]){
  const o={...base,payment_state};
  assert.equal(purchaseView(o,true).canPay,true);
  assert.equal(purchaseView(o,false).notice.title,"Checkout unavailable");
  assert.equal(purchaseView({...o,can_pay:false},true).canPay,false);
 }
 for(const payment_state of ["verification_pending","confirmed","review","legacy"])
  assert.equal(purchaseView({...base,payment_state},true).canPay,false);
});

test("verification and delivery remain distinct; no payment action after verification",()=>{
 const pending=purchaseView({...base,payment_state:"verification_pending",can_pay:false},true);
 assert.equal(pending.heading,"Payment verification pending");
 assert.equal(pending.notice.title,"Payment verification pending");
 assert.match(pending.notice.detail,/Do not pay again/);
 const paid=purchaseView({...base,payment_state:"confirmed",delivery_state:"not_started"},true);
 assert.equal(paid.payment.tone,"complete");assert.equal(paid.delivery.tone,"waiting");
 assert.equal(paid.notice.title,"Payment verified");assert.equal(paid.canPay,false);
 const processing=purchaseView({...base,payment_state:"confirmed",delivery_state:"processing"},true);
 assert.equal(processing.delivery.tone,"active");
 const delivered=purchaseView({...base,payment_state:"confirmed",delivery_state:"delivered"},true);
 assert.equal(delivered.heading,"Delivered");assert.equal(delivered.delivery.tone,"complete");
 assert.equal(delivered.canPay,false);
});

test("review, legacy and contradictory projections cannot show a successful purchase or payment action",()=>{
 for(const o of [
  {...base,payment_state:"confirmed",delivery_state:"delivered",review_required:true},
  {...base,payment_state:"legacy",delivery_state:"legacy"},
  {...base,payment_state:"review"},
  {...base,delivery_state:"review"},
  {...base,delivery_state:"delivered"},
  {...base,delivery_state:"processing"},
  {...base,payment_state:"confirmed",delivery_state:"waiting"}
 ]){
  const v=purchaseView(o,true);
  assert.equal(v.heading,"Needs attention");
  assert.equal(v.notice.tone,"review");
  assert.equal(v.canPay,false);
  assert.notEqual(v.payment.tone,"complete");
  assert.notEqual(v.delivery.tone,"complete");
 }
});
