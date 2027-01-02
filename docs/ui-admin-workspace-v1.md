# V1 administrative workspace refinement

Baseline: verified release branch commit 9602945.

- Shared access-neutral administrative layout, skip link, desktop sidebar
  and compact responsive navigation for all seven admin routes. No provider
  or diagnostic link prefetch. Page and action guards remain in place.
- Review queue counts remain first-page counts with independent unavailable
  states; acknowledgment remains revision-bound and does not settle or retry.
- Read-only order inspection uses authoritative recorded totals and lifecycle
  labels. Reconciliation evidence remains distinct from bank settlement.
- Product and catalog requests no longer present query-string values as proof
  of completed writes. Existing mutation actions and forms are unchanged.
- Supplier diagnostics display the provider-reported currency alongside cost.
- Chromium fixtures exercise the guarded routes and unavailable-provider
  states. No live provider, database, or payment configuration is used.
