export type PaymentState = "unstarted"|"checkout_ready"|"verification_pending"|"confirmed"|"review"|"legacy";
export type DeliveryState = "waiting"|"not_started"|"processing"|"review"|"delivered"|"legacy";
export type OrderSummary = {
  id:string; order_number:string; created_at:string; currency:string; total:string;
  payment_state:PaymentState; delivery_state:DeliveryState; review_required:boolean;
};
export type OrderDetail = OrderSummary & {
  can_pay:boolean;
  items:{id:string;name:string;quantity:number;subtotal:string}[];
  transactions:{id:string;type:string;status:string;amount:string;currency:string;created_at:string}[];
};
export type CaseKind = "payment_event"|"payment_claim"|"dispatch"|"paid_order";
export const caseKinds:CaseKind[]=["payment_event","payment_claim","dispatch","paid_order"];
export type CaseRow = {
  case_id:string; state:string; updated_at:string; order_number:string|null;
  provider_reference:string|null; reason:string; acknowledged:boolean;
};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const decimal=/^(0|[1-9][0-9]{0,15})\.[0-9]{2}$/;
const currency=/^[A-Z]{3,10}$/;
const paymentStates=["unstarted","checkout_ready","verification_pending","confirmed","review","legacy"];
const deliveryStates=["waiting","not_started","processing","review","delivered","legacy"];
const isText=(v:unknown,pattern:RegExp):v is string=>typeof v==="string"&&v.trim()===v&&pattern.test(v);
const ts=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
export function validTimestamp(v:unknown):v is string {
  return isText(v,ts)&&Number.isFinite(Date.parse(v));
}
export function validId(v:unknown):v is string {return isText(v,uuid);}
export function validOrderNumber(v:unknown):v is string {return isText(v,/^[A-Za-z0-9_-]{1,100}$/);}
export function parseCursor(at:unknown,id:unknown) {
  if(at===undefined&&id===undefined)return {p_before_at:null,p_before_id:null};
  if(!validTimestamp(at)||!validId(id))throw new Error("Invalid history cursor.");
  return {p_before_at:at,p_before_id:id};
}
export function parseSummary(value:unknown):OrderSummary {
  if(!value||typeof value!=="object")throw new Error("Invalid order record.");
  const v=value as OrderSummary;
  if(!validId(v.id)||!validOrderNumber(v.order_number)||!validTimestamp(v.created_at)||
    !isText(v.total,decimal)||!isText(v.currency,currency)||!paymentStates.includes(v.payment_state)||
    !deliveryStates.includes(v.delivery_state)||typeof v.review_required!=="boolean")throw new Error("Invalid order record.");
  return {id:v.id,order_number:v.order_number,created_at:v.created_at,currency:v.currency,total:v.total,
    payment_state:v.payment_state,delivery_state:v.delivery_state,review_required:v.review_required};
}
export function parseDetail(value:unknown):OrderDetail {
  const summary=parseSummary(value);
  const v=value as OrderDetail;
  if(typeof v.can_pay!=="boolean"||!Array.isArray(v.items)||v.items.length>101||!Array.isArray(v.transactions)||v.transactions.length>51)
    throw new Error("Invalid order detail.");
  const items=v.items.map(i=>{
    if(!i||!validId(i.id)||typeof i.name!=="string"||i.name.length>1024||!Number.isSafeInteger(i.quantity)||i.quantity<1||!isText(i.subtotal,decimal))
      throw new Error("Invalid order item.");
    return {id:i.id,name:i.name,quantity:i.quantity,subtotal:i.subtotal};
  });
  const transactions=v.transactions.map(t=>{
    if(!t||!validId(t.id)||!["payment","refund","reversal"].includes(t.type)||!["pending","confirmed","failed","reversed"].includes(t.status)||
      !isText(t.currency,currency)||!isText(t.amount,decimal)||!validTimestamp(t.created_at))throw new Error("Invalid transaction record.");
    return {id:t.id,type:t.type,status:t.status,amount:t.amount,currency:t.currency,created_at:t.created_at};
  });
  return {...summary,can_pay:v.can_pay&&!summary.review_required&&["unstarted","checkout_ready"].includes(summary.payment_state)&&summary.delivery_state==="waiting",items,transactions};
}
export function parseCase(value:unknown):CaseRow {
  if(!value||typeof value!=="object")throw new Error("Invalid case.");
  const v=value as CaseRow;
  if(!validId(v.case_id)||!validTimestamp(v.updated_at)||!isText(v.state,/^[a-z_]{1,40}$/)||
     !isText(v.reason,/^[a-z_]{1,100}$/)||typeof v.acknowledged!=="boolean"||
     (v.order_number!==null&&!validOrderNumber(v.order_number))||
     (v.provider_reference!==null&&!isText(v.provider_reference,/^[A-Za-z0-9_.|-]{1,256}$/)))throw new Error("Invalid case.");
  return {case_id:v.case_id,state:v.state,updated_at:v.updated_at,order_number:v.order_number,provider_reference:v.provider_reference,reason:v.reason,acknowledged:v.acknowledged};
}
export function parseAck(form:FormData) {
  const names=["kind","id","state","at"] as const;
  const values=names.map(k=>{const all=form.getAll(k);if(all.length!==1||typeof all[0]!=="string")throw new Error("Invalid case.");return all[0];});
  const [kind,id,state,at]=values;
  if(!caseKinds.includes(kind as CaseKind)||!validId(id)||!isText(state,/^[a-z_]{1,40}$/)||!validTimestamp(at))throw new Error("Invalid case.");
  return {p_kind:kind as CaseKind,p_case_id:id,p_state:state,p_observed_at:at};
}
export function statusLabel(o:OrderSummary) {
  if(o.review_required||o.payment_state==="legacy"||o.delivery_state==="legacy"||o.payment_state==="review"||o.delivery_state==="review"||
     (o.payment_state==="confirmed"?o.delivery_state==="waiting":o.delivery_state!=="waiting"))return "Needs attention";
  if(o.payment_state==="confirmed"&&o.delivery_state==="delivered")return "Delivered";
  if(o.payment_state==="confirmed")return o.delivery_state==="processing"?"Delivery in progress":"Payment confirmed — awaiting delivery";
  if(o.payment_state==="verification_pending")return "Payment verification pending";
  return "Awaiting payment";
}
export const paymentLabels:Record<PaymentState,string>={unstarted:"Awaiting payment",checkout_ready:"Checkout available",verification_pending:"Verification pending",confirmed:"Verified payment",review:"Payment needs review",legacy:"Historical payment — unverified"};
export const deliveryLabels:Record<DeliveryState,string>={waiting:"Waiting for payment",not_started:"Awaiting delivery",processing:"Delivery in progress",review:"Delivery needs review",delivered:"Verified delivery",legacy:"Historical delivery — unverified"};
// Preserve the exact decimal string; never round through a JavaScript Number.
export function money(currencyCode:string,amount:string) {const [whole,fraction]=amount.split(".");return currencyCode+" "+whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+"."+fraction;}
