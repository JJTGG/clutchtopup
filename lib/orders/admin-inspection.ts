import "server-only";
import {createClient} from "@/lib/supabase/server";
import {parseSummary,validOrderNumber} from "./lifecycle-contract";
import {parseAdminSearch,parseAdminOrder} from "./admin-inspection-contract";
export async function adminOrders(q:unknown,at:unknown,id:unknown) {
  const args=parseAdminSearch(q,at,id),client=await createClient();
  const {data,error}=await client.rpc("admin_orders_v1",args);
  if(error||!Array.isArray(data)||data.length>26)throw new Error("Order inspection unavailable.");
  return data.map(parseSummary);
}
export async function adminOrder(number:string) {
  if(!validOrderNumber(number))return null;
  const client=await createClient();
  const {data,error}=await client.rpc("admin_order_v1",{p_order_number:number});
  if(error)throw new Error("Order inspection unavailable.");
  return data===null?null:parseAdminOrder(data);
}
