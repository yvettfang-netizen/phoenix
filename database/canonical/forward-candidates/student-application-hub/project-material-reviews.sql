BEGIN;

-- A project material review is attached to the exact version pinned into an
-- Education Service Project.  There is deliberately one terminal decision per
-- project/version pair: sharing the same immutable bytes again cannot reset a
-- prior decision.  A review row is append-only; SUBMITTED is represented by
-- the absence of a row.
CREATE TABLE service.student_hub_project_material_reviews (
  project_id uuid NOT NULL REFERENCES service.projects(service_project_id),
  version_id uuid NOT NULL REFERENCES docs.student_hub_private_objects(version_id),
  snapshot_id uuid NOT NULL REFERENCES service.student_hub_project_snapshots(snapshot_id),
  student_person_id uuid NOT NULL REFERENCES core.people(person_id),
  status text NOT NULL CHECK (status IN ('APPROVED','CHANGES_REQUESTED')),
  note text NOT NULL DEFAULT '' CHECK (length(note)<=2000 AND (status<>'CHANGES_REQUESTED' OR btrim(note)<>'')),
  reviewer_id uuid NOT NULL REFERENCES auth.principals(principal_id),
  reviewer_person_id uuid NOT NULL REFERENCES core.people(person_id),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(project_id,version_id),
  FOREIGN KEY(snapshot_id,version_id) REFERENCES service.student_hub_project_snapshot_materials(snapshot_id,version_id)
);
ALTER TABLE service.student_hub_project_material_reviews ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_hub_project_material_review_immutable
  BEFORE UPDATE OR DELETE ON service.student_hub_project_material_reviews
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();

-- This helper is intentionally narrower than ordinary project staff access.
-- Material decisions require an active scoped role and reject both canonical
-- people and principals who uploaded or authorized the pinned original.
CREATE FUNCTION service.student_hub_project_material_reviewer_allowed(
  p_snapshot service.student_hub_project_snapshots,p_uploader uuid,p_staff_org uuid
) RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN coalesce(
  auth.write_context_is_live()
  AND auth.current_channel()='ADVISOR'
  AND p_staff_org IS NOT NULL
  AND p_staff_org=p_snapshot.organization_id
  AND service.student_hub_project_staff(p_snapshot,p_staff_org)
  AND EXISTS (
    SELECT FROM service.project_assignments a
    JOIN service.student_hub_assignment_org ao ON ao.assignment_id=a.project_assignment_id
    WHERE a.service_project_id=p_snapshot.project_id
      AND a.principal_id=auth.current_principal_id()
      AND ao.organization_id=p_staff_org
      AND a.assignment_role IN ('SPECIALIST','PROJECT_MANAGER','PROJECT_OWNER')
      AND a.status='ACTIVE' AND a.valid_from<=clock_timestamp()
      AND (a.valid_until IS NULL OR a.valid_until>clock_timestamp())
  )
  AND auth.current_principal_id() IS DISTINCT FROM p_snapshot.authorizer_id
  AND auth.current_actor_person_id() IS DISTINCT FROM (
    SELECT person_id FROM auth.principals WHERE principal_id=p_snapshot.authorizer_id
  )
  AND auth.current_principal_id() IS DISTINCT FROM p_uploader
  AND auth.current_actor_person_id() IS DISTINCT FROM (
    SELECT person_id FROM auth.principals WHERE principal_id=p_uploader
  ),false);

