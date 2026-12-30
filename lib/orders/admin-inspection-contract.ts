import {parseCursor,parseDetail,statusLabel,validId,validOrderNumber,validTimestamp,type OrderDetail} from "./lifecycle-contract.ts";
export function parseAdminSearch(q:unknown,at:unknown,id:unknown) {
  if(q!==undefined&&q!==""&&!validOrderNumber(q))throw new Error("Invalid order search.");
  return {p_order_number:q===undefined||q===""?null:q,...parseCursor(at,id)};
}
const amount=(v:unknown):v is string=>typeof v==="string"&&/^(0|[1-9][0-9]{0,15})\.[0-9]{2}$/.test(v);
const currency=(v:unknown):v is string=>typeof v==="string"&&/^[A-Z]{3,10}$/.test(v);
const field=(v:unknown):v is string=>typeof v==="string"&&/^[a-z_]{1,100}$/.test(v);
type Payment={id:string;provider:string;status:string;amount:string;currency:string;created_at:string};
type Refund={id:string;payment_id:string;status:string;amount:string;currency:string};
type Observation={id:string;payment_id:string;disposition:string;reason:string;amount:string|null;currency:string|null;created_at:string};
export type AdminOrder=OrderDetail&{payments:Payment[];refunds:Refund[];observations:Observation[]};
export function parseAdminOrder(value:unknown):AdminOrder {
  const d=parseDetail(value),v=value as AdminOrder;
  if(v.can_pay!==false||!Array.isArray(v.payments)||v.payments.length>26||!Array.isArray(v.refunds)||v.refunds.length>26||!Array.isArray(v.observations)||v.observations.length>51)throw new Error("Invalid inspection record.");
  const payments=v.payments.map(p=>{
    if(!p||!validId(p.id)||!field(p.provider)||!["pending","confirmed","failed","abandoned","reversed","refunded"].includes(p.status)||!amount(p.amount)||!currency(p.currency)||!validTimestamp(p.created_at))throw new Error("Invalid payment record.");
    return {id:p.id,provider:p.provider,status:p.status,amount:p.amount,currency:p.currency,created_at:p.created_at};
  });
  const refunds=v.refunds.map(r=>{
    if(!r||!validId(r.id)||!validId(r.payment_id)||!["pending","processing","completed","failed","cancelled"].includes(r.status)||!amount(r.amount)||!currency(r.currency))throw new Error("Invalid refund record.");
    return {id:r.id,payment_id:r.payment_id,status:r.status,amount:r.amount,currency:r.currency};
  });
  const observations=v.observations.map(o=>{
    if(!o||!validId(o.id)||!validId(o.payment_id)||!["pending","confirmed","review"].includes(o.disposition)||!field(o.reason)||!(o.amount===null||amount(o.amount))||!(o.currency===null||currency(o.currency))||!validTimestamp(o.created_at))throw new Error("Invalid observation record.");
    return {id:o.id,payment_id:o.payment_id,disposition:o.disposition,reason:o.reason,amount:o.amount,currency:o.currency,created_at:o.created_at};
  });
  return {...d,can_pay:false,payments,refunds,observations};
}
export function evidenceLabel(order:AdminOrder) {
  if(statusLabel(order)==="Needs attention")return "Review required";
  if(order.payment_state==="confirmed")return "Payment evidence verified";
  return "Payment not verified";
}
