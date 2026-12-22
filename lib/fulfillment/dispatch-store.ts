import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DispatchStore, DispatchClaim, DispatchState } from "@/lib/fulfillment/dispatch-contract";

// Trusted backend only. No public route, job, supplier adapter or funding API.
export function createDispatchStore(): DispatchStore {
  const admin=createAdminClient();
  return {
    async claim(orderId,mappingId,cost) {
      const {data,error}=await admin.rpc("claim_fulfillment_v1",{
        p_order_id:orderId,p_mapping_id:mappingId,p_expected_cost:cost,
      });
      if(error || !Array.isArray(data) || data.length!==1) throw new Error("Dispatch unavailable.");
      return data[0] as DispatchClaim;
    },
    async observe(id,source,v) {
      const {data,error}=await admin.rpc("observe_fulfillment_v1",{
        p_dispatch_id:id,p_source:source,p_reference:v.providerReference,p_external:v.externalReference,
        p_product:v.product,p_quantity:v.quantity,p_delivered:v.delivered,p_cost:v.cost,
        p_currency:v.currency,p_status:v.status,p_recipient:v.recipient,p_region:v.region,
      });
      if(error || !Array.isArray(data) || data.length!==1) throw new Error("Dispatch reconciliation required.");
      return data[0].dispatch_state as DispatchState;
    },
    async load(id) {
      const {data,error}=await admin.from("fulfillment_dispatch_v1")
        .select("id,provider,external_reference,state").eq("id",id).single();
      if(error || !data) throw new Error("Dispatch unavailable.");
      return {dispatch_id:data.id,provider:data.provider,external_reference:data.external_reference,state:data.state};
    },
  };
}
