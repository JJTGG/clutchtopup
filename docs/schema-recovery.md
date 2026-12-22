# Database baseline recovery

Status: **not recovered or verified**. No migration in this repository should be
treated as a complete representation of the existing database. Do not run a
reset, push, migration, or test against the deployed project.

Obtain an authorized schema-only export of application-owned schemas from the
existing project using PostgreSQL 17-compatible tooling and a read-only database
connection. Prefer a dedicated read-only role; keep credentials out of Git,
shell history, and CI. Capture the installed extension versions and migration
history separately. Do not export application rows, auth users, or secrets.
Keep the raw schema export private until it has been reviewed for sensitive
function bodies, defaults, comments, security-definer privileges, and grants.

Review tables, types, sequences, constraints, indexes, functions, triggers,
policies, RLS flags, grants, and dependencies on managed schemas. A list of
table names or migration names alone is not a recoverable schema.

Validate a sanitized baseline by restoring it into a disposable local
Supabase/PostgreSQL environment matching the deployed major version; compare
the restored catalog with the source metadata and exercise authorization
boundaries with synthetic fixtures. Only then record the baseline and migration
strategy, without altering existing migration history. Production migration
requires separate authorization and a verified restorable backup.