CREATE FUNCTION education.student_hub_project_material_review(
  p_student_public_id text,p_project uuid,p_snapshot uuid,p_version uuid,
  p_operation text,p_decision text,p_note text,p_staff_org uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE
  student uuid;
  snapshot service.student_hub_project_snapshots%ROWTYPE;
  review service.student_hub_project_material_reviews%ROWTYPE;
  uploader uuid;
  gate jsonb;
  payload jsonb;
  result text:='DENY';
  reason text:='STUDENT_HUB_PROJECT_MATERIAL_REVIEW_DENIED';
  can_review boolean:=false;
  staff_can_review boolean:=false;
  is_staff boolean:=auth.current_channel()='ADVISOR';
  normalized_note text;
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_student_public_id;
  <<decision>>
  BEGIN
    IF p_operation IS NULL OR p_operation NOT IN ('GET','DECIDE')
      OR NOT auth.write_context_is_live() OR student IS NULL THEN EXIT decision; END IF;

    -- Re-check the live project/snapshot scope while holding the same student
    -- lock used by sharing and withdrawal.  This prevents a review decision or
    -- read from racing a revocation, replacement, or consent change.
    PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||student::text,0));
    gate:=education.student_hub_project_snapshot(
      p_student_public_id,p_project,p_snapshot,'GET',NULL,NULL,p_staff_org,NULL);
    IF gate->>'status' IS DISTINCT FROM 'ALLOW' THEN EXIT decision; END IF;

    SELECT s.* INTO snapshot
    FROM service.student_hub_project_snapshots s
    JOIN integration.public_ids i ON i.canonical_id=s.student_person_id
      AND i.entity_kind='STUDENT_PROFILE'
    WHERE s.snapshot_id=p_snapshot AND s.project_id=p_project
      AND s.family_id=auth.current_family_id() AND s.student_person_id=student
      AND i.public_id=p_student_public_id;
    IF NOT FOUND THEN EXIT decision; END IF;

    -- Require the requested version to be one of the live pins and verify its
    -- digest against the current canonical document version.  This is what
    -- makes an old review invisible after revocation, withdrawal, or version
    -- replacement, even if its immutable decision row still exists.
    SELECT o.uploader_id INTO uploader
    FROM service.student_hub_project_snapshot_materials pin
    JOIN docs.student_hub_private_objects o ON o.version_id=pin.version_id
    CROSS JOIN LATERAL service.student_hub_project_material(
      pin.version_id,snapshot.family_id,snapshot.student_person_id) material
    WHERE pin.snapshot_id=p_snapshot AND pin.version_id=p_version
      AND material.sha256=pin.sha256;
    IF NOT FOUND THEN
      result:='NOT_FOUND'; reason:='STUDENT_HUB_PROJECT_MATERIAL_VERSION_NOT_FOUND';
      EXIT decision;
    END IF;

    SELECT r.* INTO review
    FROM service.student_hub_project_material_reviews r
    WHERE r.project_id=p_project AND r.version_id=p_version;

    staff_can_review:=is_staff
      AND service.student_hub_project_material_reviewer_allowed(snapshot,uploader,p_staff_org);
    can_review:=staff_can_review AND review.project_id IS NULL;

    IF p_operation='DECIDE' THEN
      IF review.project_id IS NOT NULL THEN
        IF staff_can_review THEN
          result:='CONFLICT'; reason:='STUDENT_HUB_PROJECT_MATERIAL_REVIEW_TERMINAL';
        END IF;
        EXIT decision;
      END IF;
      IF NOT staff_can_review THEN EXIT decision; END IF;
      normalized_note:=btrim(coalesce(p_note,''));
      IF NOT (p_decision IS NOT NULL
        AND p_decision IN ('APPROVED','CHANGES_REQUESTED')
        AND p_note IS NOT NULL
        AND length(p_note)<=2000
        AND (p_decision<>'CHANGES_REQUESTED' OR normalized_note<>'')) THEN
        result:='INVALID'; reason:='STUDENT_HUB_PROJECT_MATERIAL_REVIEW_INVALID'; EXIT decision;
      END IF;
      INSERT INTO service.student_hub_project_material_reviews
        (project_id,version_id,snapshot_id,student_person_id,status,note,reviewer_id,reviewer_person_id)
      VALUES(p_project,p_version,p_snapshot,student,p_decision,normalized_note,
        auth.current_principal_id(),auth.current_actor_person_id())
      RETURNING * INTO review;
      can_review:=false;
      result:='ALLOW'; reason:='STUDENT_HUB_PROJECT_MATERIAL_REVIEW_RECORDED';
    ELSE
      result:='ALLOW'; reason:='STUDENT_HUB_PROJECT_MATERIAL_REVIEW_READ';
    END IF;

    payload:=jsonb_build_object(
      'versionId',p_version,
      'status',coalesce(review.status,'SUBMITTED'),
      'note',CASE WHEN review.project_id IS NULL THEN NULL ELSE review.note END,
      'reviewedAt',review.reviewed_at,
      'canReview',can_review
    );
  END decision;
  PERFORM audit.record_write_decision(
    CASE WHEN p_operation='DECIDE' THEN 'WRITE' ELSE 'READ' END,
    'STUDENT_HUB_PROJECT_MATERIAL_REVIEW',p_version,result='ALLOW',reason);
  RETURN jsonb_build_object('status',result,'data',payload);
END
$fn$;

REVOKE ALL ON FUNCTION service.student_hub_project_material_reviewer_allowed(
  service.student_hub_project_snapshots,uuid,uuid),
  education.student_hub_project_material_review(text,uuid,uuid,uuid,text,text,text,uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_project_material_review(
  text,uuid,uuid,uuid,text,text,text,uuid) TO phoenix_canonical_student_hub;
COMMIT;
