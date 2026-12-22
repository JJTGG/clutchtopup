// No network calls or real adapter registered. The trusted adapter must
// enforce the exact external reference and maximum cost at submission.
export type DispatchClaim = {
  dispatch_id: string;
  provider: string;
  provider_product: string;
  external_reference: string;
  quantity: number;
  cost: string;
  currency: string;
  recipient: Record<string, string>;
  region: string | null;
};
export type SupplierObservation = {
  providerReference: string;
  externalReference: string;
  product: string;
  quantity: number;
  delivered: number;
  cost: string;
  currency: string;
  status: string;
  recipient: Record<string,string>;
  region: string | null;
};
export type DispatchState = "claimed" | "pending" | "review" | "completed";
export type LookupIdentity = Pick<DispatchClaim,"dispatch_id"|"provider"|"external_reference">;
export interface DispatchAdapter {
  readonly name: string;
  // Must enforce exact cost ceiling before incurring any charge, not
  // merely compare a supplier's response after spending.
  submit(claim: DispatchClaim): Promise<SupplierObservation>;
  // Read-only lookup, never creates or retries a supplier order.
  lookup(externalReference: string): Promise<SupplierObservation>;
}
export interface DispatchStore {
  claim(orderId: string, mappingId: string, expectedCost: string): Promise<DispatchClaim>;
  observe(id: string, source: "submission"|"lookup", observation: SupplierObservation): Promise<DispatchState>;
  load(id: string): Promise<LookupIdentity & {state: DispatchState}>;
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const amount=/^(0|[1-9][0-9]{0,11})\.[0-9]{2}$/;
const ref=/^[A-Za-z0-9_.|-]{1,256}$/;
function matches(value:unknown,pattern:RegExp):value is string {
  return typeof value==="string" && value.trim()===value && pattern.test(value);
}
function validateClaim(c: DispatchClaim, adapter:DispatchAdapter, cost: string) {
  if (!c || !matches(c.dispatch_id,uuid) || c.provider!==adapter.name ||
      c.external_reference!=="CTF-"+c.dispatch_id || !matches(c.provider_product,ref) ||
      !Number.isInteger(c.quantity) || c.quantity<1 || c.quantity>100 ||
      c.cost!==cost || c.currency!=="NGN" || !c.recipient || typeof c.recipient!=="object" ||
      Array.isArray(c.recipient) || Object.entries(c.recipient).some(([k,v])=>
        !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k) || ["constructor","prototype","region"].includes(k) ||
        typeof v!=="string" || v.length>1024 || /[\p{Cc}]/u.test(v)) ||
      (c.region!==null && (typeof c.region!=="string" || !c.region.trim() || c.region.length>1024)))
    throw new Error("Invalid dispatch claim.");
}
function validateObservation(v:SupplierObservation) {
  if (!v || !matches(v.providerReference,ref) || !matches(v.externalReference,ref) ||
      !matches(v.product,ref) || !Number.isInteger(v.quantity) || v.quantity<0 || v.quantity>100000 ||
      !Number.isInteger(v.delivered) || v.delivered<0 || v.delivered>100000 ||
      !v.recipient || typeof v.recipient!=="object" || Array.isArray(v.recipient) || Object.keys(v.recipient).length>32 ||
      Object.entries(v.recipient).some(([k,val])=>!matches(k,/^[A-Za-z][A-Za-z0-9_]{0,63}$/) || ["region","constructor","prototype"].includes(k) || typeof val!=="string" || val.length>1024) ||
      (v.region!==null && (typeof v.region!=="string" || v.region.length>1024)) ||
      !matches(v.cost,amount) || !matches(v.currency,/^[A-Z]{3,10}$/) || !matches(v.status,/^[a-z_]{1,40}$/))
    throw new Error("Invalid supplier observation; reconciliation required.");
}
export async function dispatchOnce(orderId:string,mappingId:string,cost:string,store:DispatchStore,adapter:DispatchAdapter) {
  if (!matches(orderId,uuid) || !matches(mappingId,uuid) || !matches(cost,amount) || cost==="0.00")
    throw new Error("Invalid dispatch request.");
  const claim=await store.claim(orderId,mappingId,cost);
  validateClaim(claim,adapter,cost);
  // No retry even if submit or persistence fails. Claim remains durable.
  const result=await adapter.submit(claim);
  validateObservation(result);
  const state=await store.observe(claim.dispatch_id,"submission",result);
  if (state!=="pending" && state!=="review") throw new Error("Invalid submission state.");
  return {dispatchId:claim.dispatch_id,state};
}
export async function reconcileDispatch(id:string,store:DispatchStore,adapter:DispatchAdapter) {
  if (!matches(id,uuid)) throw new Error("Invalid dispatch ID.");
  const c=await store.load(id);
  if (!c || c.dispatch_id!==id || c.provider!==adapter.name || c.external_reference!=="CTF-"+id ||
      !["claimed","pending","review","completed"].includes(c.state)) throw new Error("Invalid dispatch identity.");
  if (c.state==="review") return "review";
  const result=await adapter.lookup(c.external_reference);
  validateObservation(result);
  const state=await store.observe(id,"lookup",result);
  if (state!=="pending" && state!=="review" && state!=="completed") throw new Error("Invalid lookup state.");
  return state;
}
