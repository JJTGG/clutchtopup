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
