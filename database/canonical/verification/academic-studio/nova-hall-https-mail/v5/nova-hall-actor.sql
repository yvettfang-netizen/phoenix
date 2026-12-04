-- Body for the formal migration after the Canonical Academy capabilities.
CREATE TABLE auth.novahall_identity_workspaces (
  external_identity_id uuid PRIMARY KEY REFERENCES auth.external_identities,
  workspace text NOT NULL CHECK (workspace IN ('teacher','student','guardian')),
  family_id uuid REFERENCES core.families,
  approved_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  revoked_by_principal_id uuid REFERENCES auth.principals,
  CHECK ((workspace='guardian')=(family_id IS NOT NULL)),
  CHECK ((revoked_at IS NULL)=(revoked_by_principal_id IS NULL))
);
ALTER TABLE auth.novahall_identity_workspaces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE auth.novahall_identity_workspaces
  FROM PUBLIC, phoenix_canonical_app, phoenix_canonical_reader, phoenix_canonical_context_binder;

-- Keep the current Canonical permission checks private to the two boundaries below.
CREATE FUNCTION auth.novahall_actor_scope(p_principal_id uuid)
RETURNS TABLE (principal_id uuid,person_id uuid,channel text,family_id uuid,workspace text)
LANGUAGE sql VOLATILE
SET search_path = pg_catalog
AS $fn$
  WITH checked_at AS MATERIALIZED (
    SELECT clock_timestamp() AS instant
  ), actor AS MATERIALIZED (
    SELECT p.principal_id,p.person_id
    FROM auth.principals p
    WHERE p.principal_id=p_principal_id
      AND p.status='ACTIVE' AND p.person_id IS NOT NULL
  ), enrolled AS NOT MATERIALIZED (
    SELECT ec.class_id,ec.family_id,ec.student_person_id
    FROM learning.enrollment_class ec
    JOIN learning.enrollment e USING (enrollment_id,family_id,student_person_id,course_version_id)
    JOIN learning.class c USING (class_id,course_version_id)
    JOIN core.family_memberships sm ON sm.family_id=ec.family_id AND sm.person_id=ec.student_person_id
    CROSS JOIN checked_at now
    WHERE ec.status='ACTIVE' AND e.status='ACTIVE'
      AND c.status IN ('OPEN','RUNNING')
      AND sm.valid_from<=now.instant AND (sm.valid_until IS NULL OR sm.valid_until>now.instant)
  ), guardian_authority AS NOT MATERIALIZED (
    SELECT g.family_id,g.guardian_person_id,g.subject_person_id
    FROM core.guardian_authorities g
    JOIN core.family_memberships gm ON gm.family_id=g.family_id AND gm.person_id=g.guardian_person_id
    CROSS JOIN checked_at now
    WHERE g.evidence_level='VERIFIED' AND g.scope IN ('GENERAL','LEARNING')
      AND g.lifecycle_status='ACTIVE' AND g.revoked_at IS NULL
      AND g.valid_from<=now.instant AND g.valid_until>now.instant
      AND gm.valid_from<=now.instant AND (gm.valid_until IS NULL OR gm.valid_until>now.instant)
  ), learning_consent AS NOT MATERIALIZED (
    SELECT g.family_id,g.subject_person_id
    FROM consent.grants g
    JOIN actor a ON a.person_id=g.grantee_person_id
    CROSS JOIN checked_at now
    WHERE g.purpose='LEARNING_RECORD' AND g.data_class='LEARNING'
      AND g.status='ACTIVE' AND g.withdrawn_at IS NULL
      AND g.granted_at<=now.instant AND g.expires_at>now.instant
      AND (
        (g.grantor_person_id=g.subject_person_id
          AND core.current_civil_capacity(g.subject_person_id)='ADULT_VERIFIED')
        OR EXISTS (
          SELECT 1 FROM guardian_authority ga
          WHERE ga.family_id=g.family_id AND ga.guardian_person_id=g.grantor_person_id
            AND ga.subject_person_id=g.subject_person_id
        )
      )
  ), scopes AS (
    SELECT 'STAFF'::text AS channel,NULL::uuid AS family_id,'teacher'::text AS workspace
    FROM actor a
    WHERE EXISTS (
      SELECT 1 FROM learning.teacher t
      JOIN learning.teacher_assignment ta ON ta.teacher_person_id=t.teacher_person_id
      JOIN enrolled e ON e.class_id=ta.class_id
      JOIN learning_consent lc ON lc.family_id=e.family_id AND lc.subject_person_id=e.student_person_id
      CROSS JOIN checked_at now
      WHERE t.teacher_person_id=a.person_id AND t.status='ACTIVE'
        AND ta.status='ACTIVE' AND ta.revoked_at IS NULL
        AND ta.valid_from<=now.instant AND ta.valid_until>now.instant
    )
    UNION ALL
    SELECT 'STUDENT',NULL::uuid,'student'
    FROM actor a
    WHERE EXISTS (
      SELECT 1 FROM enrolled e
      JOIN learning_consent lc ON lc.family_id=e.family_id AND lc.subject_person_id=e.student_person_id
      WHERE e.student_person_id=a.person_id
    )
    UNION ALL
    SELECT DISTINCT 'FAMILY',ga.family_id,'guardian'
    FROM actor a
    JOIN guardian_authority ga ON ga.guardian_person_id=a.person_id
    JOIN enrolled e ON e.family_id=ga.family_id AND e.student_person_id=ga.subject_person_id
    JOIN learning_consent lc ON lc.family_id=e.family_id AND lc.subject_person_id=e.student_person_id
  )
  SELECT a.principal_id,a.person_id,s.channel,s.family_id,s.workspace
  FROM actor a, scopes s
  -- An invitation has one workspace. Never guess between roles or families.
  WHERE (SELECT count(*) FROM scopes)=1
