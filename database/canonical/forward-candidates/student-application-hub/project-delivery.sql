BEGIN;

-- The ticketed Hub role has no table reads. Delivery reuses the project's
-- full live scope gate and returns only the selected approved content or pin.
CREATE FUNCTION education.student_hub_project_delivery(
  p_student_public_id text,p_project uuid,p_snapshot uuid,p_item uuid,
  p_kind text,p_recheck boolean,p_staff_org uuid
) RETURNS TABLE(result jsonb,object_bytes bytea)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE snapshot service.student_hub_project_snapshots%ROWTYPE;
  review record; item record; payload jsonb; digest text;
  outcome text:='DENY'; reason text:='STUDENT_HUB_PROJECT_DELIVERY_DENIED';
BEGIN
  <<decision>>
  BEGIN
    IF NOT auth.write_context_is_live() OR p_kind IS NULL OR p_kind NOT IN ('PDF','XLSX','MATERIAL')
      OR p_recheck IS NULL OR core.is_uuid_v7(p_item) IS NOT TRUE THEN EXIT decision; END IF;
    SELECT s.* INTO snapshot FROM service.student_hub_project_snapshots s
    JOIN integration.public_ids i ON i.canonical_id=s.student_person_id AND i.entity_kind='STUDENT_PROFILE'
    WHERE s.snapshot_id=p_snapshot AND s.project_id=p_project AND s.family_id=auth.current_family_id()
      AND i.public_id=p_student_public_id;
    IF NOT FOUND THEN EXIT decision; END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('student-hub:'||snapshot.student_person_id::text,0));
    IF (education.student_hub_project_snapshot(p_student_public_id,p_project,p_snapshot,'GET',NULL,NULL,p_staff_org,NULL)
      ->>'status') IS DISTINCT FROM 'ALLOW' THEN EXIT decision; END IF;

    IF p_kind='MATERIAL' THEN
      SELECT current.sha256,v.size_bytes,o.mime_type,o.key_id,o.parser_status INTO item
      FROM service.student_hub_project_snapshot_materials pin
      CROSS JOIN LATERAL service.student_hub_project_material(pin.version_id,snapshot.family_id,snapshot.student_person_id) current
      JOIN docs.document_versions v ON v.version_id=current.version_id
      JOIN docs.student_hub_private_objects o ON o.version_id=current.version_id
      WHERE pin.snapshot_id=p_snapshot AND pin.version_id=p_item AND pin.sha256=current.sha256;
      IF NOT FOUND THEN EXIT decision; END IF;
      IF p_recheck THEN
        payload:=jsonb_build_object('sha256',item.sha256);
      ELSE
        SELECT o.sealed INTO object_bytes FROM docs.student_hub_private_objects o WHERE o.version_id=p_item;
        IF object_bytes IS NULL THEN EXIT decision; END IF;
        payload:=jsonb_build_object('sha256',item.sha256,'sizeBytes',item.size_bytes,
          'mimeType',item.mime_type,'keyId',item.key_id,'parserStatus',item.parser_status);
      END IF;
    ELSE
      SELECT r.review_id,r.revision,r.content,a.approved_at INTO review
      FROM service.student_hub_project_reviews r
      JOIN service.student_hub_project_review_approvals a USING(review_id)
      WHERE r.snapshot_id=p_snapshot AND r.review_id=p_item AND r.revision=(
        SELECT max(latest.revision) FROM service.student_hub_project_reviews latest WHERE latest.snapshot_id=p_snapshot
      );
      IF NOT FOUND THEN
        outcome:='NOT_FOUND'; reason:='STUDENT_HUB_PROJECT_APPROVED_VERSION_NOT_FOUND'; EXIT decision;
      END IF;
      digest:=encode(sha256(convert_to(review.content::text,'UTF8')),'hex');
      payload:=jsonb_build_object('contentSha256',digest);
      IF NOT p_recheck THEN
        payload:=payload||jsonb_build_object('id',review.review_id,'snapshotId',p_snapshot,'projectId',p_project,
          'profileRevision',snapshot.profile_revision,'revision',review.revision,
          'approvedAt',review.approved_at,'content',review.content);
      END IF;
    END IF;
    outcome:='ALLOW';
    reason:='STUDENT_HUB_PROJECT_'||p_kind||CASE WHEN p_recheck THEN '_RELEASE_ALLOWED' ELSE '_PREPARE_ALLOWED' END;
  END decision;
  PERFORM audit.record_write_decision('READ','STUDENT_HUB_PROJECT_DELIVERY',coalesce(p_item,p_snapshot),outcome='ALLOW',reason);
  result:=jsonb_build_object('status',outcome,'data',payload);
  RETURN NEXT;
END
$fn$;

REVOKE ALL ON FUNCTION education.student_hub_project_delivery(text,uuid,uuid,uuid,text,boolean,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION education.student_hub_project_delivery(text,uuid,uuid,uuid,text,boolean,uuid)
  TO phoenix_canonical_student_hub;
COMMIT;
