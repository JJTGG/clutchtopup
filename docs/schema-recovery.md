# Database baseline recovery

Status: **application catalog recovered; isolated structural checks passed;
full Supabase restore still pending** (2026-12-22). No migration in this
repository should be treated as a complete representation of the deployed
database. Do not run a reset, push, migration, or integration test against the
deployed project.

An authorized, read-only catalog capture recovered application schema
definitions and metadata without exporting application rows, auth users or
secrets. The raw capture and local reconstruction harness are retained
privately, outside this public repository. The capture is not an atomic
snapshot, native pg_dump, production backup or migration.

A fresh, in-memory PostgreSQL 17 reconstruction matched the captured
application object definitions and effective table and public routine
privileges. Synthetic authentication stand-ins were used to exercise the
profile isolation boundary. The checks did not cover actual Supabase Auth,
managed extensions, full role membership/default privileges, concurrency,
payment processing or supplier execution.

## Remaining recovery gates

- Obtain a private, schema-only native export using PostgreSQL 17-compatible
  tooling and a read-only connection. Capture extension and migration history.
- Review the export for sensitive definitions and verify application-owned
  dependencies and grants; do not commit raw production metadata.
- Restore into disposable local Supabase infrastructure and compare its
  catalog, managed dependencies and authorization behavior.
- Test transaction and idempotency invariants using synthetic fixtures only.
- Establish a verified restorable backup and a migration strategy without
  altering existing migration history.

Production migration requires separate authorization and a verified restorable
backup. Keep database credentials out of Git, shell history and CI.
