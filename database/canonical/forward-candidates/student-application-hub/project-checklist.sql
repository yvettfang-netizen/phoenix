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
DECLARE listing jsonb; rules jsonb; categories jsonb;
BEGIN
  listing:=education.student_hub_project_snapshot(p_student,p_project,NULL,'LIST',NULL,NULL,NULL,NULL);
  IF (listing->>'status') IS DISTINCT FROM 'ALLOW' THEN
    RETURN jsonb_build_object('status','DENY');
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('category',r.category,
    'required',r.required,'when',r.school_status)) ORDER BY r.category),'[]'::jsonb) INTO rules
  FROM service.student_hub_project_material_requirements r WHERE r.project_id=p_project;
  SELECT coalesce(jsonb_agg(DISTINCT pin->>'category'),'[]'::jsonb) INTO categories
  FROM jsonb_array_elements(listing#>'{data,items}') item
  CROSS JOIN LATERAL jsonb_array_elements(item->'materials') pin;
  RETURN jsonb_build_object('status','ALLOW','data',jsonb_build_object('requirements',rules,'sharedCategories',categories));
END
$fn$;

REVOKE ALL ON FUNCTION education.student_hub_project_checklist(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_project_checklist(text,uuid) TO phoenix_canonical_student_hub;
COMMIT;
