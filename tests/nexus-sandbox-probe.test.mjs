import assert from "node:assert/strict";
import {test} from "node:test";
import {probeNexusSandbox} from "../lib/fulfillment/providers/nexus-sandbox-probe.ts";
const origin="https://sandbox.example.invalid";
test("Nexus sandbox probe uses unauthenticated bounded GET only",async()=>{
  const got=await probeNexusSandbox(origin,async(url,opts)=>{
    assert.equal(url,origin+"/api/v1/sandbox");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");
    assert.equal(opts.headers,undefined);assert.ok(opts.signal instanceof AbortSignal);
    return Response.json({mode:"sandbox",realMoney:false,providers:["fixture"]});
  });
  assert.deepEqual(got,{mode:"sandbox",realMoney:false,providerCount:1});
});
test("Nexus probe rejects unsafe origins and ambiguous or live status",async()=>{
  for(const u of ["http://sandbox.example.invalid","https://user:password@sandbox.example.invalid","https://sandbox.example.invalid/path","https://127.0.0.1","https://sandbox.example.invalid?x=1"]){
    await assert.rejects(()=>probeNexusSandbox(u,()=>{throw Error("unexpected network call");}),/verified HTTPS/);
  }
  for(const row of [{mode:"live",realMoney:false,providers:[]},{mode:"sandbox",realMoney:true,providers:[]},{mode:"sandbox",providers:[]},{mode:"sandbox",realMoney:false,providers:[1]}]){
    await assert.rejects(()=>probeNexusSandbox(origin,async()=>Response.json(row)),/did not attest/);
  }
});
