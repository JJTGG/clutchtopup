"use server";
import {redirect} from "next/navigation";
import {requireAdmin} from "@/lib/admin/auth";
import {createClient} from "@/lib/supabase/server";
import {parseAck} from "@/lib/orders/lifecycle-contract";

export async function acknowledgeCase(formData:FormData) {
  await requireAdmin();
  let args;
  try{args=parseAck(formData);}catch{redirect("/admin/operations?result=invalid");}
  const client=await createClient();
  const {data,error}=await client.rpc("acknowledge_operation_v1",args);
  const result=error?"unavailable":data===true?"acknowledged":"changed";
  redirect("/admin/operations?"+new URLSearchParams({kind:args.p_kind,result}));
}
