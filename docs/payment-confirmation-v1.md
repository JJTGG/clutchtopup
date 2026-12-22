# V1 payment confirmation and reconciliation candidate

Status: review candidate; not applied, deployed, or enabled. The existing
production database is not a test environment. Install candidates 001, 002, 003
in that order only in a disposable local reconstruction for validation.
The branch must not be deployed. `CTU_PAYMENT_CONFIRMATION_ENABLED=false`
by default; even if enabled, the provider adapter rejects live Monnify.

## Contract

- Accept only an HMAC-SHA512 signature over the original webhook bytes; compare
  in constant time and reject unsigned requests (including sandbox), malformed
  references, invalid UTF-8, and bodies over 64 KiB. Signed unrelated events
  are ignored. Signed collection notifications are hints, never proof of funds.
- Persist a source, body digest and two references before fetching the provider's
  transaction query. Persist neither raw payloads, signatures nor bank/customer
  details. Exact duplicate terminal deliveries do not query the provider again.
- Query by provider reference over the authenticated sandbox adapter. Require
  the independently returned merchant and transaction references, status,
  currency and exact amountPaid decimal; no fallback to supplied webhook
  fields, expected price or totalPayable. Node 24 preserves JSON numeric
  amount tokens. Reject unknown formats; no amount rounding.
- Service-only RPCs match a V1 claimed/ready payment to its locked order.
  Only exact PAID, NGN, matching amount and consistent pending state may change
  payment to confirmed and order to paid. Unique payment provider reference
  and financial transaction reference fence duplicate credit. Record exactly
  one confirmed payment transaction and its verification observation in the
  same SQL transaction. No supplier action is triggered.
- Pending observations remain retryable; non-PAID terminal/unknown states,
  under/overpayments, wrong currency, unknown or conflicting references,
  late settlements, and inconsistent internal state require review. A matched
  pending payment with prior review cannot subsequently auto-confirm. Never
  refund, reverse, reprice, or automatically resolve a review. Independent
  observations of an already-confirmed payment are checked against its
  existing financial record; review does not erase the original credit.
- Webhook returns 503 while disabled, pending or unable to persist/verify;
  returns 401 for malformed/authentication failures; acknowledges durably
  recorded terminal results. Service-only inbox and append-only observation
  grants; the legacy confirmation RPC is revoked for API roles.

## Operational boundary and release gates

The trusted server-only reconciliation entry point accepts references, not
amount or status, and follows the same verification contract. It is not an
operator interface, worker, scheduler, or automatic recovery mechanism.
Pending observations need durable retry/backoff, monitoring and alert routing;
review cases need authenticated operator controls, audited decisions and a
separate financial adjustment/refund contract. Provider transaction confirmation
is not settlement reconciliation: bank settlement reports, fees, payout
matching and double-entry accounting remain out of scope.

Monnify documents unsigned sandbox webhooks; this implementation intentionally
rejects them. Independently authenticated transaction queries are the intended
sandbox validation path. Validate a real signed delivery byte format and
provider query response/reference/status format before live enablement.
Require repeatable actual PostgreSQL multi-session race tests, Supabase
role/policy parity, real sandbox provider testing, safe rollout/rollback,
operational review/retry procedures, and explicit release approval.
Local PGlite tests exercise synthetic PostgreSQL roles and transactional
behavior; they do not establish production Supabase or provider parity.
