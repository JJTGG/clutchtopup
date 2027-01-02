# V1 purchase experience refinement

Baseline: verified release-branch commit 976d28c.

- Single order form with compact product context. On wide screens the recipient
  and quantity fields sit alongside the estimated total and review; narrow
  screens preserve the same DOM reading order. The review contains the sole
  create-order action.
- The exact existing quote function and idempotency key are unchanged; invalid
  quantities expose an accessible invalid state and cannot enable submission.
- Guest checkout shows the listed unit price but does not render an order form.
- Order detail presents the authoritative stored amount before payment guidance,
  with separate payment/delivery tracking and recorded transaction history.
- No new payment methods, transactions, database migrations, providers or
  activation changes. Existing eligibility and state gates remain authoritative.
- Fixture-only Chromium covers the responsive layouts, invalid input, preserved
  recipient data/key, accurate totals, payment gate, order ownership and
  query-string spoofing; all production destinations remain isolated.
