// Timestamped Paystack-Signature candidate; no public webhook route or financial writes.
import {createHmac,timingSafeEqual,createHash} from "node:crypto";
import {isPaystackTestReference,parsePaystackJson} from "./paystack-http.ts";
type SigningKey={id:string;secret:string};
function matches(value:string,pattern:RegExp){return value.trim()===value && pattern.test(value);}
export function parsePaystackTestWebhook(raw:Uint8Array,header:string|null,keys:readonly SigningKey[],now=Math.floor(Date.now()/1000)) {
  const invalid=()=>{throw new Error("Invalid Paystack test webhook.");};
  if(!header || header.length>2048 || raw.byteLength===0 || raw.byteLength>65536 ||
      !Number.isSafeInteger(now) || keys.length===0 || keys.length>2 ||
      keys.some(k=>!matches(k.id,/^whk_[A-Za-z0-9_-]{1,128}$/) || !matches(k.secret,/^whsec_[A-Za-z0-9_-]{1,512}$/)) ||
      new Set(keys.map(k=>k.id)).size!==keys.length) return invalid();
  let timestamp:string|undefined;
  const entries=new Map<string,string>();
  for(const part of header.split(",")){
    const i=part.indexOf("=");
    if(i<0) continue;
    const key=part.slice(0,i).trim(), value=part.slice(i+1).trim();
    if(key==="t"){
      if(timestamp!==undefined || !/^(0|[1-9][0-9]{0,14})$/.test(value)) return invalid();
      timestamp=value;
    } else if(key==="v1"){
      const pair=value.split(":");
      if(pair.length!==2 || !matches(pair[0],/^whk_[A-Za-z0-9_-]{1,128}$/) ||
          !/^[0-9a-f]{128}$/.test(pair[1]) || entries.has(pair[0])) return invalid();
      entries.set(pair[0],pair[1]);
    }
  }
  if(timestamp===undefined || Math.abs(now-Number(timestamp))>300 || entries.size===0 || entries.size>2) return invalid();
  const valid=keys.some(key=>{
    const signature=entries.get(key.id);
    if(!signature)return false;
    const expected=createHmac("sha512",key.secret).update(timestamp+".").update(raw).digest();
    return timingSafeEqual(expected,Buffer.from(signature,"hex"));
  });
  if(!valid)return invalid();
  const event=parsePaystackJson(new TextDecoder("utf-8",{fatal:true}).decode(raw));
  if(!event || typeof event!=="object" || Array.isArray(event))return invalid();
  const row=event as Record<string,unknown>;
  if(typeof row.event!=="string")return invalid();
  if(row.event!=="charge.success")return null;
  if(!row.data || typeof row.data!=="object" || Array.isArray(row.data))return invalid();
  const d=row.data as Record<string,unknown>;
  if(d.domain!=="test" || d.status!=="success" || d.currency!=="NGN" ||
      !isPaystackTestReference(d.reference) || typeof d.id!=="number" || !Number.isSafeInteger(d.id) || d.id<=0 ||
      typeof d.amount!=="number" || !Number.isSafeInteger(d.amount) || d.amount<=0)return invalid();
  // Signature timestamp may change on retry. Stable identity is not proof of payment.
  return {reference:d.reference,transactionId:String(d.id),
    dedupeKey:createHash("sha256").update("paystack:test:charge.success:"+d.id+":"+d.reference).digest("hex")};
}
