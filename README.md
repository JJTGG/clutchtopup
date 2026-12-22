# ClutchTopUp

The first usable release is developed on `v1/first-usable-release`.

## Engineering checks

Use Node.js 24.24.0 (see `.node-version`) and pnpm 11.25.0 (see
`package.json`). Once installed:

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
```

The unit tests run with Node's built-in test runner and do not contact external
services. Type checking is not a replacement for a production build or a
database integration test.

Do not copy live credentials into a development checkout. Run the application
only with isolated development credentials and a disposable local database.
See [schema recovery](docs/schema-recovery.md) for the database baseline gate.

Automatic Git deployments are disabled for this development branch through
`vercel.json`. Do not manually deploy it or merge it into main until release
gates are satisfied and deployment is authorized.

## Integrated V1 release gate

See [V1 release readiness](docs/v1-release-readiness.md). To run the
compiled application against the disposable loopback fixture with all
payment and supplier actions disabled:

```sh
bash tests/browser/run-local.sh
```

Do not run the fixture using real credentials. Passing the local gate does
not authorize production activation.
