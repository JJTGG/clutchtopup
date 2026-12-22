# First usable release — integration audit

Decision: **NO-GO for production activation.** The branch is an isolated V1
foundation, not a released or revenue-generating platform. No real payment,
supplier charge, provider funding, migration or deployment is authorized.

## Combined integration corrections

- Recovered catalog RLS grants deny ordinary shopper access to supplier
  mappings. Candidate 006 returns only eligible product IDs through a
  private fixed-search-path function and narrow invoker wrapper. Active
  products/games/providers, NGN, positive margin and exact-cent supplier
  mapping costs are prerequisites. This is catalog eligibility, not live
  availability, funding or a profitability guarantee.
- Permanent-account checkout (verified email in the server action/UI);
  authenticated anonymous users cannot create or read orders or operate queues
  through V1 RPCs. The database requires the Supabase JWT is_anonymous claim
  to be false. Login return is limited to the exact local checkout UUID or
  account. No anonymous signup on checkout.
- NGN and provider amount limits are enforced at creation and presentation;
  digit-only numeric identifiers match fulfillment's conservative V1 contract.
  Exact integer-cent checkout estimates, server-issued per-render request key,
  validation of reserved and malformed catalog fields, and a single changing
  total avoid the misleading old fixed-quantity summary. Server order price
  remains authoritative; review current order total before payment.
- Earlier candidates are intentionally revised before any release; always
  validate the full current 001–006 chain as a unit, not individual historical
  copies. Do not apply to production.

## Reproducible local checks

Run `pnpm check` with the pinned Node/pnpm tools. From a checkout with no real
credentials or .env files and installed dependencies, run:

```sh
bash tests/browser/run-local.sh
# Browser gate (install in a fresh Python virtual environment):
python -m pip install --only-binary=:all: --no-deps -r tests/browser/requirements.txt
python -m pip check
python -m playwright install --with-deps chromium
bash tests/browser/run-local.sh browser
```

The runner binds only loopback, starts fresh synthetic PGlite and a minimal
Supabase HTTP shim, builds and starts Next with placeholder credentials and
disabled payment flags, then disposes both processes. HTTP smoke posts actual
server-action forms and exercises catalog, account authentication, order
creation, exact price, history, cross-account denial, admin authorization and
disabled webhooks; it asserts one order, zero payments and zero dispatches.
The shim is not real Supabase Auth/PostgREST. The HTTP run passed with
85 local tests and 10 cumulative recovered-schema scenarios. The separate browser CI job installs pinned Playwright and its matching
Chromium binary, then runs the same application against a fresh fixture.
The browser result must be verified from CI logs; an operating-system
Chromium override is optional for local runs. The tests do not use or fund
any supplier. Build-only and local simulated role tests are necessary,
not sufficient.

## Release gate register

| Gate | State | Evidence / remaining work |
|---|---|---|
| Pinned tooling, TypeScript, unit/contract tests | Local pass | CI must repeat the exact branch commit |
| Combined schema, application build, HTTP integration | Local pass | PGlite + synthetic HTTP/auth; no Supabase parity |
| Browser end-to-end and real auth | Awaiting browser CI evidence | Chromium setup is automated; real Auth settings, signup confirmation and session expiry/logout remain unverified |
| Actual multi-session PostgreSQL | Awaiting native CI evidence | Disposable PostgreSQL 17 service; role/RLS parity against recovered schema and additional races remain open |
| Migration and rollback | Blocked | Recover baseline again before cutover; reviewed migration packaging, backup/restore, privileges and compatibility |
| Live payment readiness | Blocked | Independent real sandbox verification, signed fixtures, settlement/reversal evidence, merchant compliance, production approval |
| Supplier readiness | Blocked | Verified sandbox adapter, external ID lookup, cost ceiling, real availability, funding and spend limits; no adapter registered |
| Operations and customer support | Blocked | Durable retries, alerts, operator exception resolution, refunds, audit and reconciliation |
| Legal/commercial readiness | Blocked | Supplier and payment contracts, consumer policies, privacy, net economics and refund obligations reviewed separately |
| Deployment/launch | Withheld | Explicit approval, successful gates, safe cutover; main and deployment settings remain untouched |

Do not equate passing tests, a green CI workflow or successful compilation with
payment or financial production readiness. No deadline or revenue projection
is inferred from the local milestone.

## Native PostgreSQL contention gate

The branch CI now includes a separate native PostgreSQL 17 job. The service
uses a fresh synthetic database, local container socket, no exposed host
port, no production credentials, and no provider network calls. The major
image tag tracks PostgreSQL 17 patch updates; the job prints the actual
server version. The test refuses to operate outside its designated CI
service or against a nonempty fixture schema.

Each contested action uses two independent PostgreSQL sessions. The first
holds its transaction open; the second must be observed waiting on that
specific backend through `pg_blocking_pids` before the first commits. A
timeout or unexpected error fails the gate instead of counting a serial
execution as a concurrency pass. Cases include order replay and conflicting
keys, duplicate payment claims, same/distinct inbox confirmation, cross-order
provider-reference collision and retry, shared capacity, cross-provider
dispatch, and repeated delivery verification. All balances and identities are
synthetic. The workflow definition and Python harness receive static checks;
native results must be verified from the completed job logs.

Payment review hardening candidate: verification enqueue and reconciliation
resolve the durable merchant identity and serialize with order/payment locks
before touching the inbox. Known pending verification prevents new dispatch
and temporarily defers supplier completion; identity mismatch binds the
expected payment, not the response merchant. Native contention regressions
cover review-first and claim-first orderings and require CI evidence.
The claim-to-external-call boundary remains open: an already committed claim
cannot atomically prevent a later exception from arriving during a network
request. No live supplier adapter is enabled, no capacity is automatically
released, and provider sandbox verification and recovered Supabase parity
remain outstanding.

## External sandbox probes

A standalone Monnify probe uses the same HTTP transport as the application's
server-only payment provider. It is not a database integration and cannot
select the live Monnify host. See [the sandbox runbook](provider-sandbox-verification.md).
Nexus has a separate unauthenticated, read-only status attestation probe;
the configured origin must be independently confirmed as the supplier's
sandbox. Neither probe submits any supplier order or attempts payment.
Fixture tests verify transport behavior, not external service availability.
Actual sandbox credentials and the verified Nexus origin are required before
external claims can be marked passed.

Paystack is a second, test-mode payment provider candidate alongside Monnify.
Its transport, timestamped webhook contract and standalone probe are not
registered for customer checkout: existing financial SQL is Monnify-specific.
Both providers require dedicated test credentials, external test evidence, and
provider-neutral financial state-machine changes before customer activation.
