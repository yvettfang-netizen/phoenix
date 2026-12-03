BEGIN;

-- Append-only family decisions. A decision is evidence of what the family chose,
-- not independent reviewer approval or verification of an official fact.
CREATE TABLE education.student_hub_material_reviews (
  review_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(review_id)),
  version_id uuid NOT NULL REFERENCES docs.student_hub_private_objects(version_id),
  review_no integer NOT NULL CHECK (review_no>0),
  student_person_id uuid NOT NULL,
  input_revision integer NOT NULL,
  result_revision integer NOT NULL CHECK (result_revision IN(input_revision,input_revision+1)),
  review_status text NOT NULL CHECK (review_status IN('FAMILY_CONFIRMED','MANUAL_REVIEW_REQUESTED')),
  decisions jsonb NOT NULL CHECK (jsonb_typeof(decisions)='array'),
  decided_by uuid NOT NULL REFERENCES auth.principals,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(student_person_id,input_revision) REFERENCES education.student_hub_profile_revisions,
  FOREIGN KEY(student_person_id,result_revision) REFERENCES education.student_hub_profile_revisions,
  UNIQUE(version_id,review_no)
);
ALTER TABLE education.student_hub_material_reviews ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_hub_material_review_immutable BEFORE UPDATE OR DELETE
  ON education.student_hub_material_reviews FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();

