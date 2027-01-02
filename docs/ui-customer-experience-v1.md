# V1 customer account and order history refinement

Baseline: verified release-branch commit a10baca.

- Keep existing authenticated, owner-scoped history and cursor pagination.
- Present order reference, exact stored amount and authoritative lifecycle
  status together, with responsive row layout and explicit payment caveat.
- Keep account details and existing sign-out action distinct from recent orders.
- Provide fixed official support links, without embedding customer or order data
  in external destinations; remind customers not to disclose credentials.
- Preserve empty, unavailable, invalid-link and access-denied states.
- No new authentication flows, database changes, payment or supplier activation.
  Password recovery and account changes require their own security milestone.
- Local Chromium verification includes four viewport widths, exact totals,
  authenticated support destinations, cross-account isolation and logout.
