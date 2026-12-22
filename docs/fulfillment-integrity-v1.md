# V1 fulfillment integrity candidate

Status: isolated implementation foundation. No real supplier adapter is enabled,
no balance is funded, no webhook is acknowledged, no production migration or
deployment is authorized. Apply 001–004 only on disposable local databases.

## Safety contract

- Only a V1 single-item order with one confirmed Monnify payment, exact
  transaction and verified PAID observation, matching currency/amount, and
  no review/refund/reversal or other financial records can be claimed.
  A paid status alone is insufficient.
- The trusted backend selects an active mapping for the exact product, with
  matching NGN currency, compatible recipient field definitions, explicit
  region when required, and a strictly positive exact cost below order total.
  Numeric identifiers are intentionally narrowed to digits; no secret fields,
  arbitrary recipient keys, foreign currency conversion or multi-item orders.
- The local capacity row is a conservative spending ceiling, not proof of
  provider funds. No capacity is seeded. It must be reconciled by a future
  audited operator mechanism against actual supplier funds and commitments;
  validity is at most five minutes, and claims atomically decrement capacity.
  There is no automatic replenishment or release, including failures.
  Cost below revenue does not itself prove net profitability.
- A claim locks the order, checks evidence and mapping, reserves capacity,
  records immutable dispatch identity and recipient digest, and sets order
  processing in one transaction. No second claim for the same order, item or
  payment, including switching supplier after a lost response. Legacy requests
  block V1 claim. The external reference is unique and stable.
- A submission receipt cannot complete the order. Only an independent
  read-only lookup with exact provider reference, external reference, product,
  quantity, delivered quantity, cost, currency and recipient/region can
  complete it. Pending results stay pending; failure, partial delivery,
  mismatches and late conflicting observations enter review. Payment review
  or reversal also blocks completion. Once held, no automatic resolution.
  Review after completion preserves the order's historical completed status.
- Store minimized observations (no raw provider responses, recipient fields,
  gift-card codes or signatures); compare the digest of canonical JSONB
  recipient data. It is not encryption or anonymization. Keep it service-only. New table writes are restricted to private fixed-search-path functions with service-only invoker wrappers; the service role cannot directly mutate capacity, dispatches or observations.
- No automatic retries, rerouting, refunds or compensation. Missing or
  malformed responses leave the durable claim for investigation. Recovery
  uses the external reference to look up, never submit. A provider must
  support reliable read-only lookup by that reference, independently echo
  delivery identity and enforce the cost ceiling before charging.
- Legacy Nexus submit/status reconciliation and webhook routes fail closed.
  Existing read-only catalog sync remains unchanged. Do not use the old
  supplier adapter for V1. The new dependency-injected orchestration and
  service RPC store are not connected to any public route, worker or supplier.

## Release gates

Prove real provider behavior in controlled sandbox: external reference lookup,
maximum-cost enforcement, amount/currency units, recipient mapping and delivery
semantics, webhook authentication and replay behavior, and actual funding model.
Implement a controlled funding/reconciliation workflow (the service role has
trusted database access; no operator funding endpoint exists), durable
worker and review queue, monitoring, scheduled recovery, financial accounting
and refunds. Perform real multi-session PostgreSQL/Supabase tests for ordering,
same-order/cross-provider claims, capacity races, reference races, payment
reversal races and row privileges. Local PGlite and mocked adapter validation
do not establish actual provider or Supabase parity. Do not activate until
explicitly approved.
