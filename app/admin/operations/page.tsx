import Link from "next/link";
import {requireAdmin} from "@/lib/admin/auth";
import {operationQueue} from "@/lib/orders/lifecycle";
import {caseKinds,type CaseKind,type CaseRow} from "@/lib/orders/lifecycle-contract";
import {parseQueueRequest,queueInfo} from "@/lib/orders/operations-view";
import {AdminNavigation} from "@/components/admin/AdminNavigation";
import {acknowledgeCase} from "./actions";
export const dynamic="force-dynamic";
const results:Record<string,string>={acknowledged:"Review request returned an acknowledgement. Check the current record below; no financial or delivery status changed.",changed:"Case changed. Refresh and review the updated evidence.",unavailable:"Unable to acknowledge case.",invalid:"Invalid case request."};

export default async function OperationsPage({searchParams}:{searchParams:Promise<{kind?:string|string[];at?:string|string[];id?:string|string[];result?:string|string[]}>}){
  await requireAdmin();
  const {kind:input,at,id,result}=await searchParams;
  let kind:CaseKind|null=null;
  try{kind=parseQueueRequest(input,at,id);}catch{/* Invalid requests never reach the RPC. */}
  let rows:CaseRow[]|null=null;
  if(kind)try{rows=await operationQueue(kind,at,id);}catch{/* Unavailable is not empty. */}
  const visible=rows?.slice(0,25)??[],last=visible.at(-1);
  const newest=kind?"/admin/operations?kind="+kind:"/admin/operations";
  return <main className="admin-shell admin-workspace">
    <header className="admin-workspace-heading"><div><p className="eyebrow">ClutchTopUp administration</p><h1>Operations review</h1><p>Review payment evidence and delivery exceptions without changing financial or fulfillment status.</p></div><a href={newest} className="secondary-action">Refresh queue</a></header>
    <AdminNavigation current="/admin/operations"/>
    <nav className="ops-queue-tabs" aria-label="Review queues">{caseKinds.map(k=><Link prefetch={false} aria-current={kind===k?"page":undefined} key={k} href={"/admin/operations?kind="+k}>{queueInfo[k].title}</Link>)}</nav>
    <aside className="ops-boundary"><strong>Review only</strong><p>Acknowledgement records review only. It never closes an exception, releases funds, or retries delivery.</p></aside>
    {kind&&typeof result==="string"&&Object.hasOwn(results,result)&&<p role="status" className="ops-result">{results[result]}</p>}
    <section className="ops-panel" aria-labelledby="queue-heading">
      <div className="admin-section-heading"><h2 id="queue-heading">{kind?queueInfo[kind].title:"Invalid review queue"}</h2>
      {kind&&<p>{queueInfo[kind].description}</p>}{rows!==null&&<p>{visible.length} {visible.length===1?"case":"cases"} on this page{rows.length>25?" · More cases available":""}</p>}</div>
      {!kind?<div className="ops-empty"><p>This review queue link is invalid.</p><Link href="/admin/operations" className="secondary-action">Newest cases</Link></div>:
      rows===null?<div className="ops-empty"><p>Unable to verify the review queue.</p><Link href={newest} className="secondary-action">Reload queue</Link></div>:
      visible.length===0?<div className="ops-empty"><p>No cases on this page.</p></div>:
      <ul className="ops-case-list">{visible.map(r=><li key={r.case_id} className="ops-case">
        <div className="ops-case-heading"><div><h3>{r.order_number?<Link prefetch={false} href={"/admin/orders/"+encodeURIComponent(r.order_number)}>{r.order_number}</Link>:"Unmatched order"}</h3><p>{r.reason.replaceAll("_"," ")}</p></div><span className="ops-state">{r.state.replaceAll("_"," ")}</span></div>
        <dl className="ops-case-evidence"><div><dt>Case ID</dt><dd>{r.case_id}</dd></div>{r.provider_reference&&<div><dt>Provider reference</dt><dd>{r.provider_reference}</dd></div>}<div><dt>Revision time</dt><dd><time dateTime={r.updated_at}>{r.updated_at}</time></dd></div></dl>
        <div className="ops-case-footer">{r.acknowledged?<strong className="ops-reviewed">Reviewed · current revision</strong>:<><span>Not acknowledged</span><form action={acknowledgeCase}><input type="hidden" name="kind" value={kind}/><input type="hidden" name="id" value={r.case_id}/><input type="hidden" name="state" value={r.state}/><input type="hidden" name="at" value={r.updated_at}/><button className="secondary-action" type="submit">Acknowledge review</button></form></>}</div>
      </li>)}</ul>}
      {kind&&rows!==null&&(id||rows.length>25)&&<nav aria-label="Queue pages" className="customer-history-nav">{id&&<Link className="secondary-action" href={newest}>Newest cases</Link>}{rows.length>25&&last&&<Link className="secondary-action" href={"/admin/operations?"+new URLSearchParams({kind,at:last.updated_at,id:last.case_id})}>Older cases</Link>}</nav>}
    </section>
  </main>;
}
