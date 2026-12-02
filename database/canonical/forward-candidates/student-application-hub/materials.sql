BEGIN;

-- Install only after profile.sql in a disposable test database. Canonical owns both
-- the immutable version row and its application-encrypted private object.
CREATE TABLE docs.student_hub_private_objects (
  version_id uuid PRIMARY KEY REFERENCES docs.document_versions(version_id),
  uploader_id uuid NOT NULL REFERENCES auth.principals,
  family_id uuid NOT NULL REFERENCES core.families,
  subject_person_id uuid NOT NULL REFERENCES core.student_profiles(person_id),
  request_key text NOT NULL CHECK (request_key ~ '^[a-zA-Z0-9_-]{16,96}$'),
  request_sha256 text NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
  mime_type text NOT NULL CHECK (mime_type IN (
    'application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png')),
  parser_status text NOT NULL CHECK (parser_status IN ('NEEDS_CONFIRMATION','MANUAL_REVIEW','FAILED')),
  key_id text NOT NULL CHECK (key_id ~ '^[a-zA-Z0-9_-]{1,64}$'),
  sealed bytea NOT NULL CHECK (octet_length(sealed) BETWEEN 33 AND 10747904),
  UNIQUE(family_id,subject_person_id,uploader_id,request_key)
);
ALTER TABLE docs.student_hub_private_objects ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_hub_private_object_immutable BEFORE UPDATE OR DELETE ON docs.student_hub_private_objects
  FOR EACH ROW EXECUTE FUNCTION docs.protect_document_version();

