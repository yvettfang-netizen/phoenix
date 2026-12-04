# Nova Hall Canonical migration 0046

`0046_nova_hall_teaching.sql` installs the teaching functions and tables for scheduling, attendance, assignments, review, audio references, reports, and guardian projections. It also adds an explicit Nova Hall identity entitlement over the existing Canonical identity mapping. The migration requires the current, byte-exact `0001`–`0037` ledger. It skips reserved numbers without applying the unrelated `0038`–`0045` candidates. The unnumbered Academic Studio candidates retain their isolated-only installation guards.

Generate and compare the source inventory from the repository root.

```sh
node database/canonical/migration-manifests/build-0046-nova-hall-teaching.mjs --check
```

The manifest records the exact SQL digest, an aggregate digest of every predecessor name and checksum, and the ordered input source digests. The build includes the teaching dependencies and leaves the independent C0 assessments experiment out of this migration.

## Apply to the verified target

Take a restorable database backup and rehearse this release against an isolated copy of the target before changing the application route. Obtain the database and cluster identifiers from a verified connection to that target, for example with the following read-only PostgreSQL query.

```sql
SELECT current_database() AS database,
  (SELECT oid FROM pg_catalog.pg_database WHERE datname=current_database()) AS database_oid,
  (SELECT system_identifier FROM pg_catalog.pg_control_system()) AS system_identifier;
```

Store the target configuration outside the release. It has six fields. `host` is the verified PostgreSQL endpoint or the path to its local Unix socket directory. `port` is an integer. `user` is the existing migration principal that owns `canonical_migrations.applied` and is authorized to change the underlying schema and read `pg_control_system()`. `database` is the database name. `databaseOid` and `systemIdentifier` are decimal strings. Supply PostgreSQL credentials through the established service environment or a restricted `PGPASSFILE`.

```sh
CANONICAL_PG_DRIVER_MANIFEST=/opt/novahall/dependencies/package.json \
  node database/canonical/migration-manifests/apply-0046-nova-hall-teaching.mjs \
  --apply /etc/novahall/canonical-migration-target.json
```

The runner checks the packaged SQL digest, database identity, writable-primary status and ledger ownership. PostgreSQL serializes the schema and ledger change under the Canonical migration lock. The SQL refuses missing or changed baseline hashes, an existing or partial teaching candidate, and known overlaps in the underlying Learning authorization functions. On success the ledger has 38 entries, with `0046_nova_hall_teaching.sql` as the latest entry. Applying the same release again verifies the digest and installed entry points before skipping. A failed transaction rolls back both the schema and ledger change.

The migration creates no roster, role grant, Core account, teacher assignment, consent, or lesson. Enable the application after the independent Canonical app and binder logins pass startup checks and the designated operator binds the approved real identities under existing business records. If the application switch fails, leave the data intact and restore the previous application routing. If a database recovery is necessary, use the tested backup and preserve post-cutover business writes before any database restore. The isolated candidate rollback SQL targets disposable fixtures.
