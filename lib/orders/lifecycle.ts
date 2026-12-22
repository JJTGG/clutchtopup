import "server-only";
import { createClient } from "@/lib/supabase/server";
import { parseCursor,parseSummary,parseDetail,parseCase,validOrderNumber,type CaseKind } from "@/lib/orders/lifecycle-contract";
export async function customerHistory(at:unknown,id:unknown) {
  const client=await createClient();
  const {data,error}=await client.rpc("customer_orders_v1",parseCursor(at,id));
  if(error||!Array.isArray(data)||data.length>26)throw new Error("Order history unavailable.");
  return data.map(parseSummary);
}
export async function customerOrder(number:string) {
  if(!validOrderNumber(number))return null;
  const client=await createClient();
  const {data,error}=await client.rpc("customer_order_v1",{p_order_number:number});
  if(error)throw new Error("Order tracking unavailable.");
  return data===null?null:parseDetail(data);
}
export async function operationQueue(kind:CaseKind,at:unknown,id:unknown) {
  const client=await createClient();
  const {data,error}=await client.rpc("operations_queue_v1",{p_kind:kind,...parseCursor(at,id)});
  if(error||!Array.isArray(data)||data.length>26)throw new Error("Review queue unavailable.");
  return data.map(parseCase);
}