CREATE FUNCTION education.student_hub_document_access(p_student uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN coalesce(education.student_hub_family_can_access(p_student)
  AND docs.can_read_document(p_student,'EDUCATION')
  AND EXISTS (SELECT FROM consent.grants g WHERE g.family_id=auth.current_family_id()
    AND g.subject_person_id=p_student AND g.grantee_person_id=auth.current_actor_person_id()
    AND g.grantor_person_id=auth.current_actor_person_id() AND g.purpose='DOCUMENT_READ'
    AND g.data_class='EDUCATION' AND g.status='ACTIVE'
    AND g.granted_at<=clock_timestamp() AND g.expires_at>clock_timestamp())
  AND EXISTS (
    SELECT FROM education.student_hub_profile_revisions r WHERE r.student_person_id=p_student AND r.family_id=auth.current_family_id()
  ), false);

-- Withdrawal narrows rights and must still be available after a read grant ends.
CREATE FUNCTION education.student_hub_can_withdraw_material(p_student uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
RETURN coalesce(core.actor_can_manage_subject(p_student,'EDUCATION')
  AND EXISTS (SELECT FROM auth.principals a WHERE a.principal_id=auth.current_principal_id()
    AND a.person_id=auth.current_actor_person_id() AND a.principal_kind='FAMILY' AND a.status='ACTIVE')
  AND (p_student=auth.current_actor_person_id() OR (
    core.current_civil_capacity(p_student)='MINOR_VERIFIED' AND EXISTS (
      SELECT FROM core.guardian_authorities ga WHERE ga.family_id=auth.current_family_id()
        AND ga.guardian_person_id=auth.current_actor_person_id() AND ga.subject_person_id=p_student
        AND ga.scope='EDUCATION' AND ga.evidence_level='VERIFIED' AND ga.lifecycle_status='ACTIVE'
        AND ga.revoked_at IS NULL AND ga.valid_from<=clock_timestamp() AND ga.valid_until>clock_timestamp()
    ))),false);

CREATE FUNCTION education.student_hub_material(
  p_student_public_id text,p_op text,p_document uuid,p_version uuid,p_input jsonb,p_sealed bytea
) RETURNS TABLE(result jsonb,object_bytes bytea)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE student uuid; family uuid; d docs.documents%ROWTYPE; v docs.document_versions%ROWTYPE;
  o docs.student_hub_private_objects%ROWTYPE; category text; expected integer; days integer; size_bytes bigint;
  outcome text:='DENY'; reason text:='STUDENT_HUB_DOCUMENT_SCOPE_DENIED'; payload jsonb; bytes bytea;
BEGIN
  SELECT canonical_id INTO student FROM integration.public_ids
    WHERE entity_kind='STUDENT_PROFILE' AND public_id=p_student_public_id;
  family:=auth.current_family_id();
  <<decision>>
  BEGIN
    IF NOT (CASE WHEN p_op='WITHDRAW' THEN education.student_hub_can_withdraw_material(student)
      ELSE education.student_hub_document_access(student) END) THEN EXIT decision; END IF;
    IF p_op IN ('STORE','WITHDRAW') THEN
      -- Same lock as the profile writer. Serialize family anchoring and current-version writes.
      PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||student::text,0));
      IF NOT (CASE WHEN p_op='WITHDRAW' THEN education.student_hub_can_withdraw_material(student)
        ELSE education.student_hub_document_access(student) END) THEN EXIT decision; END IF;
    END IF;
    IF p_op='LIST' THEN
      SELECT coalesce(jsonb_agg(t.payload ORDER BY t.created_at DESC, t.version_id DESC),'[]'::jsonb) INTO payload
      FROM (
        SELECT v0.version_id,v0.created_at,jsonb_build_object(
          'documentId',d0.document_id,'versionId',v0.version_id,'revision',v0.version_no,'category',d0.document_kind,
          'sizeBytes',v0.size_bytes,'sha256',v0.content_sha256,'mimeType',o0.mime_type,'parserStatus',o0.parser_status,
          'createdAt',v0.created_at) AS payload
        FROM docs.documents d0 JOIN LATERAL (
          SELECT * FROM docs.document_versions l WHERE l.document_id=d0.document_id ORDER BY l.version_no DESC LIMIT 1
        ) v0 ON true JOIN docs.student_hub_private_objects o0 ON o0.version_id=v0.version_id
        WHERE d0.family_id=family AND d0.subject_person_id=student AND o0.family_id=family AND o0.subject_person_id=student
          AND d0.data_class='EDUCATION' AND d0.withdrawn_at IS NULL AND d0.retention_until>clock_timestamp()
        ORDER BY v0.created_at DESC,v0.version_id DESC LIMIT 100
      ) t;
      outcome:='ALLOW'; reason:='STUDENT_HUB_DOCUMENT_LIST'; EXIT decision;
    END IF;
    IF p_op='PREFLIGHT' THEN outcome:='ALLOW'; reason:='STUDENT_HUB_DOCUMENT_PREFLIGHT'; EXIT decision; END IF;
    IF p_op='STORE' THEN
      category:=p_input->>'category';
      IF NOT (category IN ('RESUME','TRANSCRIPT','LANGUAGE','ENROLLMENT','GRADUATION','DEGREE','SUPPLEMENTAL',
          'RECOMMENDATION','PERSONAL_STATEMENT','CERTIFICATE','PORTFOLIO')
        AND core.is_uuid_v7(p_version) AND core.is_uuid_v7(p_document)
        AND p_input->>'requestKey' ~ '^[a-zA-Z0-9_-]{16,96}$' AND p_input->>'requestSha256' ~ '^[0-9a-f]{64}$'
        AND p_input->>'sha256' ~ '^[0-9a-f]{64}$' AND p_input->>'sizeBytes' ~ '^[0-9]{1,8}$'
        AND p_input->>'retentionDays' ~ '^[0-9]{1,3}$' AND p_input->>'expected' ~ '^[0-9]{1,9}$'
        AND p_input->>'keyId' ~ '^[a-zA-Z0-9_-]{1,64}$'
        AND p_input->>'mimeType' IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png')
        AND p_input->>'parserStatus' IN ('NEEDS_CONFIRMATION','MANUAL_REVIEW','FAILED')) IS TRUE
        THEN outcome:='INVALID'; reason:='STUDENT_HUB_DOCUMENT_INVALID'; EXIT decision; END IF;
      expected:=(p_input->>'expected')::integer; days:=(p_input->>'retentionDays')::integer;
      size_bytes:=(p_input->>'sizeBytes')::bigint;
      IF NOT (size_bytes BETWEEN 1 AND 10485760 AND days BETWEEN 1 AND 365
        AND octet_length(p_sealed) BETWEEN size_bytes+32 AND size_bytes+262144) IS TRUE
        THEN outcome:='INVALID'; reason:='STUDENT_HUB_DOCUMENT_INVALID'; EXIT decision; END IF;
      SELECT * INTO o FROM docs.student_hub_private_objects x WHERE x.family_id=family AND x.subject_person_id=student
        AND x.uploader_id=auth.current_principal_id() AND x.request_key=p_input->>'requestKey';
      IF FOUND THEN
        SELECT * INTO v FROM docs.document_versions WHERE version_id=o.version_id;
        SELECT * INTO d FROM docs.documents WHERE document_id=v.document_id AND family_id=family AND subject_person_id=student;
        IF NOT FOUND OR d.withdrawn_at IS NOT NULL OR d.retention_until<=clock_timestamp()
          OR o.request_sha256<>p_input->>'requestSha256' OR EXISTS(
            SELECT FROM docs.document_versions x WHERE x.document_id=d.document_id AND x.version_no>v.version_no)
          THEN outcome:='CONFLICT'; reason:='STUDENT_HUB_DOCUMENT_REPLAY_CONFLICT'; EXIT decision; END IF;
      ELSE
        SELECT * INTO d FROM docs.documents WHERE document_id=p_document;
        IF expected=0 THEN
          IF FOUND THEN outcome:='CONFLICT'; reason:='STUDENT_HUB_DOCUMENT_REVISION_CONFLICT'; EXIT decision; END IF;
          INSERT INTO docs.documents(document_id,family_id,subject_person_id,data_class,document_kind,retention_until)
            VALUES(p_document,family,student,'EDUCATION',category,clock_timestamp()+make_interval(days=>days))
            RETURNING * INTO d;
        ELSE
          IF NOT FOUND OR d.family_id<>family OR d.subject_person_id<>student OR d.data_class<>'EDUCATION'
            OR d.withdrawn_at IS NOT NULL OR d.retention_until<=clock_timestamp() THEN EXIT decision; END IF;
          SELECT * INTO v FROM docs.document_versions WHERE document_id=p_document ORDER BY version_no DESC LIMIT 1;
          IF NOT FOUND OR NOT EXISTS (SELECT FROM docs.student_hub_private_objects x WHERE x.version_id=v.version_id
            AND x.family_id=family AND x.subject_person_id=student) THEN EXIT decision; END IF;
          IF v.version_no<>expected OR category<>d.document_kind
            THEN outcome:='CONFLICT'; reason:='STUDENT_HUB_DOCUMENT_REVISION_CONFLICT'; EXIT decision; END IF;
        END IF;
        INSERT INTO docs.document_versions(version_id,document_id,version_no,content_sha256,storage_key,size_bytes)
          VALUES(p_version,p_document,expected+1,p_input->>'sha256','canonical/student-hub/'||p_version::text,size_bytes)
          RETURNING * INTO v;
        INSERT INTO docs.student_hub_private_objects(version_id,uploader_id,family_id,subject_person_id,request_key,request_sha256,
          mime_type,parser_status,key_id,sealed)
          VALUES(p_version,auth.current_principal_id(),family,student,p_input->>'requestKey',p_input->>'requestSha256',
            p_input->>'mimeType',p_input->>'parserStatus',p_input->>'keyId',p_sealed);
      END IF;
      payload:=jsonb_build_object('documentId',v.document_id,'versionId',v.version_id,'revision',v.version_no,
        'category',d.document_kind,'sizeBytes',v.size_bytes,'sha256',v.content_sha256);
      outcome:='ALLOW'; reason:='STUDENT_HUB_DOCUMENT_SAVED'; EXIT decision;
    END IF;
    IF p_op NOT IN ('READ','CHECK','WITHDRAW') OR p_op IS NULL THEN
      outcome:='INVALID'; reason:='STUDENT_HUB_DOCUMENT_INVALID'; EXIT decision;
    END IF;
    SELECT * INTO d FROM docs.documents WHERE document_id=p_document AND family_id=family AND subject_person_id=student
      AND data_class='EDUCATION' AND withdrawn_at IS NULL AND (p_op='WITHDRAW' OR retention_until>clock_timestamp());
    IF NOT FOUND THEN EXIT decision; END IF;
    SELECT * INTO v FROM docs.document_versions WHERE document_id=d.document_id ORDER BY version_no DESC LIMIT 1;
    IF NOT FOUND THEN EXIT decision; END IF;
    IF v.version_id IS DISTINCT FROM p_version THEN
      reason:='STUDENT_HUB_DOCUMENT_VERSION_NOT_CURRENT'; EXIT decision;
    END IF;
    IF p_op='READ' THEN
      SELECT * INTO o FROM docs.student_hub_private_objects x
        WHERE x.version_id=v.version_id AND x.family_id=family AND x.subject_person_id=student;
    ELSE
      PERFORM FROM docs.student_hub_private_objects x
        WHERE x.version_id=v.version_id AND x.family_id=family AND x.subject_person_id=student;
    END IF;
    IF NOT FOUND THEN EXIT decision; END IF;
    IF p_op='WITHDRAW' THEN
      IF NOT docs.withdraw_document(d.document_id) THEN EXIT decision; END IF;
      payload:=jsonb_build_object('withdrawn',true); reason:='STUDENT_HUB_DOCUMENT_WITHDRAWN';
    ELSIF p_op='READ' THEN
      payload:=jsonb_build_object('keyId',o.key_id,'sizeBytes',v.size_bytes,'sha256',v.content_sha256,
        'mimeType',o.mime_type,'category',d.document_kind,'parserStatus',o.parser_status);
      bytes:=o.sealed; reason:='STUDENT_HUB_DOCUMENT_PREPARED';
    ELSE
      payload:=jsonb_build_object('current',true); reason:='STUDENT_HUB_DOCUMENT_RELEASE_CHECK';
    END IF;
    outcome:='ALLOW';
  END decision;
  PERFORM audit.record_write_decision(
    CASE WHEN p_op IN ('STORE','WITHDRAW') THEN 'WRITE' ELSE 'READ' END,
    'STUDENT_HUB_DOCUMENT',p_document,outcome='ALLOW',reason);
  RETURN QUERY SELECT jsonb_build_object('status',outcome,'data',payload),bytes;
END
$fn$;

REVOKE ALL ON FUNCTION education.student_hub_document_access(uuid),education.student_hub_can_withdraw_material(uuid),
  education.student_hub_material(text,text,uuid,uuid,jsonb,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_material(text,text,uuid,uuid,jsonb,bytea)
  TO phoenix_canonical_student_hub;
COMMIT;
