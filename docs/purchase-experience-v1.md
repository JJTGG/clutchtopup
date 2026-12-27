# V1 checkout and payment-status experience

Checkout uses the existing product-specific fulfillment configuration and
server action. The review section displays the entered recipient fields,
quantity, exact integer-minor-unit quote and the distinction between estimate
and stored order amount. Recipient entries stay in the mounted form only; no
client storage, URLs, analytics, or additional fulfillment fields are created.
The live preview is explicitly unavailable without JavaScript; the native form
remains usable. The idempotency key is retained for the mounted product form,
including action errors.
Order creation is not payment. The authoritative SQL RPC still validates,
prices and creates the order; existing idempotency semantics remain unchanged.

The order tracking page separately shows received order, payment and delivery,
with conservative presentation for review, historical, and contradictory
states, a server reload link, and guidance not to pay again after verification
starts. The existing verified-email, server payment-flag, sandbox and order
eligibility checks remain in place; the view can only hide payment actions,
never grant eligibility. Payment initialization errors require a status refresh
before the button can be used again. Browser query parameters are never used to
infer payment confirmation. No checkout secret or provider reference is exposed.

The actual payment provider integration is unchanged (Monnify sandbox
initialization remains disabled by default; Paystack test adapter does not
become a selectable checkout). No supplier, payment, SQL candidate, provider
configuration or environment variable changes. Tests use only synthetic
loopback data and assert no payment or dispatch records. Real provider
verification, receipts/refunds, support and accessibility/device diversity
remain separate readiness work.
