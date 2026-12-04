BEGIN;
DO $guard$
BEGIN
  IF current_database()<>'phoenix_canonical_dev'
    OR current_setting('phoenix.academic_student_feedback_candidate',true) IS DISTINCT FROM 'isolated' THEN
    RAISE EXCEPTION 'ASKWISE_STUDENT_FEEDBACK_ROLLBACK_REQUIRES_ISOLATED_CANONICAL_0037';
  END IF;
END
$guard$;

DROP FUNCTION IF EXISTS academy.list_askwise_student_mistakes();
DROP FUNCTION academy.list_askwise_student_feedback(uuid);
COMMIT;
