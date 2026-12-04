BEGIN;
DO $guard$
BEGIN
  IF current_database()<>'phoenix_canonical_dev'
    OR current_setting('phoenix.academic_learning_report_candidate',true) IS DISTINCT FROM 'isolated'
    OR (SELECT count(*) FROM canonical_migrations.applied)<>37
    OR NOT EXISTS (SELECT FROM canonical_migrations.applied
      WHERE migration_name='0037_scoped_public_id_projection_read_audit.sql') THEN
    RAISE EXCEPTION 'ACADEMY_REPORTS_ROLLBACK_REQUIRES_ISOLATED_CANONICAL_0037';
  END IF;
END
$guard$;
DROP FUNCTION academy.change_learning_report(text,text,uuid,uuid,uuid,text,text,uuid);
DROP FUNCTION academy.read_learning_report_workspace();
DROP FUNCTION academy.learning_report_rows(uuid);
COMMIT;
