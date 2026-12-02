BEGIN;

-- Requirements belong to the existing Education Service Project. The Hub can
-- read them through Family scope; only trusted provisioning writes policy.
CREATE TABLE service.student_hub_project_material_requirements (
  project_id uuid NOT NULL REFERENCES service.projects(service_project_id),
  category text NOT NULL CHECK (category IN ('RESUME','TRANSCRIPT','LANGUAGE','ENROLLMENT','GRADUATION','DEGREE',
    'SUPPLEMENTAL','RECOMMENDATION','PERSONAL_STATEMENT','CERTIFICATE','PORTFOLIO')),
  required boolean NOT NULL,
  school_status text CHECK (school_status IN ('ENROLLED','GRADUATED')),
  PRIMARY KEY(project_id,category)
);
ALTER TABLE service.student_hub_project_material_requirements ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION education.student_hub_project_checklist(p_student text,p_project uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE student uuid; rules jsonb; materials jsonb;
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_student;
  IF student IS NULL OR NOT service.student_hub_family_project_access(p_project,student) THEN
    PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROJECT_CHECKLIST',p_project,false,'STUDENT_HUB_PROJECT_SCOPE_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('category',r.category,
    'required',r.required,'when',r.school_status)) ORDER BY r.category),'[]'::jsonb) INTO rules
  FROM service.student_hub_project_material_requirements r WHERE r.project_id=p_project;
  -- Only expose category/status to the checklist.  Review notes stay on the
  -- exact-material endpoint and are never leaked through a global summary.
  SELECT coalesce(jsonb_agg(jsonb_build_object('category',x.category,'review',x.review)
    ORDER BY x.category),'[]'::jsonb) INTO materials
  FROM (
    SELECT d.document_kind AS category,
      CASE WHEN bool_or(r.status='APPROVED') THEN 'APPROVED'
        WHEN bool_or(r.status IS NULL) THEN 'SUBMITTED'
        ELSE 'CHANGES_REQUESTED' END AS review
    FROM service.student_hub_project_snapshots s
    JOIN service.student_hub_project_snapshot_materials pin USING(snapshot_id)
    JOIN docs.document_versions v USING(version_id)
    JOIN docs.documents d USING(document_id)
    LEFT JOIN service.student_hub_project_material_reviews r
      ON r.project_id=p_project AND r.version_id=pin.version_id
    WHERE s.project_id=p_project AND s.family_id=auth.current_family_id() AND s.student_person_id=student
      AND service.student_hub_family_snapshot_visible(s)
    GROUP BY d.document_kind
  ) x;
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROJECT_CHECKLIST',p_project,true,'STUDENT_HUB_PROJECT_CHECKLIST_READ');
  RETURN jsonb_build_object('status','ALLOW','data',jsonb_build_object('requirements',rules,'sharedMaterials',materials));
END
$fn$;

REVOKE ALL ON FUNCTION education.student_hub_project_checklist(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_project_checklist(text,uuid) TO phoenix_canonical_student_hub;
COMMIT;
