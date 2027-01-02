import Link from "next/link";
import {requireAdmin} from "@/lib/admin/auth";
import {operationQueue} from "@/lib/orders/lifecycle";
import {caseKinds} from "@/lib/orders/lifecycle-contract";
import {queueInfo,queuePreview} from "@/lib/orders/operations-view";
import {AdminWorkspace} from "@/components/admin/AdminWorkspace";

export const dynamic="force-dynamic";

export default async function AdminPage() {
  await requireAdmin();
  const previews=await Promise.all(caseKinds.map(async kind=>{
    try{return queuePreview(await operationQueue(kind,undefined,undefined));}
    catch{return queuePreview(null);}
  }));
  return <AdminWorkspace current="/admin">
    <header className="admin-workspace-heading"><div><h1>Operations dashboard</h1><p>Inspect unresolved payment and delivery records, then review the evidence.</p></div><a href="/admin" className="secondary-action">Refresh dashboard</a></header>

    <section aria-labelledby="queue-overview" className="admin-section">
      <div className="admin-section-heading"><h2 id="queue-overview">Review queues</h2><p>First-page counts, not totals. Reviewed cases remain in the queue until their underlying state changes.</p></div>
      <div className="ops-overview-grid">
        {caseKinds.map((kind,i)=>{
          const preview=previews[i];
          return <Link key={kind} prefetch={false} className="ops-overview-card" href={"/admin/operations?kind="+kind}>
            <h3>{queueInfo[kind].title}</h3>
            <strong className={preview.available?"ops-count":"ops-count unavailable"}>{preview.count}</strong>
            <p>{queueInfo[kind].description}</p><p className="ops-queue-detail">{preview.detail}</p>
            <span className="ops-link">Open queue</span>
          </Link>;
        })}
      </div>
    </section>
    <section aria-labelledby="admin-tools" className="admin-section">
      <div className="admin-section-heading"><h2 id="admin-tools">Administration tools</h2></div>
      <div className="ops-tool-grid">
        <Link className="ops-tool-card" href="/admin/orders" prefetch={false}><h3>Order inspection</h3><p>Review stored financial and delivery evidence.</p></Link>
        <Link className="ops-tool-card" href="/admin/products" prefetch={false}><h3>Product catalog</h3><p>Manage available products and fulfillment configuration.</p></Link>
        <Link className="ops-tool-card" href="/admin/catalog" prefetch={false}><h3>Catalog sync</h3><p>Inspect provider catalog mappings before applying changes.</p></Link>
        <Link className="ops-tool-card" href="/admin/nexus" prefetch={false}><h3>Supplier diagnostics</h3><p>Inspect the existing Nexus sandbox connection.</p></Link>
      </div>
    </section>
    <aside className="ops-boundary"><strong>Operational limits</strong><p>Review is not settlement, refund approval, order fulfillment or a supplier retry. No live balances or provider health are inferred from these records.</p></aside>
  </AdminWorkspace>;
}
