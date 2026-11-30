CREATE OR REPLACE FUNCTION audit.record_access_event(
  p_action text, p_resource_kind text, p_resource_id uuid, p_decision text, p_reason_code text
) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, audit
AS $fn$
  INSERT INTO audit.access_events(
    backend_pid, principal_id, actor_person_id, family_id, action,
    resource_kind, resource_id, decision, reason_code, request_nonce
  )
  VALUES (
    pg_backend_pid(), auth.current_principal_id(), auth.current_actor_person_id(),
    auth.current_family_id(), p_action, p_resource_kind, p_resource_id, p_decision, p_reason_code,
    CASE WHEN p_action = 'READ'
           AND p_resource_kind IN ('SERVICE_WORKBENCH_LIST', 'SERVICE_WORKBENCH')
           AND auth.current_channel() = 'ADVISOR'
         THEN auth.current_request_nonce() END
  )
$fn$;
