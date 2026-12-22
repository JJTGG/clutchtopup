import Link from "next/link";
import {requireAdmin} from "@/lib/admin/auth";
import {operationQueue} from "@/lib/orders/lifecycle";
import {caseKinds,type CaseKind} from "@/lib/orders/lifecycle-contract";
import {acknowledgeCase} from "./actions";
export const dynamic="force-dynamic";
const labels:Record<CaseKind,string>={payment_event:"Payment verification",payment_claim:"Payment checkout",dispatch:"Supplier dispatch",paid_order:"Awaiting dispatch"};
const results:Record<string,string>={acknowledged:"Review acknowledged. No financial or delivery status changed.",changed:"Case changed. Refresh and review the updated evidence.",unavailable:"Unable to acknowledge case.",invalid:"Invalid case request."};
export default async function OperationsPage({searchParams}:{searchParams:Promise<{kind?:string|string[];at?:string|string[];id?:string|string[];result?:string|string[]}>}){
  await requireAdmin();
  const {kind:input,at,id,result}=await searchParams;
  const kind:CaseKind=typeof input==="string"&&caseKinds.includes(input as CaseKind)?input as CaseKind:"payment_event";
  let rows;
  try{rows=await operationQueue(kind,at,id);}catch{return <main className="admin-shell"><h1>Operations unavailable</h1><p>Unable to verify the review queue.</p><Link href="/admin/operations">Reload queue</Link></main>;}
  const visible=rows.slice(0,25),last=visible.at(-1);
  return <main className="admin-shell"><header className="admin-header"><div><h1>Operations review</h1><p>Acknowledgement records review only. It never closes an exception, releases funds, or retries delivery.</p></div><Link href="/admin">Dashboard</Link></header>
    <nav className="lifecycle-nav" aria-label="Review queues">{caseKinds.map(k=><Link aria-current={kind===k?"page":undefined} key={k} href={"/admin/operations?kind="+k}>{labels[k]}</Link>)}</nav>
    {typeof result==="string"&&Object.hasOwn(results,result)&&<p role="status">{results[result]}</p>}
    <section className="admin-card"><h2>{labels[kind]}</h2>{visible.length===0?<p>No cases on this page.</p>:<ul className="lifecycle-list">{visible.map(r=>
      <li key={r.case_id}><div><strong>{r.order_number??"Unmatched order"} · {r.state}</strong><span>{r.reason.replaceAll("_"," ")}</span><span>Case {r.case_id}</span>{r.provider_reference&&<span>Provider reference: {r.provider_reference}</span>}<span>{r.updated_at}</span></div>
      {r.acknowledged?<strong>Reviewed</strong>:<form action={acknowledgeCase}><input type="hidden" name="kind" value={kind}/><input type="hidden" name="id" value={r.case_id}/><input type="hidden" name="state" value={r.state}/><input type="hidden" name="at" value={r.updated_at}/><button type="submit">Acknowledge review</button></form>}</li>)}</ul>}
      <nav aria-label="Queue pages" className="lifecycle-nav">{id&&<Link href={"/admin/operations?kind="+kind}>Newest cases</Link>}{rows.length>25&&last&&<Link href={"/admin/operations?"+new URLSearchParams({kind,at:last.updated_at,id:last.case_id})}>Older cases</Link>}</nav>
    </section>
  </main>;
}
