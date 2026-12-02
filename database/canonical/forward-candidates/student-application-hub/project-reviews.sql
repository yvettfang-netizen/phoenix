BEGIN;

-- The trusted provisioning path grants approval to an existing scoped assignment.
-- Ordinary project access and a project manager title alone confer no approval.
CREATE TABLE service.student_hub_project_approval_assignments (
  assignment_id uuid PRIMARY KEY REFERENCES service.student_hub_assignment_org(assignment_id)
);
CREATE TABLE service.student_hub_project_reviews (
  review_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(review_id)),
  snapshot_id uuid NOT NULL REFERENCES service.student_hub_project_snapshots,
  revision integer NOT NULL CHECK (revision>0),
  content jsonb NOT NULL,
  reviewer_id uuid NOT NULL REFERENCES auth.principals(principal_id),
  reviewer_person_id uuid NOT NULL REFERENCES core.people(person_id),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(snapshot_id,revision)
);
CREATE TABLE service.student_hub_project_review_approvals (
  review_id uuid PRIMARY KEY REFERENCES service.student_hub_project_reviews,
  approver_id uuid NOT NULL REFERENCES auth.principals(principal_id),
  approver_person_id uuid NOT NULL REFERENCES core.people(person_id),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE service.student_hub_project_approval_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE service.student_hub_project_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE service.student_hub_project_review_approvals ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_hub_project_approval_assignment_immutable
  BEFORE UPDATE OR DELETE ON service.student_hub_project_approval_assignments
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();
CREATE TRIGGER student_hub_project_review_immutable BEFORE UPDATE OR DELETE ON service.student_hub_project_reviews
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();
CREATE TRIGGER student_hub_project_review_approval_immutable BEFORE UPDATE OR DELETE ON service.student_hub_project_review_approvals
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();

CREATE FUNCTION service.student_hub_review_content_valid(p_content jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog
AS $fn$
DECLARE item jsonb;
BEGIN
  IF jsonb_typeof(p_content) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF (p_content - ARRAY['summary','items']) <> '{}'::jsonb
    OR jsonb_typeof(p_content->'summary') IS DISTINCT FROM 'string'
    OR length(btrim(p_content->>'summary')) NOT BETWEEN 1 AND 4000
    OR jsonb_typeof(p_content->'items') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(p_content->'items') NOT BETWEEN 1 AND 20 THEN RETURN false; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_content->'items') LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF (item - ARRAY['title','sourceUrl','assessment']) <> '{}'::jsonb
      OR jsonb_typeof(item->'title') IS DISTINCT FROM 'string'
      OR length(btrim(item->>'title')) NOT BETWEEN 1 AND 240
      OR jsonb_typeof(item->'assessment') IS DISTINCT FROM 'string'
      OR length(btrim(item->>'assessment')) NOT BETWEEN 1 AND 1600
      OR jsonb_typeof(item->'sourceUrl') IS DISTINCT FROM 'string'
      OR length(item->>'sourceUrl') > 2048
      OR (item->>'sourceUrl') !~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$'
      OR strpos(item->>'sourceUrl',chr(92)) > 0 THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END
$fn$;

CREATE FUNCTION education.student_hub_project_review(
  p_student_public_id text,p_project uuid,p_snapshot uuid,p_operation text,
  p_expected_revision integer,p_review uuid,p_content jsonb,p_staff_org uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE snapshot service.student_hub_project_snapshots%ROWTYPE;
  review service.student_hub_project_reviews%ROWTYPE;
  approved_at timestamptz;
  already_approved boolean:=false;
  is_staff boolean:=auth.current_channel()='ADVISOR';
  result text:='DENY'; reason text:='STUDENT_HUB_PROJECT_REVIEW_DENIED'; payload jsonb;
BEGIN
  <<decision>>
  BEGIN
    IF p_operation IS NULL OR p_operation NOT IN ('GET','REVIEW','APPROVE') OR NOT auth.write_context_is_live() THEN
      EXIT decision;
    END IF;
    SELECT s.* INTO snapshot FROM service.student_hub_project_snapshots s
    JOIN integration.public_ids i ON i.canonical_id=s.student_person_id AND i.entity_kind='STUDENT_PROFILE'
    WHERE s.snapshot_id=p_snapshot AND s.project_id=p_project AND s.family_id=auth.current_family_id()
      AND i.public_id=p_student_public_id;
    IF NOT FOUND OR (p_operation<>'GET' AND is_staff IS NOT TRUE) THEN EXIT decision; END IF;

    -- Coordinate review mutations and reads with sharing, withdrawal and replacement.
    PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||snapshot.student_person_id::text,0));
    IF (education.student_hub_project_snapshot(p_student_public_id,p_project,p_snapshot,'GET',NULL,NULL,p_staff_org,NULL)
      ->>'status') IS DISTINCT FROM 'ALLOW' THEN EXIT decision; END IF;

    IF p_operation<>'GET' AND NOT EXISTS (
      SELECT FROM service.project_assignments a
      JOIN service.student_hub_assignment_org o ON o.assignment_id=a.project_assignment_id
      WHERE a.service_project_id=p_project AND a.principal_id=auth.current_principal_id()
        AND o.organization_id=p_staff_org
        AND a.status='ACTIVE' AND a.valid_from<=clock_timestamp()
        AND (a.valid_until IS NULL OR a.valid_until>clock_timestamp())
        AND CASE p_operation
          WHEN 'REVIEW' THEN a.assignment_role IN ('SPECIALIST','PROJECT_MANAGER','PROJECT_OWNER')
          WHEN 'APPROVE' THEN a.assignment_role IN ('PROJECT_MANAGER','PROJECT_OWNER') AND EXISTS (
            SELECT FROM service.student_hub_project_approval_assignments allowed WHERE allowed.assignment_id=a.project_assignment_id
          )
          ELSE false
        END
    ) THEN EXIT decision; END IF;

    SELECT r.* INTO review FROM service.student_hub_project_reviews r WHERE r.snapshot_id=p_snapshot
      ORDER BY r.revision DESC LIMIT 1;
    IF p_operation='GET' THEN
      SELECT a.approved_at INTO approved_at FROM service.student_hub_project_review_approvals a WHERE a.review_id=review.review_id;
      IF review.review_id IS NULL OR (is_staff IS NOT TRUE AND approved_at IS NULL) THEN
        result:='NOT_FOUND'; reason:='STUDENT_HUB_PROJECT_REVIEW_NOT_FOUND'; EXIT decision;
      END IF;
    ELSE
      IF p_expected_revision IS NULL OR p_expected_revision<>coalesce(review.revision,0) THEN
        result:='CONFLICT'; reason:='STUDENT_HUB_PROJECT_REVIEW_STALE'; EXIT decision;
      END IF;
      IF p_operation='REVIEW' THEN
        IF NOT (p_expected_revision<2147483647 AND core.is_uuid_v7(p_review)
          AND service.student_hub_review_content_valid(p_content)) IS TRUE THEN
          result:='INVALID'; reason:='STUDENT_HUB_PROJECT_REVIEW_INVALID'; EXIT decision;
        END IF;
        INSERT INTO service.student_hub_project_reviews(review_id,snapshot_id,revision,content,reviewer_id,reviewer_person_id)
        VALUES(p_review,p_snapshot,p_expected_revision+1,p_content,auth.current_principal_id(),auth.current_actor_person_id())
        RETURNING * INTO review;
      ELSE
        IF review.review_id IS NULL OR review.review_id IS DISTINCT FROM p_review THEN
          result:='CONFLICT'; reason:='STUDENT_HUB_PROJECT_REVIEW_STALE'; EXIT decision;
        END IF;
        IF review.reviewer_id=auth.current_principal_id() OR review.reviewer_person_id=auth.current_actor_person_id() THEN
          reason:='STUDENT_HUB_PROJECT_REVIEW_SELF_APPROVAL'; EXIT decision;
        END IF;
        SELECT a.approved_at INTO approved_at FROM service.student_hub_project_review_approvals a WHERE a.review_id=review.review_id;
        IF approved_at IS NULL THEN
          INSERT INTO service.student_hub_project_review_approvals AS a(review_id,approver_id,approver_person_id)
          VALUES(p_review,auth.current_principal_id(),auth.current_actor_person_id()) RETURNING a.approved_at INTO approved_at;
        ELSE
          already_approved:=true;
        END IF;
      END IF;
    END IF;
    payload:=jsonb_build_object('id',review.review_id,'snapshotId',p_snapshot,'projectId',p_project,
      'profileRevision',snapshot.profile_revision,'revision',review.revision,'content',review.content,
      'status',CASE WHEN approved_at IS NULL THEN 'REVIEWED' ELSE 'APPROVED' END,
      'reviewedAt',review.reviewed_at,'approvedAt',approved_at);
    result:='ALLOW'; reason:=CASE
      WHEN already_approved THEN 'STUDENT_HUB_PROJECT_REVIEW_ALREADY_APPROVED'
      WHEN p_operation='APPROVE' THEN 'STUDENT_HUB_PROJECT_REVIEW_APPROVED'
      WHEN p_operation='REVIEW' THEN 'STUDENT_HUB_PROJECT_REVIEW_RECORDED'
      ELSE 'STUDENT_HUB_PROJECT_REVIEW_READ' END;
  END decision;
  PERFORM audit.record_write_decision(CASE WHEN p_operation='GET' THEN 'READ' ELSE 'WRITE' END,
    'STUDENT_HUB_PROJECT_REVIEW',coalesce(review.review_id,p_snapshot),result='ALLOW',reason);
  RETURN jsonb_build_object('status',result,'data',payload);
END
$fn$;

REVOKE ALL ON FUNCTION service.student_hub_review_content_valid(jsonb),
  education.student_hub_project_review(text,uuid,uuid,text,integer,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_project_review(text,uuid,uuid,text,integer,uuid,jsonb,uuid)
  TO phoenix_canonical_student_hub;
COMMIT;
