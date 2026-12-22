# Controlled provider sandbox verification

Status: preparation only; neither external sandbox is verified by the local
transport tests. Never use production API keys, shop tokens, Supabase
credentials, or real customer information. No production database, webhook
configuration, deployment, supplier order, charge or balance funding.

## Monnify

Official contracts:
- https://developers.monnify.com/docs/collections/quickstart
- https://developers.monnify.com/docs/collections/manage-payments/verify-transactions
- https://developers.monnify.com/blog/testing-pay-with-transfer-on-monnify-sandbox

Use Node 24 from a branch checkout. The isolated probe runs without Next.js
or Supabase. The application's server-only adapter uses the same transport.
It fixes the API origin to the sandbox, rejects redirects, and uses bounded
requests. It never prints secrets or raw responses. The normal CI workflow
uses only mock responses; do not add live secrets to it.

Set the following variables interactively in a trusted shell or a secure
sandbox-only secret store (do not paste values in a chat, shell history,
repository, or logs):

- CTU_MONNIFY_SANDBOX_API_KEY
- CTU_MONNIFY_SANDBOX_SECRET_KEY
- CTU_MONNIFY_SANDBOX_CONTRACT_CODE
- CTU_MONNIFY_SANDBOX_ACK=sandbox-only

Run `node tests/sandbox/monnify-probe.mjs auth` to authenticate only.
After authentication succeeds, `node tests/sandbox/monnify-probe.mjs initialize`
creates **one** unpaid synthetic NGN 100.00 checkout using a unique merchant
reference, then queries it independently by merchant and transaction identity.
No payment method is invoked; no actual funds should move. The redirect and
customer email are intentionally non-real example.invalid values. If the provider
rejects those values, stop and obtain an approved sandbox-only callback and
test identity; do not substitute the production URL or a real customer.

Retain synthetic merchant/transaction references in private test evidence.
If a response is lost, do not run initialize again for that attempt: use
`node tests/sandbox/monnify-probe.mjs verify` with
CTU_MONNIFY_SANDBOX_MERCHANT_REFERENCE and optional
CTU_MONNIFY_SANDBOX_TRANSACTION_REFERENCE. This looks up the existing test
transaction without creating a checkout. It compares both independently
retrieved identities, status and exact amounts; it does not credit any order.
Never use customer/production transaction references.

Completion/settlement, genuine signed webhooks, reversal and refund
semantics require separate sandbox evidence. Use the official sandbox
simulator only when explicitly authorized, never real payment credentials.

## Nexus

The existing legacy diagnostic expects GET /api/v1/sandbox. No independently
verified public provider contract or sandbox origin has been established.
Confirm the supplier's official sandbox origin outside this repository before
setting CTU_NEXUS_SANDBOX_ORIGIN (canonical HTTPS origin, no path) and
CTU_NEXUS_SANDBOX_ACK=verified-sandbox-origin, then run
`node tests/sandbox/nexus-probe.mjs`.

The request is unauthenticated, read-only, bounded, and refuses redirects.
A sandbox/non-real-money status response is an attestation only; it does not
prove a funding model or a safe order endpoint. Do not provide a shop token
or call any order endpoints until lookup-by-external-reference, enforced
pre-charge cost limits, currency, recipient mapping, and delivery identity
are independently proven. Nexus legacy submission and V1 actual dispatch
remain disabled.

## Paystack (second payment provider candidate)

Official contracts:
- https://paystack.com/docs/v2/api/transaction
- https://paystack.com/docs/developer-tools/api-keys/
- https://paystack.com/docs/payments/verify-payments/
- https://paystack.com/docs/payments/webhooks/

Paystack uses the same API origin for test and live traffic. The candidate
accepts only dedicated sk_test_ keys and verifies the response domain is test.
NGN amounts are converted exactly to integer kobo, the reference is
provider-namespaced (CTPS-...), and the checkout URL is restricted to the
authorization code on the official checkout host. No secrets or raw provider
responses are printed. The current application payment registry is deliberately
unchanged: SQL candidates 002–005 still enforce Monnify-specific evidence.
Do not offer Paystack checkout to customers until provider-neutral database
constraints, provider-bound idempotency, confirmation, refund and dispatch
contracts have been implemented and tested. Do not auto-switch providers
after an ambiguous or pending checkout; that risks double collection.

In a trusted shell, set CTU_PAYSTACK_TEST_SECRET_KEY to a dedicated test key
and CTU_PAYSTACK_TEST_ACK=test-only. Never put credentials into the repository,
production environment, CI output, or chat.

- `node tests/sandbox/paystack-probe.mjs initialize`: create one unpaid
  synthetic NGN 100.00 test checkout and verify its reference in the test
  domain. No payment submitted. The fictional email and callback may be
  rejected by provider policies; stop instead of replacing them with live ones.
- `node tests/sandbox/paystack-probe.mjs verify`: read the existing
  synthetic reference in CTU_PAYSTACK_TEST_REFERENCE at the fixed test amount.
  Use this after a lost initialization response; do not repeat that creation.
  A transaction amount is not actual receipts or settlement evidence.

The timestamped Paystack-Signature parser is a test-only contract,
supports a bounded rotation key set, checks exact raw bytes and a five-minute
window, and returns stable deduplication identity. No webhook endpoint exists,
no event is acknowledged, and no financial state can be credited. The
deprecated API-key-only signature is intentionally not supported. Obtain
separate test-mode webhook signing secrets and key IDs before actual signed
event delivery tests; validate provider-side verification and database inbox
deduplication before enabling any webhook.
