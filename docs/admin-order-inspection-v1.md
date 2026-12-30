# V1 admin order inspection

Candidate 007 adds narrow read-only admin RPCs, using a verified authenticated
administrator at both the application and SQL boundaries. The list is bounded
by a 25+1 keyset page, with optional exact order number search; detail is a
single SQL snapshot of the existing conservative order state projection, order
items, payment records, transaction records, linked verification observations,
and refund records. Each list has an explicit bounded lookahead. Malformed
inputs fail closed; failures are not empty results. The SQL functions deny
anonymous, ordinary customers, service-role callers and unauthorized direct
private RPC calls. No customer recipient details, account identity, metadata,
checkout URLs, or raw provider payloads are returned.

Reconciliation here means inspecting internal evidence. A confirmed payment
projection is not a bank settlement, disbursement, revenue, or successful
refund. Unmatched events remain in the existing exception queues. The UI
links matched cases to read-only order inspection; only the existing revision-
bound acknowledgement is available in the queue. No new mutation, external
provider calls, automated retry, settlement import or refund approval.

Candidate 007 is **not applied to production**. Apply candidates 001–007 in
order only in disposable environments until the coordinated release gate.
The native PostgreSQL and isolated browser fixtures apply the new candidate.
The production schema, actual provider and bank settlement integration,
settlement import and controlled monetary remediation remain unverified.