$fn$;

-- The authenticated, deployment-pinned OIDC issuer and subject resolve afresh
-- both before issuing a V5 session and before reusing one.
CREATE FUNCTION auth.resolve_novahall_actor(p_issuer text,p_subject text)
RETURNS TABLE (principal_id uuid,person_id uuid,channel text,family_id uuid,workspace text)
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
  SELECT s.principal_id,s.person_id,s.channel,s.family_id,s.workspace
  FROM auth.novahall_actor_scope(auth.resolve_external_identity(p_issuer,p_subject)) s
  JOIN auth.external_identities e ON e.principal_id=s.principal_id
    AND e.issuer=p_issuer AND e.subject=p_subject AND e.status='ACTIVE'
  JOIN auth.novahall_identity_workspaces w ON w.external_identity_id=e.external_identity_id
    AND w.workspace=s.workspace AND w.family_id IS NOT DISTINCT FROM s.family_id
    AND w.revoked_at IS NULL
$fn$;

-- Owner-only approval for a Core subject and its exact Canonical scope.
-- An existing matching external identity can be deliberately adopted.
CREATE FUNCTION auth.register_novahall_actor(
  p_id uuid,p_issuer text,p_subject text,p_principal_id uuid,p_workspace text,p_family_id uuid
) RETURNS boolean
LANGUAGE plpgsql VOLATILE
SET search_path = pg_catalog
AS $fn$
BEGIN
  IF (auth.is_internal_service() AND core.is_uuid_v7(p_id)
      AND length(p_issuer)<=500
      AND p_issuer ~ '^https://[a-zA-Z0-9.-]+(:[1-9][0-9]{0,4})?/canonical-identity$'
      AND p_subject ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{2,79}$'
      AND p_workspace IN ('teacher','student','guardian')
      AND (p_workspace='guardian')=(p_family_id IS NOT NULL)) IS NOT TRUE THEN
    RETURN audit.record_write_decision('MAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,false,'SERVICE_OR_INPUT_DENIED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.novahall_actor_scope(p_principal_id) s
    WHERE s.workspace=p_workspace AND s.family_id IS NOT DISTINCT FROM p_family_id) THEN
    RETURN audit.record_write_decision('MAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,false,'CURRENT_WORKSPACE_REQUIRED');
  END IF;

  INSERT INTO auth.external_identities(external_identity_id,issuer,subject,principal_id,status,created_by_principal_id)
  SELECT p_id,p_issuer,p_subject,p_principal_id,'ACTIVE',auth.current_principal_id()
  WHERE NOT EXISTS (SELECT 1 FROM auth.external_identities e WHERE e.issuer=p_issuer AND e.subject=p_subject)
  ON CONFLICT DO NOTHING;

  -- Keep the general identity active and unchanged through the approval write.
  PERFORM 1 FROM auth.external_identities e
  WHERE e.external_identity_id=p_id AND e.issuer=p_issuer AND e.subject=p_subject
    AND e.principal_id=p_principal_id AND e.status='ACTIVE'
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN audit.record_write_decision('MAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,false,'IDENTITY_UNAVAILABLE');
  END IF;

  INSERT INTO auth.novahall_identity_workspaces(external_identity_id,workspace,family_id,approved_by_principal_id)
  VALUES (p_id,p_workspace,p_family_id,auth.current_principal_id())
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    RETURN audit.record_write_decision('MAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,true,'SERVICE_MAPPED');
  END IF;
  IF EXISTS (
    SELECT 1 FROM auth.novahall_identity_workspaces w
    WHERE w.external_identity_id=p_id AND w.workspace=p_workspace
      AND w.family_id IS NOT DISTINCT FROM p_family_id AND w.revoked_at IS NULL
  ) THEN
    RETURN audit.record_write_decision('MAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,true,'SERVICE_ALREADY_MAPPED');
  END IF;
  RETURN audit.record_write_decision('MAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,false,'WORKSPACE_APPROVAL_UNAVAILABLE');
END
$fn$;

-- Revoke Nova Hall independently of other applications using the external identity.
CREATE FUNCTION auth.revoke_novahall_actor(p_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE
SET search_path = pg_catalog
AS $fn$
BEGIN
  IF (auth.is_internal_service() AND core.is_uuid_v7(p_id)) IS NOT TRUE THEN
    RETURN audit.record_write_decision('UNMAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,false,'SERVICE_OR_INPUT_DENIED');
  END IF;
  UPDATE auth.novahall_identity_workspaces
  SET revoked_at=clock_timestamp(),revoked_by_principal_id=auth.current_principal_id()
  WHERE external_identity_id=p_id AND revoked_at IS NULL;
  IF NOT FOUND THEN
    RETURN audit.record_write_decision('UNMAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,false,'WORKSPACE_APPROVAL_UNAVAILABLE');
  END IF;
  RETURN audit.record_write_decision('UNMAP','NOVAHALL_EXTERNAL_IDENTITY',p_id,true,'SERVICE_REVOKED');
END
$fn$;

REVOKE ALL ON FUNCTION auth.novahall_actor_scope(uuid),
  auth.register_novahall_actor(uuid,text,text,uuid,text,uuid), auth.revoke_novahall_actor(uuid)
  FROM PUBLIC, phoenix_canonical_app, phoenix_canonical_reader, phoenix_canonical_context_binder;
REVOKE ALL ON FUNCTION auth.resolve_novahall_actor(text,text)
  FROM PUBLIC, phoenix_canonical_app, phoenix_canonical_reader;
GRANT EXECUTE ON FUNCTION auth.resolve_novahall_actor(text,text)
  TO phoenix_canonical_context_binder;
