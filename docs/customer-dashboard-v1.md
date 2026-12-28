# V1 customer dashboard and history

The account page now displays verified-session email and verification status,
five recent orders from the existing owner-scoped customer_orders_v1 RPC, and
a sign-out action. No new profile, password-change, wallet, marketing,
customer management, or financial summary data is requested or stored.
An unavailable history is distinct from an empty history. Sign-out errors
are surfaced on the login page, even when the SDK clears local cookies,
and are not treated as confirmed remote revocation. Email verification status is derived
from the authenticated server response, never from query params.

Order history retains the existing bounded keyset pagination (25 displayed,
one lookahead). Malformed cursors are rejected before querying. Order numbers
link to existing owner-only order detail and its transaction records. Order
totals are explicitly order amounts, not spending or settlement. Dates are
shown in UTC. History and detail share conservative status labels, including
contradictory or legacy records; there are no payment actions in the list.
No provider identifiers or recipient details are added to the dashboard.

Read-only UI and isolated test fixture changes only, except existing sign-out
error handling and presentation-only status labels. No SQL, payment provider,
supplier, environment, deployment, or production database changes. Account
editing, password recovery, preferences, receipt generation, and support cases
require separate contracts and remain outstanding. Full release validation
and real authentication/provider testing are not implied by isolated fixtures.
