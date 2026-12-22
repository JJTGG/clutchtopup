# V1 payment initialization candidate

The SQL candidate is not a migration and must not be applied to production.
Apply candidates 001 and 002 in order only to an isolated database. Candidate
001 now marks orders created by the V1 contract; unmarked historical orders
must be reconciled, not implicitly upgraded. The legacy payment entry points
are revoked in candidate 002 and require coordinated cutover/rollback.

## Behavior

- Payment initialization is disabled unless explicitly enabled with
  `CTU_PAYMENT_INITIALIZATION_ENABLED=true`, and live Monnify initialization
  is additionally blocked in code. Do not enable even sandbox initialization
  in a deployment until confirmation and reconciliation are implemented.
- The trusted application resolves the authenticated user with verified email,
  and the service-only invoker RPC checks order ownership. No customer can call
  the claim/finalize RPCs directly. Guest checkout without verified email cannot
  initialize Monnify payment.
- One V1 initialization is permitted per order (irrespective of browser
  refresh or request keys). The order lock and partial unique index protect
  reservation. The committed claim includes the full stable merchant reference
  before any provider request. An existing non-ready claim, expired checkout,
  legacy payment, or terminal status blocks further initialization. No lease
  expiry, blind retry, reset, or automatic replacement is permitted.
- Finalization binds the provider's echoed merchant reference, transaction
  reference and exact checkout URL; changing either reference or URL after
  finalization fails. Existing provider-reference uniqueness remains enforced.
  The initial database status stays pending; initialization never confirms
  payment, writes financial transactions, or calls a supplier.
- The supported candidate currency is NGN. The amount is decimal text and
  must round-trip at the numeric API boundary; 999999999999.99 is a technical
  precision bound, not a provider limit, commercial approval, or recommended
  transaction amount. Set operational monetary limits before launch.

## Uncertainty and remaining gates

The provider call is outside the database transaction. A process crash before
or after sending a provider request can strand a claim. This is intentional:
reconciliation must prove outcome before any replacement attempt. No claim
that Monnify deduplicates requests is made. A completed initialization's URL is
reused only within a conservative 40-minute window measured from claim time.
The provider response is not proof of payment.

Verify the precise live hosted-checkout domain and Monnify reference/URL
formats using authorized sandbox fixtures and provider documentation; unexpected
forms fail closed. See the [Checkout API](https://developers.monnify.com/docs/collections/one-time-payments/checkout-api)
and [Quickstart](https://developers.monnify.com/docs/collections/quickstart).

Confirmation, durable webhook ingestion, exact verification, late/duplicate
settlement accounting, financial ledger, and supplier execution isolation are
separate mandatory release gates. The legacy webhook path is not approved for
use by this candidate. Production backup, multi-session race tests, Supabase
role/API parity, and coordinated deployment/rollback are still required.

Tests use a synthetic provider, synthetic schemas and in-memory PostgreSQL 17.
The same database contract is run separately against the privately recovered
application catalog. These tests make no live or sandbox provider calls.
