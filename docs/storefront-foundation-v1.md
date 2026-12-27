# V1 storefront foundation

This increment updates the existing first-usable-release branch, not the
production site. It is not a commercial release or a provider activation.

## Presentation architecture

- The root marketplace introduces seven service families. The category
  directory is a typed presentation model, not an eligibility signal.
- Gaming routes preserve existing catalogue/checkout APIs and server-side
  product eligibility. Gaming can be browsed even when no products are listed.
  The other six categories are informational, have no purchase links or forms,
  and do not promise a launch date or supplier availability.
- A shared customer shell owns header, navigation, main landmark and footer.
  Existing account, authentication, gaming, checkout and order routes reuse
  it; administrative routes remain separate.
- The dark charcoal/lime accent direction is retained. Responsive layout,
  larger muted-text contrast, keyboard focus and skip navigation, consistent
  error/empty states, and reduced-motion preferences are initial design rules.
  A light theme, full component library, category-specific product/recipient
  models, markets, reseller/admin experiences and support remain later work.

## Boundaries and release checks

No SQL, payments, fulfilment, CI permissions, deployment configuration,
credentials, production database or supplier network operations change.
The existing gaming catalogue is still the only implemented browse collection;
the product storage model is intentionally not generalized in this increment.

The existing isolated HTTP/Chromium suite is extended to check category links
and inaccessible categories, catalogue empty/failure states, common layout
and keyboard bypass, responsive widths 320/390/768/1440px, and previous
checkout, exact total, order ownership, admin and disabled-webhook invariants.
The synthetic test fixture exposes a loopback-only catalogue-mode toggle.
No live supplier or payment data is used.

Manual visual and comprehensive accessibility testing, text zoom, real device
and browser diversity, real authentication and provider integration remain
required prior to activation. CI must verify this exact commit.
