-- Remove the isolated projection while retaining all Canonical learning evidence.
BEGIN;

DO $guard$
BEGIN
  IF current_database()<>'phoenix_canonical_dev'
    OR current_setting('phoenix.academic_guardian_operations_candidate',true) IS DISTINCT FROM 'isolated'
    OR (SELECT count(*) FROM canonical_migrations.applied)<>37
    OR NOT EXISTS (SELECT FROM canonical_migrations.applied
      WHERE migration_name='0037_scoped_public_id_projection_read_audit.sql') THEN
    RAISE EXCEPTION 'ACADEMY_GUARDIAN_OPERATIONS_ROLLBACK_REQUIRES_ISOLATED_CANONICAL_0037';
  END IF;
END
$guard$;

DROP FUNCTION academy.read_guardian_learning();
COMMIT;
