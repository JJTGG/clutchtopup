# V1 order lifecycle and operations

Status: isolated review candidate. No production changes, deployments, or
provider calls. Apply candidates 001–005 together only in a disposable database.

## Customer history and detail

- Use authenticated, ownership-scoped RPCs, even for users with admin roles.
  The account and storefront link to order history, paginated by stable
  created-at/UUID keyset (25 per page); detail shows up to 100 items and the
  latest 50 transaction records. Cursor timestamps preserve microseconds.
- A shared database projection derives payment and delivery status from V1
  evidence, not the raw order status or a legacy fulfillment record. Historical
  or contradictory records are explicitly unverified/requiring review; raw
  transaction states are records, not proof of bank settlement or refunds.
- Checkout is available only for an unstarted order or an existing safe
  unexpired checkout with no verification event. The service-only claim
  wrapper rechecks this under the order lock; finalization refuses to publish a checkout if a verification event or review arrived during initialization. UI flags are not authorization.
  Pending/ambiguous or reviewed payment cannot expose checkout again. No
  live checkout has been enabled; already issued provider URLs cannot be revoked
  by this code.
- Currency and amounts are exact decimal strings. No customer access to raw
  provider references, recipient data, supplier balances, digests, raw payment
  or fulfillment metadata, or review evidence. No customer/admin direct table
  access to the eight lifecycle tables; admin RLS policies previously permitted
  direct order updates. Service-role permissions retain their trusted boundary.

## Administrative work queues

Four bounded keyset queues: unresolved payment verification events (including
unmatched events), payment checkout claims, pending/reviewed supplier
dispatches, and paid orders awaiting dispatch. Each case includes minimized
operational evidence and a stored revision timestamp/state. Recheck
administrator authorization at the application and database boundaries.
Acknowledge only a current case revision, using the authenticated user as actor.
Same-revision replay is idempotent; a changed revision must be reviewed again.
Acknowledgement is append-only and does not remove cases from the queue, resolve
exceptions, change order or transaction status, fund a wallet, retry supplier
calls, or issue refunds. No free-text notes or automated operator actions.

Review events correlated by merchant reference block further payment or
supplier transitions even if the observation could not resolve a payment ID.
Active refund records also hold payment or supplier transitions even when no reversal transaction exists. This revises candidates 003/004 before release; no candidate has been applied
to production. Existing completed order history is preserved.

## Remaining release gates

Actual PostgreSQL multi-session testing of races and Supabase auth/role parity,
full browser end-to-end tests, coordinated migration/application cutover,
verified provider sandbox adapters and funds, durable workers, monitoring,
operator evidence inspection and audited exception resolution/refunds, ledger
and settlement reconciliation. The queues are a review interface, not an
automatic financial operations system.
