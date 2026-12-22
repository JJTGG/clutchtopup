// Paystack candidate transport. Not registered in the V1 checkout or financial state machine.
const BASE = "https://api.paystack.co";
const REF = /^CTPS-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function isPaystackTestReference(value:unknown):value is string {
  return typeof value==="string" && value.length===41 && REF.test(value);
}
export function toKobo(value:unknown):number {
  if(typeof value!=="string" || value.trim()!==value || !/^(0|[1-9][0-9]{0,11})\.[0-9]{2}$/.test(value))
    throw new Error("Invalid NGN amount.");
  const cents=BigInt(value.replace(".",""));
  if(cents<=BigInt(0) || cents>BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invalid NGN amount.");
  return Number(cents);
}
function fromKobo(value:unknown):string {
  if(typeof value!=="number" || !Number.isSafeInteger(value) || value<=0)
    throw new Error("Invalid Paystack amount.");
  const digits=String(value).padStart(3,"0");
  return digits.slice(0,-2)+"."+digits.slice(-2);
}
// Reject lossy numeric tokens rather than trusting a rounded JSON number.
export function parsePaystackJson(raw:string):unknown {
  return JSON.parse(raw,(key,value,context?:{source?:string})=>{
    if((key==="amount" || key==="id") && typeof value==="number"){
      if(!context?.source || !/^(0|[1-9][0-9]*)$/.test(context.source) || !Number.isSafeInteger(value))
        throw new Error("Invalid Paystack numeric token.");
    }
    return value;
  });
}
function record(value:unknown):Record<string,unknown> {
  if(!value || typeof value!=="object" || Array.isArray(value)) throw new Error("Invalid Paystack response.");
  return value as Record<string,unknown>;
}
function checkout(value:unknown,code:unknown):string {
  if(typeof code!=="string" || code.trim()!==code || !/^[A-Za-z0-9_-]{1,128}$/.test(code) ||
     value!=="https://checkout.paystack.com/"+code) throw new Error("Invalid Paystack checkout URL.");
  return value as string;
}
const statuses=new Set(["abandoned","failed","ongoing","pending","processing","queued","reversed","success"]);
export function parsePaystackVerification(value:unknown,reference:string,expectedAmount:string) {
  const row=record(value);
  if(!isPaystackTestReference(reference) || row.reference!==reference || row.domain!=="test" ||
     row.currency!=="NGN" || typeof row.status!=="string" || !statuses.has(row.status) ||
     typeof row.id!=="number" || !Number.isSafeInteger(row.id) || row.id<=0 ||
     row.amount!==toKobo(expectedAmount)) throw new Error("Invalid Paystack verification.");
  return {reference,transactionId:String(row.id),status:row.status,amount:fromKobo(row.amount),currency:"NGN" as const,domain:"test" as const};
}
export function createPaystackTestTransport(secret:string|undefined,requestFetch:typeof fetch=fetch) {
  function requireTestKey() {
    // No alternate origin or production/restricted keys: Paystack uses a shared API host.
    if(typeof secret!=="string" || secret.trim()!==secret || !/^sk_test_[A-Za-z0-9]{1,256}$/.test(secret))
      throw new Error("Dedicated Paystack test secret required.");
    return secret;
  }
  async function request(path:string,method:"POST"|"GET",body?:Record<string,unknown>) {
    const key=requireTestKey();
    const response=await requestFetch(BASE+path,{
      method,headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
      ...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),
    });
    if(!response.ok) throw new Error("Paystack test request failed.");
    const payload=record(parsePaystackJson(await response.text()));
    if(payload.status!==true) throw new Error("Paystack test request failed.");
    return record(payload.data);
  }
  return {
    requireConfig() { requireTestKey(); },
    async initialize(reference:string,amount:string,email:string) {
      if(!isPaystackTestReference(reference) || typeof email!=="string" || email.trim()!==email ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) throw new Error("Invalid test checkout request.");
      const cents=toKobo(amount);
      const row=await request("/transaction/initialize","POST",{
        email,amount:cents,currency:"NGN",reference,callback_url:"https://example.invalid",
      });
      if(row.reference!==reference) throw new Error("Paystack reference mismatch.");
      return {reference,checkoutUrl:checkout(row.authorization_url,row.access_code),status:"pending" as const};
    },
    async verify(reference:string,expectedAmount:string) {
      if(!isPaystackTestReference(reference)) throw new Error("Invalid test reference.");
      toKobo(expectedAmount);
      return parsePaystackVerification(await request("/transaction/verify/"+encodeURIComponent(reference),"GET"),reference,expectedAmount);
    },
  };
}