CREATE FUNCTION education.student_hub_material_review(
  p_student_public_id text,p_document uuid,p_version uuid,p_input jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE student uuid; r education.student_hub_profile_revisions%ROWTYPE;
  m education.student_hub_material_reviews%ROWTYPE; gate jsonb; d jsonb; key text;
  outcome text:='DENY'; reason text:='STUDENT_HUB_REVIEW_SCOPE_DENIED'; result jsonb; review_state jsonb;
  review_status text; changed boolean;
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_student_public_id;
  <<decision>>
  BEGIN
    IF NOT education.student_hub_document_access(student) THEN EXIT decision; END IF;
    IF p_input IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||student::text,0));
    END IF;
    SELECT x.result INTO gate FROM education.student_hub_material(p_student_public_id,'CHECK',p_document,p_version,NULL,NULL) x;
    IF gate->>'status' IS DISTINCT FROM 'ALLOW' THEN EXIT decision; END IF;
    SELECT * INTO r FROM education.student_hub_profile_revisions
      WHERE student_person_id=student AND family_id=auth.current_family_id() ORDER BY revision DESC LIMIT 1;
    IF NOT FOUND THEN EXIT decision; END IF;
    SELECT * INTO m FROM education.student_hub_material_reviews
      WHERE version_id=p_version AND student_person_id=student ORDER BY review_no DESC LIMIT 1;
    IF p_input IS NOT NULL THEN
      outcome:='INVALID'; reason:='STUDENT_HUB_REVIEW_INVALID';
      IF jsonb_typeof(p_input)<>'object' THEN EXIT decision; END IF;
      IF (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p_input) k)
        IS DISTINCT FROM ARRAY['decisions','expectedProfileRevision','expectedReviewId','reviewId','sections','status']::text[]
        OR NOT (jsonb_typeof(p_input->'decisions')='array'
        AND p_input->>'expectedProfileRevision' ~ '^[0-9]{1,10}$'
        AND p_input->>'reviewId' ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
        AND education.student_hub_valid_sections(p_input->'sections')
        AND p_input->>'status' IN ('FAMILY_CONFIRMED','MANUAL_REVIEW_REQUESTED')) IS TRUE
        THEN EXIT decision; END IF;
      IF jsonb_array_length(p_input->'decisions')>20 THEN EXIT decision; END IF;
      FOR d IN SELECT value FROM jsonb_array_elements(p_input->'decisions') LOOP
        IF jsonb_typeof(d)<>'object' THEN EXIT decision; END IF;
        FOR key IN SELECT jsonb_object_keys(d) LOOP
          IF key NOT IN ('field','evidenceIndex','action','targetIndex','acknowledgeConflict') THEN EXIT decision; END IF;
        END LOOP;
        IF NOT (d->>'field' IN ('name','institution','major','degree','averageScore','gpa','gpaScale',
            'graduationDate','languageExam','languageScore')
          AND d->>'action' IN ('USE_EVIDENCE','KEEP_CURRENT','NEEDS_HUMAN_REVIEW')
          AND jsonb_typeof(d->'evidenceIndex')='number' AND d->>'evidenceIndex' ~ '^[0-9]{1,3}$'
          AND (d->>'evidenceIndex')::integer<150
          AND CASE WHEN d->>'action'='USE_EVIDENCE'
            THEN d->>'field'<>'name' AND jsonb_typeof(d->'targetIndex')='number' AND d->>'targetIndex' ~ '^[0-9]{1,2}$'
              AND (d->>'targetIndex')::integer<30 AND jsonb_typeof(d->'acknowledgeConflict')='boolean'
            ELSE NOT (d ? 'targetIndex' OR d ? 'acknowledgeConflict') END) IS TRUE THEN EXIT decision; END IF;
      END LOOP;
      IF EXISTS (SELECT FROM jsonb_array_elements(p_input->'decisions') x GROUP BY x->>'field' HAVING count(*)>1)
        THEN EXIT decision; END IF;
      review_status:=p_input->>'status';
      IF NOT ((review_status='MANUAL_REVIEW_REQUESTED') =
        (jsonb_array_length(p_input->'decisions')=0 OR EXISTS(
          SELECT FROM jsonb_array_elements(p_input->'decisions') x WHERE x->>'action'='NEEDS_HUMAN_REVIEW'
        ))) THEN EXIT decision; END IF;
      IF r.revision::text IS DISTINCT FROM p_input->>'expectedProfileRevision'
        OR m.review_id::text IS DISTINCT FROM p_input->>'expectedReviewId' THEN
        outcome:='CONFLICT'; reason:='STUDENT_HUB_REVIEW_VERSION_CONFLICT'; EXIT decision;
      END IF;
      changed:=r.sections IS DISTINCT FROM p_input->'sections';
      IF changed THEN
        IF r.revision>=2147483647 OR NOT EXISTS(
          SELECT FROM jsonb_array_elements(p_input->'decisions') x WHERE x->>'action'='USE_EVIDENCE'
        ) THEN EXIT decision; END IF;
        INSERT INTO education.student_hub_profile_revisions
          (student_person_id,revision,family_id,entry_mode,source_kind,sections,authored_by)
        VALUES(student,r.revision+1,r.family_id,r.entry_mode,'MATERIAL_CONFIRMED',p_input->'sections',auth.current_principal_id());
      END IF;
      INSERT INTO education.student_hub_material_reviews
        (review_id,version_id,review_no,student_person_id,input_revision,result_revision,review_status,decisions,decided_by)
      VALUES((p_input->>'reviewId')::uuid,p_version,coalesce(m.review_no,0)+1,student,r.revision,
        r.revision+CASE WHEN changed THEN 1 ELSE 0 END,review_status,p_input->'decisions',auth.current_principal_id())
      RETURNING * INTO m;
      r.revision:=m.result_revision;
      r.sections:=p_input->'sections';
    END IF;
    IF m.review_id IS NOT NULL THEN
      review_state:=jsonb_build_object('id',m.review_id,'inputRevision',m.input_revision,'resultRevision',m.result_revision,
        'status',m.review_status,'decisions',m.decisions,'decidedAt',m.decided_at,'matchesCurrentProfile',m.result_revision=r.revision);
    END IF;
    result:=jsonb_build_object('profileRevision',r.revision,'sections',r.sections,'review',review_state);
    outcome:='ALLOW'; reason:=CASE WHEN p_input IS NULL THEN 'STUDENT_HUB_REVIEW_READ' ELSE 'STUDENT_HUB_REVIEW_RECORDED' END;
  END decision;
  PERFORM audit.record_write_decision(CASE WHEN p_input IS NULL THEN 'READ' ELSE 'WRITE' END,
    'STUDENT_HUB_MATERIAL_REVIEW',p_version,outcome='ALLOW',reason);
  RETURN jsonb_build_object('status',outcome,'data',result);
END
$fn$;

REVOKE ALL ON FUNCTION education.student_hub_material_review(text,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_material_review(text,uuid,uuid,jsonb) TO phoenix_canonical_student_hub;
COMMIT;
