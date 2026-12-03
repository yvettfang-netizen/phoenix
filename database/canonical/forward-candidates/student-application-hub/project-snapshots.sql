BEGIN;

-- Scoped extension of the existing Canonical project assignment. The controlled
-- deployment must provision this binding from verified Core staff authority.
CREATE TABLE service.student_hub_assignment_org (
  assignment_id uuid PRIMARY KEY REFERENCES service.project_assignments(project_assignment_id),
  organization_id uuid NOT NULL REFERENCES core.organizations
);
CREATE TABLE service.student_hub_project_snapshots (
  snapshot_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(snapshot_id)),
  project_id uuid NOT NULL REFERENCES service.projects(service_project_id),
  project_subject_id uuid NOT NULL REFERENCES service.project_subjects(project_subject_id),
  project_party_id uuid NOT NULL REFERENCES service.project_parties(project_party_id),
  organization_id uuid NOT NULL REFERENCES core.organizations,
  family_id uuid NOT NULL REFERENCES core.families,
  student_person_id uuid NOT NULL,
  profile_revision integer NOT NULL,
  authorizer_id uuid NOT NULL REFERENCES auth.principals(principal_id),
  request_key text NOT NULL CHECK (request_key ~ '^[a-zA-Z0-9_-]{16,96}$'),
  education_grant_id uuid NOT NULL REFERENCES consent.grants(consent_id),
  document_grant_id uuid REFERENCES consent.grants(consent_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(student_person_id,profile_revision) REFERENCES education.student_hub_profile_revisions,
  UNIQUE(project_id,student_person_id,authorizer_id,request_key)
);
CREATE TABLE service.student_hub_project_snapshot_materials (
  snapshot_id uuid NOT NULL REFERENCES service.student_hub_project_snapshots,
  version_id uuid NOT NULL REFERENCES docs.student_hub_private_objects(version_id),
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  PRIMARY KEY(snapshot_id,version_id)
);
CREATE TABLE service.student_hub_project_snapshot_revocations (
  snapshot_id uuid PRIMARY KEY REFERENCES service.student_hub_project_snapshots,
  revoked_by uuid NOT NULL REFERENCES auth.principals(principal_id),
  revoked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE service.student_hub_assignment_org ENABLE ROW LEVEL SECURITY;
ALTER TABLE service.student_hub_project_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE service.student_hub_project_snapshot_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE service.student_hub_project_snapshot_revocations ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_hub_assignment_org_immutable BEFORE UPDATE OR DELETE ON service.student_hub_assignment_org
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();
CREATE TRIGGER student_hub_project_snapshot_immutable BEFORE UPDATE OR DELETE ON service.student_hub_project_snapshots
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();
CREATE TRIGGER student_hub_project_snapshot_material_immutable BEFORE UPDATE OR DELETE ON service.student_hub_project_snapshot_materials
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();
CREATE TRIGGER student_hub_project_snapshot_revocation_immutable BEFORE UPDATE OR DELETE ON service.student_hub_project_snapshot_revocations
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();

CREATE FUNCTION service.student_hub_project_basis(p_project uuid,p_family uuid,p_student uuid)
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

CREATE FUNCTION service.student_hub_grant_current(p_grant uuid,p_family uuid,p_student uuid,p_actor uuid,p_purpose text)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN EXISTS (SELECT FROM consent.grants g
  WHERE (p_grant IS NULL OR g.consent_id=p_grant) AND g.family_id=p_family AND g.subject_person_id=p_student
    AND g.grantee_person_id=p_actor AND g.purpose=p_purpose AND g.data_class='EDUCATION'
    AND g.status='ACTIVE' AND g.granted_at<=clock_timestamp() AND g.expires_at>clock_timestamp());

CREATE FUNCTION service.student_hub_sharer_current(p_snapshot service.student_hub_project_snapshots)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN EXISTS (
  SELECT FROM auth.principals actor JOIN core.family_memberships m ON m.person_id=actor.person_id
  WHERE actor.principal_id=p_snapshot.authorizer_id AND actor.principal_kind='FAMILY' AND actor.status='ACTIVE'
    AND m.family_id=p_snapshot.family_id AND m.valid_from<=clock_timestamp()
    AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
    AND (actor.person_id=p_snapshot.student_person_id AND core.current_civil_capacity(p_snapshot.student_person_id)='ADULT_VERIFIED'
      OR (core.current_civil_capacity(p_snapshot.student_person_id)='MINOR_VERIFIED' AND EXISTS (
        SELECT FROM core.guardian_authorities g WHERE g.family_id=p_snapshot.family_id
          AND g.guardian_person_id=actor.person_id AND g.subject_person_id=p_snapshot.student_person_id
          AND g.scope='EDUCATION' AND g.evidence_level='VERIFIED' AND g.lifecycle_status='ACTIVE' AND g.revoked_at IS NULL
          AND g.valid_from<=clock_timestamp() AND g.valid_until>clock_timestamp()
      )))
    AND service.student_hub_grant_current(p_snapshot.education_grant_id,p_snapshot.family_id,p_snapshot.student_person_id,actor.person_id,'EDUCATION_CASE')
    AND (p_snapshot.document_grant_id IS NULL OR service.student_hub_grant_current(p_snapshot.document_grant_id,
      p_snapshot.family_id,p_snapshot.student_person_id,actor.person_id,'DOCUMENT_READ'))
);

CREATE FUNCTION service.student_hub_project_assigned(p_project uuid,p_staff_org uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN coalesce(auth.write_context_is_live() AND auth.current_channel()='ADVISOR'
  AND EXISTS (
    SELECT FROM service.project_assignments a JOIN service.student_hub_assignment_org b ON b.assignment_id=a.project_assignment_id
    JOIN auth.principals staff ON staff.principal_id=a.principal_id
    WHERE a.service_project_id=p_project AND a.status='ACTIVE' AND a.valid_from<=clock_timestamp()
      AND (a.valid_until IS NULL OR a.valid_until>clock_timestamp())
      AND staff.principal_id=auth.current_principal_id() AND staff.person_id=auth.current_actor_person_id()
      AND staff.principal_kind='ADVISOR' AND staff.status='ACTIVE' AND b.organization_id=p_staff_org
  ),false);

CREATE FUNCTION service.student_hub_project_staff(p_snapshot service.student_hub_project_snapshots,p_staff_org uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN coalesce(auth.current_family_id()=p_snapshot.family_id AND p_staff_org=p_snapshot.organization_id
  AND service.student_hub_project_assigned(p_snapshot.project_id,p_staff_org)
  AND EXISTS (
    SELECT FROM casework.cases c JOIN casework.advisor_assignments a USING(case_id)
    WHERE c.family_id=p_snapshot.family_id AND c.subject_person_id=p_snapshot.student_person_id AND c.status IN ('OPEN','PAUSED')
      AND (c.resource_kind IS NULL OR c.resource_kind='EDUCATION_APPLICATION')
      AND a.advisor_person_id=auth.current_actor_person_id() AND a.lifecycle_status='ACTIVE' AND a.revoked_at IS NULL
      AND a.valid_from<=clock_timestamp() AND a.valid_until>clock_timestamp()
  )
  AND service.student_hub_grant_current(NULL,p_snapshot.family_id,p_snapshot.student_person_id,auth.current_actor_person_id(),'EDUCATION_CASE')
  AND (p_snapshot.document_grant_id IS NULL OR (docs.can_read_document(p_snapshot.student_person_id,'EDUCATION')
    AND service.student_hub_grant_current(NULL,p_snapshot.family_id,p_snapshot.student_person_id,auth.current_actor_person_id(),'DOCUMENT_READ'))),false);

CREATE FUNCTION service.student_hub_project_material(p_version uuid,p_family uuid,p_student uuid)
RETURNS TABLE(version_id uuid,category text,sha256 char(64))
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
  SELECT v.version_id,d.document_kind,v.content_sha256
  FROM docs.document_versions v JOIN docs.documents d USING(document_id)
  JOIN docs.student_hub_private_objects o ON o.version_id=v.version_id
  WHERE v.version_id=p_version AND d.family_id=p_family AND d.subject_person_id=p_student
    AND o.family_id=p_family AND o.subject_person_id=p_student
    AND d.data_class='EDUCATION' AND d.withdrawn_at IS NULL AND d.retention_until>clock_timestamp()
    AND NOT EXISTS (SELECT FROM docs.document_versions newer
      WHERE newer.document_id=d.document_id AND newer.version_no>v.version_no);
$fn$;

CREATE FUNCTION service.student_hub_snapshot_current(p_snapshot service.student_hub_project_snapshots)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN NOT EXISTS (SELECT FROM service.student_hub_project_snapshot_revocations r WHERE r.snapshot_id=p_snapshot.snapshot_id)
  AND service.student_hub_sharer_current(p_snapshot)
  AND EXISTS (SELECT FROM service.student_hub_project_basis(p_snapshot.project_id,p_snapshot.family_id,p_snapshot.student_person_id) b
    WHERE (b.subject_id,b.party_id,b.organization_id)=(p_snapshot.project_subject_id,p_snapshot.project_party_id,p_snapshot.organization_id))
  AND NOT EXISTS (
    SELECT FROM service.student_hub_project_snapshot_materials pin
    WHERE pin.snapshot_id=p_snapshot.snapshot_id AND NOT EXISTS (
      SELECT FROM service.student_hub_project_material(pin.version_id,p_snapshot.family_id,p_snapshot.student_person_id) material
      WHERE material.sha256=pin.sha256
    )
  );

-- Keep the Family scope and live-share checks common to the paginated list
-- and the complete category checklist.
CREATE FUNCTION service.student_hub_family_project_access(p_project uuid,p_student uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN coalesce(
  auth.write_context_is_live() AND auth.current_channel()='FAMILY'
  AND education.student_hub_family_can_access(p_student)
  AND EXISTS (SELECT FROM service.student_hub_project_basis(p_project,auth.current_family_id(),p_student))
  AND service.student_hub_grant_current(NULL,auth.current_family_id(),p_student,auth.current_actor_person_id(),'EDUCATION_CASE'),
false);

CREATE FUNCTION service.student_hub_family_snapshot_visible(p_snapshot service.student_hub_project_snapshots)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN p_snapshot.family_id=auth.current_family_id() AND service.student_hub_snapshot_current(p_snapshot)
  AND (p_snapshot.document_grant_id IS NULL OR education.student_hub_document_access(p_snapshot.student_person_id));

-- A staff user opens this collection from an existing CRM Service Project.
-- Each returned name and reference requires the same consent, work assignment
-- and snapshot validity as an individual read. No unshared student is listed.
CREATE FUNCTION education.student_hub_staff_project_shares(p_project uuid,p_staff_org uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE family uuid:=auth.current_family_id(); payload jsonb;
BEGIN
  IF family IS NULL OR NOT service.student_hub_project_assigned(p_project,p_staff_org)
    OR NOT EXISTS (
      SELECT FROM service.project_subjects subject
      CROSS JOIN LATERAL service.student_hub_project_basis(p_project,family,subject.subject_person_id) basis
      WHERE subject.service_project_id=p_project AND subject.family_id=family AND basis.organization_id=p_staff_org
    ) THEN
    PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROJECT_SNAPSHOT',p_project,false,'STUDENT_HUB_STAFF_PROJECT_SCOPE_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  SELECT jsonb_build_object('items',coalesce(jsonb_agg(item ORDER BY created_at DESC,snapshot_id DESC),'[]'::jsonb)) INTO payload
  FROM (
    SELECT s.created_at,s.snapshot_id,jsonb_build_object(
      'id',s.snapshot_id,'projectId',s.project_id,'studentId',ref.public_id,'studentName',person.display_name,
      'profileRevision',s.profile_revision,'sharedAt',s.created_at
    ) AS item
    FROM service.student_hub_project_snapshots s
    JOIN integration.public_ids ref ON ref.entity_kind='STUDENT_PROFILE' AND ref.canonical_id=s.student_person_id
    JOIN core.people person ON person.person_id=s.student_person_id
    WHERE s.project_id=p_project AND s.family_id=family AND s.organization_id=p_staff_org
      AND service.student_hub_project_staff(s,p_staff_org) AND service.student_hub_snapshot_current(s)
    ORDER BY s.created_at DESC,s.snapshot_id DESC LIMIT 20
  ) listed;
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROJECT_SNAPSHOT',p_project,true,'STUDENT_HUB_STAFF_PROJECT_SHARE_LIST');
  RETURN jsonb_build_object('status','ALLOW','data',payload);
END
$fn$;

-- The public entry is in the existing Hub schema allowlist. No direct SQL tables
-- are granted to the HTTP login/role. p_staff_org is supplied by the Core resolver.
CREATE FUNCTION education.student_hub_project_snapshot(
  p_student_public_id text,p_project uuid,p_snapshot uuid,p_operation text,
  p_profile_revision integer,p_versions uuid[],p_staff_org uuid,p_request_key text
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE student uuid; family uuid:=auth.current_family_id(); basis record;
  current_profile education.student_hub_profile_revisions%ROWTYPE;
  snapshot service.student_hub_project_snapshots%ROWTYPE;
  education_grant uuid; document_grant uuid; payload jsonb; materials jsonb;
  is_staff boolean:=auth.current_channel()='ADVISOR';
  created boolean:=false;
  pinned_count integer;
  result text:='DENY'; reason text:='STUDENT_HUB_PROJECT_SCOPE_DENIED';
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_student_public_id;
  <<decision>>
  BEGIN
    IF NOT auth.write_context_is_live() OR student IS NULL OR family IS NULL THEN EXIT decision; END IF;
    -- Keep the student's Family collection separate from the project staff view.
    IF p_operation='LIST' THEN
      IF NOT service.student_hub_family_project_access(p_project,student) THEN EXIT decision; END IF;
      SELECT jsonb_build_object(
        'items',coalesce(jsonb_agg(listed.item ORDER BY listed.created_at DESC,listed.snapshot_id DESC),'[]'::jsonb)
      ) INTO payload
      FROM (
        SELECT s.created_at,s.snapshot_id,
          jsonb_build_object('id',s.snapshot_id,'projectId',p_project,'studentId',p_student_public_id,
            'profileRevision',s.profile_revision,'sharedAt',s.created_at,'materials',material_list.materials) AS item
        FROM service.student_hub_project_snapshots s
        CROSS JOIN LATERAL (
          SELECT coalesce(jsonb_agg(jsonb_build_object('versionId',pin.version_id,'category',material.category,
            'sha256',pin.sha256) ORDER BY pin.version_id),'[]'::jsonb) AS materials
          FROM service.student_hub_project_snapshot_materials pin
          CROSS JOIN LATERAL service.student_hub_project_material(pin.version_id,s.family_id,s.student_person_id) material
          WHERE pin.snapshot_id=s.snapshot_id
        ) material_list
        WHERE s.project_id=p_project AND s.family_id=family AND s.student_person_id=student
          AND service.student_hub_family_snapshot_visible(s)
        ORDER BY s.created_at DESC,s.snapshot_id DESC
        LIMIT 20
      ) listed;
      result:='ALLOW'; reason:='STUDENT_HUB_PROJECT_SNAPSHOT_LIST'; EXIT decision;
    END IF;
    IF p_operation='CREATE' THEN
      IF NOT education.student_hub_family_can_access(student) THEN EXIT decision; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||student::text,0));
      IF NOT education.student_hub_family_can_access(student) THEN EXIT decision; END IF;
      IF NOT (core.is_uuid_v7(p_snapshot) AND p_request_key ~ '^[a-zA-Z0-9_-]{16,96}$'
        AND p_profile_revision>0 AND cardinality(p_versions) BETWEEN 0 AND 20
        AND NOT EXISTS (SELECT FROM unnest(p_versions) v WHERE v IS NULL)
        AND cardinality(p_versions)=(SELECT count(DISTINCT v) FROM unnest(p_versions) v)) IS TRUE THEN
        result:='INVALID'; reason:='STUDENT_HUB_PROJECT_INPUT_INVALID'; EXIT decision;
      END IF;
      SELECT * INTO basis FROM service.student_hub_project_basis(p_project,family,student);
      IF NOT FOUND THEN EXIT decision; END IF;
      SELECT * INTO snapshot FROM service.student_hub_project_snapshots s
      WHERE s.project_id=p_project AND s.student_person_id=student AND s.family_id=family
        AND s.authorizer_id=auth.current_principal_id() AND s.request_key=p_request_key;
      IF FOUND THEN
        IF snapshot.profile_revision<>p_profile_revision OR
          ARRAY(SELECT pin.version_id FROM service.student_hub_project_snapshot_materials pin
            WHERE pin.snapshot_id=snapshot.snapshot_id ORDER BY pin.version_id) <>
          ARRAY(SELECT v FROM unnest(p_versions) v ORDER BY v) THEN
          result:='CONFLICT'; reason:='STUDENT_HUB_PROJECT_REQUEST_CONFLICT'; EXIT decision;
        END IF;
      ELSE
      SELECT * INTO current_profile FROM education.student_hub_profile_revisions WHERE student_person_id=student
        ORDER BY revision DESC LIMIT 1;
      IF NOT FOUND OR current_profile.family_id<>family THEN EXIT decision; END IF;
      IF current_profile.revision<>p_profile_revision THEN
        result:='CONFLICT'; reason:='STUDENT_HUB_PROJECT_PROFILE_CONFLICT'; EXIT decision;
      END IF;
      SELECT g.consent_id INTO education_grant FROM consent.grants g
      WHERE g.grantor_person_id=auth.current_actor_person_id() AND g.family_id=family AND g.subject_person_id=student
        AND service.student_hub_grant_current(g.consent_id,family,student,auth.current_actor_person_id(),'EDUCATION_CASE');
      IF education_grant IS NULL THEN EXIT decision; END IF;
      IF cardinality(p_versions)>0 THEN
        IF NOT education.student_hub_document_access(student) OR EXISTS (
          SELECT FROM unnest(p_versions) v WHERE NOT EXISTS (SELECT FROM service.student_hub_project_material(v,family,student))
        ) THEN EXIT decision; END IF;
        SELECT g.consent_id INTO document_grant FROM consent.grants g
        WHERE g.grantor_person_id=auth.current_actor_person_id() AND g.family_id=family AND g.subject_person_id=student
          AND service.student_hub_grant_current(g.consent_id,family,student,auth.current_actor_person_id(),'DOCUMENT_READ');
        IF document_grant IS NULL THEN EXIT decision; END IF;
      END IF;
      INSERT INTO service.student_hub_project_snapshots
        (snapshot_id,project_id,project_subject_id,project_party_id,organization_id,family_id,student_person_id,
          profile_revision,authorizer_id,request_key,education_grant_id,document_grant_id)
      VALUES(p_snapshot,p_project,basis.subject_id,basis.party_id,basis.organization_id,family,student,
        p_profile_revision,auth.current_principal_id(),p_request_key,education_grant,document_grant) RETURNING * INTO snapshot;
      INSERT INTO service.student_hub_project_snapshot_materials(snapshot_id,version_id,sha256)
      SELECT p_snapshot,material.version_id,material.sha256 FROM unnest(p_versions) v
        CROSS JOIN LATERAL service.student_hub_project_material(v,family,student) material;
      GET DIAGNOSTICS pinned_count=ROW_COUNT;
      IF pinned_count<>cardinality(p_versions) THEN
        RAISE EXCEPTION 'STUDENT_HUB_SHARE_CHANGED' USING ERRCODE='40001';
      END IF;
      created:=true;
      END IF;
    ELSE
      SELECT * INTO snapshot FROM service.student_hub_project_snapshots s WHERE s.snapshot_id=p_snapshot
        AND s.project_id=p_project AND s.family_id=family AND s.student_person_id=student;
      IF NOT FOUND THEN EXIT decision; END IF;
    END IF;
    IF p_operation='REVOKE' THEN
      IF NOT education.student_hub_can_withdraw_material(student) THEN EXIT decision; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||student::text,0));
      IF NOT education.student_hub_can_withdraw_material(student) THEN EXIT decision; END IF;
      INSERT INTO service.student_hub_project_snapshot_revocations(snapshot_id,revoked_by)
        VALUES(p_snapshot,auth.current_principal_id()) ON CONFLICT DO NOTHING;
      payload:=jsonb_build_object('revoked',true);
      result:='ALLOW'; reason:='STUDENT_HUB_PROJECT_SHARE_REVOKED'; EXIT decision;
    END IF;
    IF p_operation NOT IN ('GET','CREATE') OR p_operation IS NULL THEN EXIT decision; END IF;
    IF NOT service.student_hub_snapshot_current(snapshot)
      OR NOT (CASE WHEN is_staff THEN service.student_hub_project_staff(snapshot,p_staff_org)
        ELSE education.student_hub_family_can_access(student)
          AND (snapshot.document_grant_id IS NULL OR education.student_hub_document_access(student)) END)
      THEN EXIT decision; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('versionId',pin.version_id,'category',d.document_kind,'sha256',pin.sha256)
      ORDER BY pin.version_id),'[]'::jsonb) INTO materials
    FROM service.student_hub_project_snapshot_materials pin JOIN docs.document_versions v USING(version_id)
    JOIN docs.documents d USING(document_id) WHERE pin.snapshot_id=snapshot.snapshot_id;
    SELECT jsonb_build_object('id',snapshot.snapshot_id,'projectId',p_project,'studentId',p_student_public_id,
      'profileRevision',snapshot.profile_revision,'sections',r.sections,'materials',materials,'sharedAt',snapshot.created_at)
    INTO payload FROM education.student_hub_profile_revisions r
    WHERE r.student_person_id=student AND r.revision=snapshot.profile_revision AND r.family_id=family;
    IF payload IS NULL THEN EXIT decision; END IF;
    result:='ALLOW'; reason:=CASE WHEN p_operation='CREATE' THEN 'STUDENT_HUB_PROJECT_SHARED' ELSE 'STUDENT_HUB_PROJECT_READ' END;
  END decision;
  -- If a concurrent entitlement change is observed before release, never leave a
  -- newly created share behind after returning DENY.
  IF created AND result<>'ALLOW' THEN
    RAISE EXCEPTION 'STUDENT_HUB_SHARE_CHANGED' USING ERRCODE='40001';
  END IF;
  PERFORM audit.record_write_decision(CASE WHEN p_operation IN ('CREATE','REVOKE') THEN 'WRITE' ELSE 'READ' END,
    'STUDENT_HUB_PROJECT_SNAPSHOT',CASE WHEN p_operation='LIST' THEN p_project ELSE coalesce(snapshot.snapshot_id,p_snapshot) END,result='ALLOW',reason);
  RETURN jsonb_build_object('status',result,'data',payload);
END
$fn$;

REVOKE ALL ON FUNCTION service.student_hub_project_basis(uuid,uuid,uuid),
  service.student_hub_grant_current(uuid,uuid,uuid,uuid,text),
  service.student_hub_sharer_current(service.student_hub_project_snapshots),
  service.student_hub_project_assigned(uuid,uuid),
  service.student_hub_project_staff(service.student_hub_project_snapshots,uuid),
  service.student_hub_project_material(uuid,uuid,uuid),
  service.student_hub_snapshot_current(service.student_hub_project_snapshots),
  service.student_hub_family_project_access(uuid,uuid),
  service.student_hub_family_snapshot_visible(service.student_hub_project_snapshots),
  education.student_hub_staff_project_shares(uuid,uuid),
  education.student_hub_project_snapshot(text,uuid,uuid,text,integer,uuid[],uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_staff_project_shares(uuid,uuid),
  education.student_hub_project_snapshot(text,uuid,uuid,text,integer,uuid[],uuid,text)
  TO phoenix_canonical_student_hub;
COMMIT;
