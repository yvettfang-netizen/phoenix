BEGIN;

-- Forward candidate for dedicated synthetic databases only. No new identity or student table.
CREATE ROLE phoenix_canonical_student_hub NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

CREATE TABLE education.student_hub_profile_revisions (
  student_person_id uuid NOT NULL REFERENCES core.student_profiles(person_id),
  revision integer NOT NULL CHECK (revision > 0),
  family_id uuid NOT NULL REFERENCES core.families,
  entry_mode text NOT NULL CHECK (entry_mode IN ('RESUME_FIRST','GUIDED')),
  source_kind text NOT NULL DEFAULT 'SELF_REPORTED' CHECK (source_kind IN ('SELF_REPORTED','MATERIAL_CONFIRMED')),
  review_status text NOT NULL DEFAULT 'UNVERIFIED' CHECK (review_status = 'UNVERIFIED'),
  sections jsonb NOT NULL,
  authored_by uuid NOT NULL REFERENCES auth.principals,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (student_person_id, revision)
);
ALTER TABLE education.student_hub_profile_revisions ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_hub_revision_immutable
  BEFORE UPDATE OR DELETE ON education.student_hub_profile_revisions
  FOR EACH ROW EXECUTE FUNCTION education.reject_append_only_change();

-- A live Family session must have the student's own adult consent or current verified
-- Education guardianship and the guardian's matching consent while the student is a minor.
CREATE FUNCTION education.student_hub_family_can_access(p_student uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog
RETURN coalesce(
  core.actor_can_manage_subject(p_student,'EDUCATION')
  AND EXISTS (SELECT FROM core.student_profiles sp WHERE sp.person_id=p_student)
  AND EXISTS (SELECT FROM auth.principals a WHERE a.principal_id=auth.current_principal_id()
     AND a.person_id=auth.current_actor_person_id() AND a.principal_kind='FAMILY' AND a.status='ACTIVE')
  AND EXISTS (
    SELECT FROM consent.grants g
    WHERE g.family_id=auth.current_family_id() AND g.subject_person_id=p_student
      AND g.grantee_person_id=auth.current_actor_person_id() AND g.grantor_person_id=auth.current_actor_person_id()
      AND g.purpose='EDUCATION_CASE' AND g.data_class='EDUCATION' AND g.status='ACTIVE'
      AND g.granted_at<=clock_timestamp() AND g.expires_at>clock_timestamp()
      AND ((p_student=auth.current_actor_person_id() AND core.current_civil_capacity(p_student)='ADULT_VERIFIED')
        OR (p_student<>auth.current_actor_person_id() AND core.current_civil_capacity(p_student)='MINOR_VERIFIED'
          AND EXISTS (SELECT FROM core.guardian_authorities ga
            WHERE ga.family_id=g.family_id AND ga.guardian_person_id=g.grantee_person_id AND ga.subject_person_id=p_student
              AND ga.scope='EDUCATION' AND ga.evidence_level='VERIFIED' AND ga.lifecycle_status='ACTIVE'
              AND ga.revoked_at IS NULL AND ga.valid_from<=clock_timestamp() AND ga.valid_until>clock_timestamp())))
  ),false);

-- Strict sections only. Values are declarations, never official records, identity, or authorization.
CREATE FUNCTION education.student_hub_valid_sections(p_sections jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog
AS $fn$
DECLARE section text; items jsonb; item jsonb; allowed text[]; required text;
BEGIN
  IF jsonb_typeof(p_sections) IS DISTINCT FROM 'object' OR octet_length(p_sections::text)>65536 THEN RETURN false; END IF;
  FOR section,items IN SELECT * FROM jsonb_each(p_sections) LOOP
    CASE section
      WHEN 'education' THEN allowed:=ARRAY['school','level','program','qualification','start','end']; required:='school';
      WHEN 'scores' THEN allowed:=ARRAY['subject','score','scale','date']; required:='subject';
      WHEN 'languages' THEN allowed:=ARRAY['exam','score','scale','date']; required:='exam';
      WHEN 'experiences' THEN allowed:=ARRAY['title','organization','start','end','description']; required:='title';
      WHEN 'certificates' THEN allowed:=ARRAY['title','issuer','date','description']; required:='title';
      WHEN 'essays' THEN allowed:=ARRAY['title','body']; required:='title';
      ELSE RETURN false;
    END CASE;
    IF jsonb_typeof(items)<>'array' THEN RETURN false; END IF;
    IF jsonb_array_length(items)>30 THEN RETURN false; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
      IF jsonb_typeof(item)<>'object' THEN RETURN false; END IF;
      IF NOT (item ? required) OR EXISTS (
        SELECT FROM jsonb_each(item) e WHERE NOT e.key=ANY(allowed) OR jsonb_typeof(e.value)<>'string'
          OR length(btrim(e.value #>> '{}')) NOT BETWEEN 1 AND
            (CASE e.key WHEN 'body' THEN 12000 WHEN 'description' THEN 2000 ELSE 300 END)
      ) THEN RETURN false; END IF;
    END LOOP;
  END LOOP;
  RETURN true;
END
$fn$;

CREATE FUNCTION education.student_hub_list() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE result jsonb;
BEGIN
  IF NOT (auth.write_context_is_live() AND auth.current_channel()='FAMILY' AND core.current_actor_is_family_member()) IS TRUE THEN
    PERFORM audit.record_write_decision('READ','STUDENT_HUB_LIST',NULL,false,'STUDENT_HUB_FAMILY_REQUIRED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('studentId',i.public_id,'name',p.display_name,'revision',coalesce(v.revision,0))
      ORDER BY p.display_name,p.person_id),'[]'::jsonb) INTO result
  FROM core.family_memberships m JOIN core.people p ON p.person_id=m.person_id
  JOIN integration.public_ids i ON i.entity_kind='STUDENT_PROFILE' AND i.canonical_id=p.person_id
  LEFT JOIN LATERAL (
    SELECT r.revision,r.family_id FROM education.student_hub_profile_revisions r
    WHERE r.student_person_id=p.person_id ORDER BY r.revision DESC LIMIT 1
  ) v ON true
  WHERE m.family_id=auth.current_family_id() AND education.student_hub_family_can_access(p.person_id)
    AND (v.family_id IS NULL OR v.family_id=m.family_id);
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_LIST',NULL,true,'STUDENT_HUB_FAMILY_SCOPED');
  RETURN jsonb_build_object('status','ALLOW','data',result);
END
$fn$;

CREATE FUNCTION education.student_hub_profile(p_public_id text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE r education.student_hub_profile_revisions%ROWTYPE; p_student uuid;
BEGIN
  SELECT canonical_id INTO p_student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_public_id;
  IF education.student_hub_family_can_access(p_student) THEN
    SELECT * INTO r FROM education.student_hub_profile_revisions
    WHERE student_person_id=p_student ORDER BY revision DESC LIMIT 1;
    IF r.family_id IS NULL OR r.family_id=auth.current_family_id() THEN
      PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROFILE',p_student,true,'STUDENT_HUB_FAMILY_SCOPED');
      RETURN jsonb_build_object('status','ALLOW','data',jsonb_build_object('studentId',p_public_id,'revision',coalesce(r.revision,0),
        'entryMode',r.entry_mode,'source',r.source_kind,'review',r.review_status,'updatedAt',r.created_at,
        'sections',coalesce(r.sections,'{}'::jsonb)));
    END IF;
  END IF;
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROFILE',p_student,false,'STUDENT_HUB_ACCESS_DENIED');
  RETURN jsonb_build_object('status','DENY');
END
$fn$;

CREATE FUNCTION education.student_hub_save(p_public_id text,p_expected integer,p_mode text,p_sections jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE r education.student_hub_profile_revisions%ROWTYPE; p_student uuid;
BEGIN
  SELECT canonical_id INTO p_student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_public_id;
  IF NOT education.student_hub_family_can_access(p_student) THEN
    PERFORM audit.record_write_decision('WRITE','STUDENT_HUB_PROFILE',p_student,false,'STUDENT_HUB_ACCESS_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  -- Serialize first-write and edits for one Canonical student across every Family context.
  PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||p_student::text,0));
  SELECT * INTO r FROM education.student_hub_profile_revisions
  WHERE student_person_id=p_student ORDER BY revision DESC LIMIT 1;
  IF NOT education.student_hub_family_can_access(p_student) OR
    (r.family_id IS NOT NULL AND r.family_id<>auth.current_family_id()) THEN
    PERFORM audit.record_write_decision('WRITE','STUDENT_HUB_PROFILE',p_student,false,'STUDENT_HUB_ACCESS_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  IF NOT (p_mode IN ('RESUME_FIRST','GUIDED') AND p_expected BETWEEN 0 AND 2147483646
    AND education.student_hub_valid_sections(p_sections)) IS TRUE THEN
    PERFORM audit.record_write_decision('WRITE','STUDENT_HUB_PROFILE',p_student,false,'STUDENT_HUB_PROFILE_INVALID');
    RETURN jsonb_build_object('status','INVALID');
  END IF;
  IF coalesce(r.revision,0)<>p_expected THEN
    PERFORM audit.record_write_decision('WRITE','STUDENT_HUB_PROFILE',p_student,false,'STUDENT_HUB_REVISION_CONFLICT');
    RETURN jsonb_build_object('status','CONFLICT');
  END IF;
  INSERT INTO education.student_hub_profile_revisions
      (student_person_id,revision,family_id,entry_mode,sections,authored_by)
  VALUES(p_student,p_expected+1,auth.current_family_id(),p_mode,p_sections,auth.current_principal_id());
  PERFORM audit.record_write_decision('WRITE','STUDENT_HUB_PROFILE',p_student,true,'STUDENT_HUB_REVISION_SAVED');
  RETURN education.student_hub_profile(p_public_id);
END
$fn$;

-- The history projection contains provenance only. Pinned project copies and
-- profile contents remain accessible through their existing scoped routes.
CREATE FUNCTION education.student_hub_profile_history(p_public_id text,p_before integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE student uuid; family uuid:=auth.current_family_id(); owner_family uuid; result jsonb;
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_public_id;
  IF NOT (auth.write_context_is_live() AND auth.current_channel()='FAMILY'
    AND education.student_hub_family_can_access(student)) IS TRUE THEN
    PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROFILE_HISTORY',student,false,'STUDENT_HUB_ACCESS_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  SELECT r.family_id INTO owner_family FROM education.student_hub_profile_revisions r
    WHERE r.student_person_id=student ORDER BY r.revision DESC LIMIT 1;
  IF owner_family IS NOT NULL AND owner_family IS DISTINCT FROM family THEN
    PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROFILE_HISTORY',student,false,'STUDENT_HUB_ACCESS_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  IF p_before IS NOT NULL AND p_before<=0 THEN RETURN jsonb_build_object('status','INVALID'); END IF;
  SELECT jsonb_build_object(
    'items',coalesce(jsonb_agg(jsonb_build_object('revision',recent.revision,'entryMode',recent.entry_mode,
      'source',recent.source_kind,'review',recent.review_status,'updatedAt',recent.created_at)
      ORDER BY recent.revision DESC) FILTER (WHERE recent.position<=20),'[]'::jsonb),
    'nextBefore',CASE WHEN count(*)>20 THEN min(recent.revision) FILTER (WHERE recent.position<=20) END
  ) INTO result
  FROM (
    SELECT r.revision,r.entry_mode,r.source_kind,r.review_status,r.created_at,
      row_number() OVER (ORDER BY r.revision DESC) AS position
    FROM education.student_hub_profile_revisions r WHERE r.student_person_id=student AND r.family_id=family
      AND (p_before IS NULL OR r.revision<p_before)
    ORDER BY r.revision DESC LIMIT 21
  ) recent;
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROFILE_HISTORY',student,true,'STUDENT_HUB_FAMILY_SCOPED');
  RETURN jsonb_build_object('status','ALLOW','data',result);
END
$fn$;

REVOKE ALL ON FUNCTION education.student_hub_family_can_access(uuid),education.student_hub_valid_sections(jsonb),
  education.student_hub_list(),education.student_hub_profile(text),education.student_hub_save(text,integer,text,jsonb),
  education.student_hub_profile_history(text,integer) FROM PUBLIC;
GRANT USAGE ON SCHEMA auth,education TO phoenix_canonical_student_hub;
GRANT EXECUTE ON FUNCTION auth.clear_context(),auth.redeem_context_ticket(uuid,uuid),
  education.student_hub_list(),education.student_hub_profile(text),education.student_hub_save(text,integer,text,jsonb),
  education.student_hub_profile_history(text,integer)
  TO phoenix_canonical_student_hub;

-- Read existing Canonical applications; status and events keep their current
-- owners. A list never returns official receipts, external references or staff IDs.
CREATE FUNCTION education.student_hub_application_history(p_public_id text,p_before uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE student uuid; family uuid:=auth.current_family_id(); cursor_at timestamptz; result jsonb;
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_public_id;
  IF NOT (auth.write_context_is_live() AND auth.current_channel()='FAMILY'
    AND education.student_hub_family_can_access(student)) IS TRUE THEN
    PERFORM audit.record_write_decision('READ','STUDENT_HUB_APPLICATION_HISTORY',student,false,'STUDENT_HUB_ACCESS_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;
  IF p_before IS NOT NULL THEN
    SELECT a.created_at INTO cursor_at FROM education.applications a
      WHERE a.application_id=p_before AND a.family_id=family AND a.student_person_id=student;
    IF NOT FOUND THEN
      PERFORM audit.record_write_decision('READ','STUDENT_HUB_APPLICATION_HISTORY',student,false,'STUDENT_HUB_CURSOR_INVALID');
      RETURN jsonb_build_object('status','INVALID');
    END IF;
  END IF;
  WITH recent AS (
    SELECT a.application_id,a.institution_label,a.program_label,a.cycle_label,a.status,a.created_at,a.updated_at,
      row_number() OVER (ORDER BY a.created_at DESC,a.application_id DESC) AS position
    FROM education.applications a WHERE a.family_id=family AND a.student_person_id=student
      AND (p_before IS NULL OR (a.created_at,a.application_id)<(cursor_at,p_before))
    ORDER BY a.created_at DESC,a.application_id DESC LIMIT 21
  )
  SELECT jsonb_build_object(
    'items',coalesce(jsonb_agg(jsonb_build_object('id',r.application_id,'institution',r.institution_label,
      'program',r.program_label,'cycle',r.cycle_label,'status',r.status,'updatedAt',r.updated_at,
      'events',coalesce((SELECT jsonb_agg(jsonb_build_object('status',e.to_status,'changedAt',e.changed_at)
        ORDER BY e.changed_at DESC,e.event_id DESC) FROM (
          SELECT event.to_status,event.changed_at,event.event_id FROM education.application_status_events event
          WHERE event.application_id=r.application_id AND event.to_status IN ('DRAFT','READY','SUBMITTED','DECIDED','WITHDRAWN')
          ORDER BY event.changed_at DESC,event.event_id DESC LIMIT 10
        ) e),'[]'::jsonb)) ORDER BY r.position) FILTER (WHERE r.position<=20),'[]'::jsonb),
    'nextBefore',(SELECT boundary.application_id FROM recent boundary WHERE boundary.position=20
      AND EXISTS (SELECT FROM recent overflow WHERE overflow.position=21))
  ) INTO result FROM recent r;
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_APPLICATION_HISTORY',student,true,'STUDENT_HUB_FAMILY_SCOPED');
  RETURN jsonb_build_object('status','ALLOW','data',result);
END
$fn$;
REVOKE ALL ON FUNCTION education.student_hub_application_history(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_application_history(text,uuid) TO phoenix_canonical_student_hub;
COMMIT;
