BEGIN;

-- A staff decision concerns one field of one explicitly shared profile
-- revision. It never changes the family declaration or creates an official
-- education record. The snapshot and evidence pin are immutable.
CREATE TABLE service.student_hub_project_profile_reviews (
  snapshot_id uuid NOT NULL REFERENCES service.student_hub_project_snapshots(snapshot_id),
  section text NOT NULL CHECK (section IN ('education','scores','languages','experiences','certificates','essays')),
  row_index integer NOT NULL CHECK (row_index BETWEEN 0 AND 29),
  field text NOT NULL CHECK (field ~ '^[a-z][a-zA-Z]{0,31}$'),
  status text NOT NULL CHECK (status IN ('VERIFIED','CHANGES_REQUESTED')),
  note text NOT NULL DEFAULT '' CHECK (octet_length(note)<=512 AND note !~ '[[:cntrl:]]'),
  evidence_version_id uuid,
  reviewer_id uuid NOT NULL REFERENCES auth.principals(principal_id),
  reviewer_person_id uuid NOT NULL REFERENCES core.people(person_id),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(snapshot_id,section,row_index,field),
  FOREIGN KEY(snapshot_id,evidence_version_id)
    REFERENCES service.student_hub_project_snapshot_materials(snapshot_id,version_id),
  CHECK ((status='VERIFIED' AND evidence_version_id IS NOT NULL) OR
    (status='CHANGES_REQUESTED' AND evidence_version_id IS NULL AND note ~ '[^[:space:]]'))
);
ALTER TABLE service.student_hub_project_profile_reviews ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_hub_project_profile_review_immutable
  BEFORE UPDATE OR DELETE ON service.student_hub_project_profile_reviews
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();

