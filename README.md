# ClutchTopUp

**Digital top-ups, built for a broader market.**

ClutchTopUp is a TGG HUB product evolving from a gaming-first top-up storefront toward a global digital top-up platform. Its intended scope includes gaming, mobile airtime, data, and utility top-ups.

[Existing public storefront](https://clutchtopup.vercel.app/) · [V1 development branch](https://github.com/JJTGG/clutchtopup/tree/v1/first-usable-release) · [TGG HUB](https://tgg-hub.vercel.app/)

> [!IMPORTANT]
> **Development status — pre-launch.** The public deployment is the earlier gaming-first storefront. The broader first usable release is being developed and validated separately. Live payment processing, supplier fulfillment, non-gaming categories, and production readiness must not be inferred from this repository, screenshots, or passing local tests. Do not place real orders for testing.

## Product preview

![ClutchTopUp's existing gaming-first homepage, with navigation and a browse-games action](https://raw.githubusercontent.com/JJTGG/JJTGG/1a3319bc2ef5a9becc05bbe4abfef544ecc2557a/assets/clutchtopup-gaming.jpg)

*Actual public storefront captured on December 28, 2026. This is the earlier gaming-first deployment, not the expanded V1 interface.*

## Product direction

| Category | Status |
| --- | --- |
| Gaming top-ups | Existing public storefront; live fulfillment not established by this documentation |
| Mobile airtime and data | Broader product direction |
| Utility top-ups | Broader product direction |
| Additional markets and providers | Planned, subject to integration and commercial validation |

The goal is a consistent ordering experience across digital products, with server-authoritative pricing, authorization, traceable payment confirmation, and controlled fulfillment. Provider coverage, currencies, supported regions, and commercial availability must be established through actual integration evidence.

## Repository and development

This default branch contains the earlier storefront implementation. The active engineering work for the first usable release lives on [`v1/first-usable-release`](https://github.com/JJTGG/clutchtopup/tree/v1/first-usable-release), including separate schema candidates, tests, and release gates.

| Area | Technology |
| --- | --- |
| Application | Next.js, React, TypeScript |
| Authentication and data | Supabase, PostgreSQL |
| V1 validation | TypeScript checks, Node test runner, disposable database and HTTP/browser fixtures |

The default branch contains storefront routes and application modules for account, catalog, orders, payments, and fulfillment. Their presence is not evidence that all workflows are enabled or ready for real transactions.

### Reproduce V1 engineering checks

Use a fresh local checkout without real credentials:

```bash
git clone --branch v1/first-usable-release https://github.com/JJTGG/clutchtopup.git
cd clutchtopup
```

Use the pinned Node.js and pnpm versions documented in the [V1 README](https://github.com/JJTGG/clutchtopup/blob/v1/first-usable-release/README.md). Then:

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
```

For additional integration and browser gates, follow the [V1 release-readiness documentation](https://github.com/JJTGG/clutchtopup/blob/v1/first-usable-release/docs/v1-release-readiness.md). Run only isolated, disposable development fixtures; never point tests or migrations at the deployed database.

## Engineering and launch readiness

- [V1 engineering checks — completed run](https://github.com/JJTGG/clutchtopup/actions/runs/52208308615) on commit `bdc3c7f18938` (December 28, 2026).
- [V1 integration audit](https://github.com/JJTGG/clutchtopup/blob/v1/first-usable-release/docs/v1-release-readiness.md) explains the tested boundaries and remaining acceptance gates.
- [Database baseline recovery](https://github.com/JJTGG/clutchtopup/blob/v1/first-usable-release/docs/schema-recovery.md) explains limitations and required restore verification.

Passing checks establish evidence for particular development scenarios only. Production activation remains withheld pending real provider sandbox verification, database/auth parity, migration and rollback validation, operational readiness, commercial/legal readiness, and explicit release authorization.

## Ownership

ClutchTopUp is developed under [TGG HUB](https://tgg-hub.vercel.app/).

This repository is publicly viewable; no open-source license is being granted by this README. Contact the project through TGG HUB for enquiries.
