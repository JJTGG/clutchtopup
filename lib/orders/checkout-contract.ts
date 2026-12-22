import { MAX_ORDER_QUANTITY } from "./input.ts";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function checkoutReturn(value:unknown):string {
  if(typeof value!=="string"||!value.startsWith("/checkout/")||value.length!==46||!uuid.test(value.slice(10)))return "/account";
  return value;
}
// Restrict prices to the provider's V1 amount range. API numeric values in
// this range have cents representable without losing their decimal token.
const MAX_MINOR=BigInt("99999999999999");
export function checkoutPrice(value:unknown,currency:unknown):string {
  if(currency!=="NGN")throw new Error("Currency not supported for V1 checkout.");
  const raw=typeof value==="number"&&Number.isFinite(value)?String(value):value;
  if(typeof raw!=="string"||raw.trim()!==raw||!/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(raw))throw new Error("Invalid checkout price.");
  const [whole,fraction=""]=raw.split(".");
  const cents=BigInt(whole)*BigInt(100)+BigInt(fraction.padEnd(2,"0"));
  if(cents<=BigInt(0)||cents>MAX_MINOR)throw new Error("Invalid checkout price.");
  return centsToDecimal(cents);
}
function centsToDecimal(cents:bigint){return String(cents/BigInt(100))+"."+String(cents%BigInt(100)).padStart(2,"0");}
export function quoteTotal(price:string,quantity:number):string {
  if(!Number.isInteger(quantity)||quantity<1||quantity>MAX_ORDER_QUANTITY)throw new Error("Invalid quantity.");
  const normalized=checkoutPrice(price,"NGN"),[whole,fraction]=normalized.split(".");
  const cents=(BigInt(whole)*BigInt(100)+BigInt(fraction))*BigInt(quantity);
  if(cents>MAX_MINOR)throw new Error("Order total exceeds the supported limit.");
  return centsToDecimal(cents);
}
