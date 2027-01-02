# V1 marketplace reconstruction

Baseline: verified release-branch commit eb0d507, successful V1 CI.

- One server-rendered navigation tree: desktop navigation and fixed four-item
  mobile bottom navigation, with safe-area padding and scroll clearance.
- Compact catalogue grid and game detail panel. Artwork is separate from names and
  descriptions; missing or failed artwork gets a neutral icon, not invented game art.
- Existing explicit HTTPS image URLs only, no credential-bearing URLs, CSS
  interpolation, referrer, proxy or new third-party service.
- Compact category directory and product rows with clear 44px selection targets.
  Unavailable categories remain non-interactive.
- Existing search, supplier mapping, prices, checkout and account authorization
  contracts are unchanged. No new service or provider is activated.
- Tests cover narrow-screen navigation clearance, media failure, invalid image
  URLs, long catalogue names, responsive grids and existing order integrity.
- Final logo, real product artwork acquisition, light/system themes and transaction
  templates are deferred; no production data, deployment or social assets.
