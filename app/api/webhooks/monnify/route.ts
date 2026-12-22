import { NextResponse } from "next/server";
import { getPaymentProvider } from "@/lib/payments/providers";
import { confirmationEnabled, reconcilePayment } from "@/lib/payments/reconcile";

export const runtime = "nodejs";

async function readBoundedBody(request: Request): Promise<Uint8Array> {
  const reader=request.body?.getReader();
  if (!reader) throw new Error("No body.");
  const chunks:Uint8Array[]=[];
  let size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>65536) throw new Error("Body too large.");
      chunks.push(value);
    }
  } finally {
    if(size>65536) await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  const result=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}
  return result;
}

export async function POST(request: Request) {
  if (!confirmationEnabled()) return NextResponse.json({error:"Verification disabled."},{status:503});
  let event;
  try {
    const raw=await readBoundedBody(request);
    event=getPaymentProvider("monnify").parseWebhook(raw,request.headers.get("monnify-signature"));
  } catch {
    return NextResponse.json({error:"Invalid webhook."},{status:401});
  }
  if (!event) return NextResponse.json({received:true,ignored:true});
  try {
    const state=await reconcilePayment(event,"webhook");
    if (state==="pending") return NextResponse.json({received:true,state},{status:503});
    // Both exact confirmation and review are durably recorded. No fulfillment.
    return NextResponse.json({received:true,state});
  } catch {
    return NextResponse.json({error:"Verification pending."},{status:503});
  }
}
