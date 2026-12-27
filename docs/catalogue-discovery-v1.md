# V1 catalogue discovery and reusable storefront components

The approved design direction uses the charcoal/lime tokens, native semantic
controls, responsive layouts, and common section, search, empty/error and
product card components. Dark mode remains the only implemented theme. No
new visual assets or simulated products are provided; the existing catalogue
remains the source of product information.

## Discovery scope

- Homepage search submits a read-only GET request to /games. The input is
  explicitly scoped to game names/descriptions, not recipient identifiers.
- The gaming catalogue searches its existing retrieved active game rows; each
  game page searches only top-ups that passed the existing server eligibility
  and fulfillment-config filters.
- Search is literal, case-insensitive, Unicode-normalized, all terms required,
  with an 80-character bound. Duplicate q values, control characters and
  normalization expansion above the bound are rejected; invalid searches
  show no rows. Empty searches restore the collection.
- Search is not a global index or a database-side query. Existing API
  pagination/row limits still apply. Unsupported categories remain unavailable.
- Search terms are URL query parameters, so do not enter identity or recipient
  information. No new search analytics or provider communication is added.
- Result counts, empty, failed and invalid states are distinct. Product cards
  preserve catalogue currency and price; order creation revalidates server-side.

## Verification and release boundary

Unit, isolated HTTP and Chromium suites exercise literal and invalid queries,
no-match/clear flows, mobile layouts and unmapped-product exclusion, continuing
the existing checkout, order access and no-payment/dispatch assertions. The
fixture adds one unmapped synthetic product to challenge the eligibility filter.
No production database, SQL candidate, financial logic, supplier, deployment
configuration or secrets are modified.

Global cross-category indexing, pagination, theme preferences, account and
admin redesign, real provider activation, and comprehensive accessibility/device
validation are later milestones.
