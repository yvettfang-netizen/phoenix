# Workbench permission matrix — candidate

Status: development/synthetic mechanisms; real identity registration and source authorization HOLD. No new business approval is implied.

| Operation | Client | Assigned adviser writer | Assigned manager | Operations SERVICE | Browser |
|---|---|---|---|---|---|
| Opened project projection | Own subject / verified minor guardian only | Project assignment + live family adviser context + subject Consent for Education | Same subject rules; no global bypass | No web session | Fixed authorized DTO only |
| Same-family adult sibling project | DENY | Only own project+Consent | Only own project+Consent | Not client access | Cannot assert family/member/role |
| Subject task/message reads | Own CLIENT rows | Assigned subjects; CLIENT/STAFF | Same; portfolio limited to assignments | No web route | Fixed authorized DTO only |
| Task status advancement | Own CLIENT task only; no cancellation | SPECIALIST/COORDINATOR: own CLIENT task only; no STAFF task changes or cancellation | PROJECT_OWNER/PROJECT_MANAGER: other assignees and STAFF tasks allowed within current project/subject scope; cancellation allowed | No web route | Buttons follow current manage/assignee/audience fields; server rechecks every command |
| Stage / applications / milestones | DENY | Controlled commands | Controlled commands | Future verified event bridge HOLD | Cannot infer status |
| Material upload/read | Education + frozen document authorization | Same document gate | Same document gate | No runtime purge | Private attachment only |
| Material review | DENY | Different submitter; scope/Consent | Same | No web route | Cannot set metadata/storageKey |
| Deliverable acceptance | DENY pending separate client acceptance contract | Must differ from submitter/reviewer | Same independent-actor gate | Existing service APIs unchanged | Controlled command only |
| Pause/resume/terminate/close | DENY | DENY | Prerequisites+reason; append history | No lifecycle shortcut | No state inference |
| Financial read | Contracting party/payer independently authorized | Project staff | Project staff | Source owns references | No edit UI |
| Financial reference ingest | DENY | DENY | DENY | Existing is_operations_service + current family/project + monotone evidence version | No endpoint |
| Health | Only explicit patient-authorizer project metadata | Project assignment + patient authorization | Same; no family admin override | No clinical ingest | Clinical uploads/messages unavailable |
| Historical event update/delete | DENY | DENY | DENY; append approved correction only | DENY | No endpoint |

Application LOGIN is NOINHERIT, member only of new NOLOGIN `phoenix_canonical_service_workbench`; runtime verifies no SUPERUSER/DDL/BYPASSRLS/raw table access. Binder LOGIN is separate and has only ticket issuer access, no application table grants or role membership. Only a binder can issue tickets, and app redeems a one-use≤30s ticket bound to exact principal/current backend. Neither client nor app may SET ROLE binder. Production staff/provider resolution is an injected trust boundary, not a synthetic alias.

The existing OBSERVER assignment is read-only, including operations also available to clients: SQL rejects every observer command, server upload preflight refuses before staging bytes, and the UI hides client-like upload/message controls. A separate synthetic observer principal has the same read Consent as a writer, proving that read authority does not imply a write grant. HK application/stage forms are shown only for the HK_MASTERS Education template; unavailable domain templates are explicitly labelled.

Task status changes also require an ACTIVE, commercially opened, non-clinical project and a valid transition. Write membership alone does not grant management authority. The UI uses the server's current `project.manage`, `viewerPrincipalId`, task assignee and audience to show available actions; hiding a button is not an authorization boundary. The shared 0038 command remains the final authority and records denied attempts without business writes.

New extension tables have7 RLS policies. Runtime role has **no direct SELECT/INSERT/UPDATE/DELETE on them**; functions enforce narrower subject/document audiences. The permanent regression temporarily provisions an independent read-probe LOGIN with narrowly granted SELECT to prove RLS under real separate credentials, then removes those grants and disables that synthetic LOGIN. Tests do not substitute bootstrap SET ROLE for application authorization.

Dedicated backup LOGIN has pg_read_all_data+BYPASSRLS for complete authorized synthetic export, no SUPERUSER/DDL, and a0600 pgpass file. It is a sensitive backup role, **not a normal reader**. It has no web path and is disabled after restore. Restored application/binder/Operations credentials are regenerated. Health role design for future medical content is not supplied by this backup fixture.
