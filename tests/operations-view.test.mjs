import test from "node:test";
import assert from "node:assert/strict";
import {parseQueueRequest,queuePreview} from "../lib/orders/operations-view.ts";

test("operations request validates explicit queues and complete cursors",()=>{
  assert.equal(parseQueueRequest(undefined,undefined,undefined),"payment_event");
  assert.equal(parseQueueRequest("dispatch","2026-12-29T12:00:00.123456Z","a5000000-0000-4000-8000-000000000001"),"dispatch");
  for(const inputs of [["unknown",undefined,undefined],[["dispatch"],undefined,undefined],["dispatch","bad","bad"],["paid_order",undefined,"a5000000-0000-4000-8000-000000000001"]])assert.throws(()=>parseQueueRequest(...inputs));
});
test("queue overview distinguishes empty, unavailable, and bounded lookahead",()=>{
  assert.equal(queuePreview(null).available,false);
  assert.equal(queuePreview([]).count,"0");
  const rows=Array.from({length:26},(_,i)=>({acknowledged:i!==0&&i!==25}));
  assert.deepEqual(queuePreview(rows),{count:"25+",detail:"1 not acknowledged on first page.",available:true});
  assert.equal(queuePreview(rows.slice(0,25)).count,"25");
});
