# Administration and operations UI V1

The guarded administration overview now displays the first page of the four
existing operation queues (25 records plus lookahead). Each queue can independently
fail without displaying a false zero. Counts are first-page counts, not global
financial totals, and acknowledged cases remain until their underlying state changes.
The current revision acknowledgement is displayed only from the RPC response;
query-string messages are advisory. Invalid queue kinds and cursors never reach the RPC.

The review interface exposes only the existing minimized case evidence and
revision-bound acknowledgement. There is no new order-wide admin lookup,
transaction mutation, financial reconciliation ledger, bank settlement
verification, balance dashboard, provider retry, or refund capability.
Navigation uses explicit links without prefetching supplier diagnostic or catalog
pages. Existing page and action guards and authenticated SQL authorization remain.

Tests use an isolated unmatched verification event, synthetic fixture credentials,
and a disposable PGlite database; no production database, supplier or payment
provider is contacted. The existing catalog and sandbox tools keep their
existing permissions and behavior. No SQL or environment changes are included.
