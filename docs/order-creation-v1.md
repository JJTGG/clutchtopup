# V1 order creation candidate

The checkout action targets the versioned order RPC exclusively. It fails
closed when the new contract is absent; do not deploy this branch until the
database and application cutover are explicitly authorized and coordinated.

The checked-in SQL in `db/candidates/` is a review candidate, **not a migration**
and must not be run on any deployed database. It requires the existing unique
owner/request-key index, which is checked before installation. The candidate
revokes the legacy order RPC from application roles in the same transaction.
Applying it alone would break legacy checkout, so the cutover needs a tested
maintenance/rollback plan and a restorable backup. Managed auth, role grants,
and API schema exposure require validation on a disposable Supabase instance.

## Contract and bounds

- A caller's authenticated identity scopes the request key. Same key plus
  identical product, quantity and recipient JSON returns the original order
  and current status, without checking current product price or availability.
  Different purchase details with the same key fail closed.
- A new order uses server-side price, active game/product/provider and an
  available mapping; recipient data is validated against the product config.
  Header, single item and recipient row are written atomically as a pending
  order. Returned monetary values are decimal strings, not JS numbers.
- Quantity 1–100 is a provisional technical guardrail, not approved commercial
  limits. Request keys are bounded ASCII identifiers; recipient field names,
  counts, values and configured field types are bounded. Form duplicates and
  files are rejected before account creation. Raw database errors are hidden.
- The owner/key uniqueness guarantee is per authenticated user; new guest
  sessions or new keys represent different requests. A mapping is not a
  supplier reservation, proof of available funds, price quote, or guarantee
  of successful fulfillment. Payment timing/quote expiry, provider constraints,
  rate limits, and transaction transitions beyond new pending orders remain
  separate release gates.

## Verification

`pnpm check` includes integration tests using an in-memory PGlite PostgreSQL 17
engine and a synthetic schema fixture. The same contract is exercised against
the private recovered application catalog separately. No credentials, external
services, or production databases are used. Concurrent multi-session races,
real Supabase Auth/PostgREST integration, payments, and supplier calls are not
covered by this single-backend test, and remain mandatory release checks.
