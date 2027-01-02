import Link from "next/link";

const links=[
  {href:"/admin",label:"Overview"},
  {href:"/admin/operations",label:"Operations"},
  {href:"/admin/orders",label:"Orders"},
  {href:"/admin/products",label:"Products"},
  {href:"/admin/catalog",label:"Catalog sync"},
  {href:"/admin/nexus",label:"Supplier diagnostics"},
] as const;

export type AdminSection = typeof links[number]["href"];

export function AdminNavigation({current}:{current:AdminSection}) {
  return <nav className="admin-navigation" aria-label="Administration navigation">
    {links.map(({href,label})=><Link key={href} href={href} prefetch={false} aria-current={current===href?"page":undefined}>{label}</Link>)}
    <Link href="/account" prefetch={false} className="admin-exit">Customer account</Link>
  </nav>;
}