CREATE FUNCTION education.student_hub_project_profile_review(
  p_student_public_id text,p_project uuid,p_snapshot uuid,p_operation text,
  p_input jsonb,p_staff_org uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE
  student uuid;
  snapshot service.student_hub_project_snapshots%ROWTYPE;
  gate jsonb;
  pinned_sections jsonb;
  entry jsonb;
  entry_section text;
  entry_row integer;
  entry_field text;
  entry_status text;
  entry_note text;
  entry_evidence uuid;
  payload jsonb;
  can_review boolean;
  result text:='DENY';
  reason text:='STUDENT_HUB_PROJECT_PROFILE_REVIEW_DENIED';
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_student_public_id;

  <<decision>>
  BEGIN
    IF p_operation IS NULL OR p_operation NOT IN ('GET','DECIDE')
      OR NOT auth.write_context_is_live() OR student IS NULL THEN EXIT decision; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||student::text,0));
    gate:=education.student_hub_project_snapshot(
      p_student_public_id,p_project,p_snapshot,'GET',NULL,NULL,p_staff_org,NULL);
    IF gate->>'status' IS DISTINCT FROM 'ALLOW' THEN EXIT decision; END IF;
    SELECT s.* INTO STRICT snapshot FROM service.student_hub_project_snapshots s
    WHERE s.snapshot_id=p_snapshot AND s.project_id=p_project AND s.student_person_id=student
      AND s.family_id=auth.current_family_id();
    pinned_sections:=gate#>'{data,sections}';

    -- This is the same assignment and share-author separation used for
    -- project material decisions. Evidence-backed decisions also exclude the
    -- uploader of that particular original.
    can_review:=service.student_hub_project_material_reviewer_allowed(snapshot,NULL,p_staff_org);
    IF p_operation='DECIDE' THEN
      IF NOT can_review THEN EXIT decision; END IF;
      result:='INVALID';
      reason:='STUDENT_HUB_PROJECT_PROFILE_REVIEW_INVALID';
      IF jsonb_typeof(p_input) IS DISTINCT FROM 'array' THEN EXIT decision; END IF;
      IF jsonb_array_length(p_input) NOT BETWEEN 1 AND 20 THEN EXIT decision; END IF;
      FOR entry IN SELECT value FROM jsonb_array_elements(p_input) LOOP
        IF jsonb_typeof(entry) IS DISTINCT FROM 'object' THEN EXIT decision; END IF;
        IF NOT (entry ?& ARRAY['section','rowIndex','field','status','note','evidenceVersionId'])
          OR entry - ARRAY['section','rowIndex','field','status','note','evidenceVersionId'] <> '{}'::jsonb
          OR jsonb_typeof(entry->'section') IS DISTINCT FROM 'string'
          OR jsonb_typeof(entry->'rowIndex') IS DISTINCT FROM 'number'
          OR jsonb_typeof(entry->'field') IS DISTINCT FROM 'string'
          OR jsonb_typeof(entry->'status') IS DISTINCT FROM 'string'
          OR jsonb_typeof(entry->'note') IS DISTINCT FROM 'string'
          OR NOT ((entry->>'rowIndex') ~ '^(0|[1-2]?[0-9])$') THEN EXIT decision; END IF;
        entry_section:=entry->>'section';
        entry_row:=(entry->>'rowIndex')::integer;
        entry_field:=entry->>'field';
        entry_status:=entry->>'status';
        entry_note:=btrim(entry->>'note');
        IF entry_section NOT IN ('education','scores','languages','experiences','certificates','essays')
          OR entry_field !~ '^[a-z][a-zA-Z]{0,31}$'
          OR jsonb_typeof(pinned_sections#>ARRAY[entry_section,entry_row::text,entry_field]) IS DISTINCT FROM 'string'
          OR entry_status NOT IN ('VERIFIED','CHANGES_REQUESTED')
          OR octet_length(entry->>'note')>512 OR entry_note ~ '[[:cntrl:]]' THEN EXIT decision; END IF;
        IF entry_status='VERIFIED' THEN
          IF jsonb_typeof(entry->'evidenceVersionId') IS DISTINCT FROM 'string'
            OR NOT ((entry->>'evidenceVersionId') ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$') THEN
            EXIT decision;
          END IF;
          entry_evidence:=(entry->>'evidenceVersionId')::uuid;
          IF NOT EXISTS (
            SELECT FROM service.student_hub_project_snapshot_materials pin
            JOIN service.student_hub_project_material_reviews approved
              ON approved.project_id=p_project AND approved.version_id=pin.version_id AND approved.status='APPROVED'
            JOIN docs.student_hub_private_objects original ON original.version_id=pin.version_id
            WHERE pin.snapshot_id=p_snapshot AND pin.version_id=entry_evidence
              AND service.student_hub_project_material_reviewer_allowed(snapshot,original.uploader_id,p_staff_org)
          ) THEN EXIT decision; END IF;
        ELSIF entry->'evidenceVersionId'<>'null'::jsonb OR entry_note !~ '[^[:space:]]' THEN
          EXIT decision;
        END IF;
      END LOOP;
      IF EXISTS (
        SELECT FROM jsonb_array_elements(p_input) item
        GROUP BY item->>'section',item->>'rowIndex',item->>'field' HAVING count(*)>1
      ) THEN EXIT decision; END IF;
      IF EXISTS (
        SELECT FROM jsonb_array_elements(p_input) item
        JOIN service.student_hub_project_profile_reviews r ON r.snapshot_id=p_snapshot
          AND r.section=item->>'section' AND r.row_index=(item->>'rowIndex')::integer AND r.field=item->>'field'
      ) THEN
        result:='CONFLICT'; reason:='STUDENT_HUB_PROJECT_PROFILE_REVIEW_TERMINAL'; EXIT decision;
      END IF;
      INSERT INTO service.student_hub_project_profile_reviews
        (snapshot_id,section,row_index,field,status,note,evidence_version_id,reviewer_id,reviewer_person_id)
      SELECT p_snapshot,item->>'section',(item->>'rowIndex')::integer,item->>'field',item->>'status',
        btrim(item->>'note'),(item->>'evidenceVersionId')::uuid,auth.current_principal_id(),auth.current_actor_person_id()
      FROM jsonb_array_elements(p_input) item;
      reason:='STUDENT_HUB_PROJECT_PROFILE_REVIEW_RECORDED';
    ELSE
      reason:='STUDENT_HUB_PROJECT_PROFILE_REVIEW_READ';
    END IF;

    SELECT jsonb_build_object('profileRevision',snapshot.profile_revision,'canReview',can_review,'decisions',
      coalesce(jsonb_agg(jsonb_build_object('section',r.section,'rowIndex',r.row_index,'field',r.field,
        'status',r.status,'note',r.note,'evidenceVersionId',r.evidence_version_id,'reviewedAt',r.reviewed_at)
        ORDER BY r.section,r.row_index,r.field),'[]'::jsonb)) INTO payload
    FROM service.student_hub_project_profile_reviews r WHERE r.snapshot_id=p_snapshot;
    result:='ALLOW';
  END decision;
  PERFORM audit.record_write_decision(CASE WHEN p_operation='DECIDE' THEN 'WRITE' ELSE 'READ' END,
    'STUDENT_HUB_PROJECT_PROFILE_REVIEW',p_snapshot,result='ALLOW',reason);
  RETURN jsonb_build_object('status',result,'data',payload);
END
$fn$;

REVOKE ALL ON FUNCTION education.student_hub_project_profile_review(text,uuid,uuid,text,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_project_profile_review(text,uuid,uuid,text,jsonb,uuid)
  TO phoenix_canonical_student_hub;
COMMIT;
