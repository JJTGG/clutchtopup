import {caseKinds, parseCursor, type CaseKind, type CaseRow} from "./lifecycle-contract.ts";

export const queueInfo:Record<CaseKind,{title:string;description:string}> = {
  payment_event:{title:"Payment verification",description:"Unresolved verification events, including unmatched records."},
  payment_claim:{title:"Payment checkout",description:"Pending or ambiguous checkout initialization records."},
  dispatch:{title:"Supplier dispatch",description:"Claimed, pending or reviewed supplier delivery attempts."},
  paid_order:{title:"Awaiting dispatch",description:"Paid V1 orders without a recorded dispatch."},
};

export function parseQueueRequest(kind:unknown,at:unknown,id:unknown):CaseKind {
  if(kind!==undefined&&(typeof kind!=="string"||!caseKinds.includes(kind as CaseKind)))throw new Error("Invalid review queue.");
  parseCursor(at,id);
  return (kind??"payment_event") as CaseKind;
}

// A bounded first page plus one lookahead, never an exact total beyond 25.
export function queuePreview(rows:readonly CaseRow[]|null) {
  if(rows===null)return {count:"Unavailable",detail:"Review queue could not be loaded.",available:false};
  const visible=rows.slice(0,25);
  const unreviewed=visible.filter(row=>!row.acknowledged).length;
  return {count:rows.length>25?"25+":String(visible.length),
    detail:visible.length===0?"No cases on the first page.":unreviewed+" not acknowledged on first page.",
    available:true};
}
