-- Isolated rollback for askwise-attempt-media.sql. The immutable attempt
-- payload and the separately managed private media bytes are intentionally
-- retained; this file removes only the candidate's SQL functions.
BEGIN;

DO $rollback_guard$
DECLARE
  v_ledger_count integer;
  v_last_migration text;
BEGIN
  IF current_database() <> 'phoenix_canonical_dev'
     OR current_setting('phoenix.academic_attempt_media_candidate', true)
          IS DISTINCT FROM 'isolated' THEN
    RAISE EXCEPTION 'ACADEMIC_ATTEMPT_MEDIA_ROLLBACK_REQUIRES_ISOLATED_CLUSTER';
  END IF;
  IF to_regclass('canonical_migrations.applied') IS NULL THEN
    RAISE EXCEPTION 'CANONICAL_MIGRATION_LEDGER_MISSING';
  END IF;
  SELECT count(*), max(migration_name)
    INTO v_ledger_count, v_last_migration
    FROM canonical_migrations.applied;
  IF v_ledger_count <> 37
     OR v_last_migration <> '0037_scoped_public_id_projection_read_audit.sql'
     OR NOT EXISTS (
       SELECT FROM canonical_migrations.applied
       WHERE migration_name='0037_scoped_public_id_projection_read_audit.sql'
     ) THEN
    RAISE EXCEPTION 'ACADEMIC_ATTEMPT_MEDIA_ROLLBACK_REQUIRES_EXACT_CANONICAL_0037';
  END IF;
END
$rollback_guard$;

DROP FUNCTION academy.list_askwise_student_media(uuid);
DROP FUNCTION academy.read_askwise_attempt_media(uuid);
DROP FUNCTION academy.submit_askwise_attempt_media(uuid,uuid,uuid,uuid,text,text,text,integer,uuid);
DROP FUNCTION academy.can_access_askwise_attempt_media_assignment(uuid);

COMMIT;
