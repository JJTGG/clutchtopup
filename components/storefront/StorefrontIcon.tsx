type IconName = "marketplace" | "gaming" | "orders" | "account" | "airtime" | "data" | "gift-cards" | "utilities" | "connectivity" | "mobility" | "arrow";

/** Small, original line icons. Labels outside the SVG provide accessible names. */
export function StorefrontIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, React.ReactNode> = {
    marketplace: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    gaming: <><path d="M7 7h10a4 4 0 0 1 3.8 3l1.1 5a3 3 0 0 1-5 3l-2.4-3H9.5l-2.4 3a3 3 0 0 1-5-3l1.1-5A4 4 0 0 1 7 7Z" /><path d="M6 11h4m-2-2v4m7 0h.01m3-2h.01" /></>,
    orders: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6m-6 4h6" /></>,
    account: <><circle cx="12" cy="8" r="3.5" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    airtime: <><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M10 18h4" /></>,
    data: <><path d="M4 20v-4m5 4v-8m6 8V8m5 12V4" /></>,
    "gift-cards": <><rect x="3" y="7" width="18" height="14" rx="2" /><path d="M12 7v14M3 12h18M12 7C5 8 5 1 9 3c2 1 3 4 3 4Zm0 0c7 1 7-6 3-4-2 1-3 4-3 4Z" /></>,
    utilities: <path d="m13 2-9 12h7l-1 8 10-12h-8l1-8Z" />,
    connectivity: <><path d="M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0m-9 4a4 4 0 0 1 6 0" /><circle cx="12" cy="21" r=".5" /></>,
    mobility: <><rect x="4" y="3" width="16" height="16" rx="3" /><path d="M4 11h16M8 19l-1 3m9-3 1 3M8 15h.01m8 0h.01" /></>,
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  };
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
