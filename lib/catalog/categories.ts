// Presentation directory only. A browsable collection is not a promise of
// stock, a working payment method, or supplier readiness. Product eligibility
// remains authoritative in the existing server/SQL catalogue and checkout.
type Category = Readonly<{
  id: string;
  name: string;
  description: string;
} & ({ state: "browse"; href: "/games" } | { state: "unavailable" })>;

export const categories = [
  { id: "gaming", name: "Gaming", description: "Game credits and player top-ups.", state: "browse", href: "/games" },
  { id: "airtime", name: "Mobile airtime", description: "Mobile call and prepaid credit.", state: "unavailable" },
  { id: "data", name: "Mobile data", description: "Internet bundles for mobile networks.", state: "unavailable" },
  { id: "gift-cards", name: "Gift cards & vouchers", description: "Digital codes and prepaid vouchers.", state: "unavailable" },
  { id: "utilities", name: "Utilities", description: "Eligible household and utility payments.", state: "unavailable" },
  { id: "connectivity", name: "Connectivity", description: "Internet and other connectivity services.", state: "unavailable" },
  { id: "mobility", name: "Mobility & transit", description: "Eligible transport and mobility value.", state: "unavailable" },
] as const satisfies readonly Category[];

export type MarketplaceCategory = Category;
