BEGIN;

-- Extend the existing Hub project basis to exclude mixed Health projects
-- across discovery, checklist, sharing and staff access. Its grants remain in place.
CREATE OR REPLACE FUNCTION service.student_hub_project_basis(p_project uuid,p_family uuid,p_student uuid)
RETURNS TABLE(subject_id uuid,party_id uuid,organization_id uuid) LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog
AS $fn$
  SELECT subject.project_subject_id,party.project_party_id,party.organization_id
  FROM service.projects project
  JOIN crm.clients client USING(client_id,family_id)
  JOIN service.project_subjects subject ON subject.service_project_id=project.service_project_id
  JOIN service.project_parties party ON party.service_project_id=project.service_project_id
  JOIN core.organizations org ON org.organization_id=party.organization_id
  WHERE project.service_project_id=p_project AND project.family_id=p_family
    AND project.primary_domain='EDUCATION' AND project.project_status='ACTIVE' AND client.lifecycle_status='ACTIVE'
    AND NOT EXISTS (SELECT FROM service.project_domains project_domain
      WHERE project_domain.service_project_id=p_project AND project_domain.business_domain='HEALTH')
    AND subject.family_id=p_family AND subject.subject_person_id=p_student AND subject.data_scope='EDUCATION'
    AND subject.status='ACTIVE' AND subject.valid_from<=clock_timestamp()
    AND (subject.valid_until IS NULL OR subject.valid_until>clock_timestamp())
    AND party.party_role='CONTRACTING_PARTY' AND party.status='ACTIVE' AND org.status='ACTIVE'
    AND party.valid_from<=clock_timestamp() AND (party.valid_until IS NULL OR party.valid_until>clock_timestamp())
    AND NOT EXISTS (SELECT FROM service.project_parties other
      WHERE other.service_project_id=p_project AND other.project_party_id<>party.project_party_id
        AND other.organization_id IS NOT NULL AND other.party_role='CONTRACTING_PARTY' AND other.status='ACTIVE'
        AND other.valid_from<=clock_timestamp() AND (other.valid_until IS NULL OR other.valid_until>clock_timestamp()))
    AND EXISTS (SELECT FROM core.family_memberships member
      WHERE member.family_id=p_family AND member.person_id=p_student AND member.valid_from<=clock_timestamp()
        AND (member.valid_until IS NULL OR member.valid_until>clock_timestamp()));
$fn$;

-- List only existing Service Projects eligible for the selected student. The
-- project basis is the same one checked before checklist reads and sharing.
CREATE FUNCTION education.student_hub_family_projects(p_public_id text,p_before uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE student uuid; family uuid:=auth.current_family_id(); payload jsonb;
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_public_id;
  IF NOT (auth.write_context_is_live() AND auth.current_channel()='FAMILY'
    AND education.student_hub_family_can_access(student)) IS TRUE THEN
    PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROJECT_DISCOVERY',student,false,'STUDENT_HUB_ACCESS_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  WITH page AS (
    SELECT p.service_project_id,p.project_name,p.primary_domain,p.project_status,
      row_number() OVER (ORDER BY p.service_project_id DESC) AS position
    FROM service.projects p
    WHERE p.family_id=family AND p.primary_domain='EDUCATION' AND p.project_status='ACTIVE'
      AND (p_before IS NULL OR p.service_project_id<p_before)
      AND p.service_project_id IN (
        SELECT subject.service_project_id FROM service.project_subjects subject
        WHERE subject.family_id=family AND subject.subject_person_id=student
      )
      AND EXISTS (SELECT FROM service.student_hub_project_basis(p.service_project_id,family,student))
    ORDER BY p.service_project_id DESC LIMIT 21
  )
  SELECT jsonb_build_object(
    'items',coalesce(jsonb_agg(jsonb_build_object('id',p.service_project_id,'title',p.project_name,
      'domain',p.primary_domain,'status',p.project_status) ORDER BY p.position)
      FILTER (WHERE p.position<=20),'[]'::jsonb),
    'nextBefore',(SELECT boundary.service_project_id FROM page boundary WHERE boundary.position=20
      AND EXISTS (SELECT FROM page overflow WHERE overflow.position=21))
  ) INTO payload FROM page p;
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROJECT_DISCOVERY',student,true,'STUDENT_HUB_FAMILY_SCOPED');
  RETURN jsonb_build_object('status','ALLOW','data',payload);
END
$fn$;
REVOKE ALL ON FUNCTION education.student_hub_family_projects(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_family_projects(text,uuid) TO phoenix_canonical_student_hub;

COMMIT;
