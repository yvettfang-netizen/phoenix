const projectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const denied = () => ({ status: 403, data: { error: 'PROJECT_SCOPE_REQUIRED' } });
const unavailable = () => ({ status: 503, data: { error: 'WORKBENCH_UNAVAILABLE' } });

export function nativeWorkbenchGrant(actor, caseKey, projectId, resource, requestId) {
  if (!actor) return { status: 401, data: { error: 'SESSION_REQUIRED' } };
  if (actor.caseKey !== caseKey || actor.org !== 'phoenix-private-staging' || actor.role !== 'adviser' ||
      actor.id !== `${caseKey}-adviser`) return denied();
  if (!requestIdPattern.test(requestId) || !projectIdPattern.test(projectId)) return unavailable();
  if (resource === 'projects' || resource === 'catalogue' || resource === `projects/${projectId}`) return null;
  if (resource.startsWith('projects/') && projectIdPattern.test(resource.slice('projects/'.length))) return denied();
  return { status: 404, data: { error: 'NOT_FOUND' } };
}

export async function readNativeWorkbenchProjection(client, resource, projectId, domain) {
  const query = resource === 'catalogue' ? 'SELECT service.workbench_catalogue() AS value' :
    resource === 'projects' ? 'SELECT service.workbench_list() AS value' :
    'SELECT service.workbench_snapshot($1) AS value';
  const { rows } = await client.query(query, resource.startsWith('projects/') ? [projectId] : []);
  const model = rows[0]?.value;
  if (model?.status === 'DENY') return denied();
  if (model?.status !== 'ALLOW' || !model.data) return unavailable();
  if (resource === 'catalogue') return { status: 200, data: model.data };
  if (resource === 'projects') {
    const items = model.data.items?.filter(item => item.id === projectId && item.domain === domain);
    return items?.length === 1 ? { status: 200, data: { ...model.data, items } } : denied();
  }
  const snapshot = model.data;
  if (snapshot.project?.id !== projectId || snapshot.project.domain !== domain || snapshot.project.staff !== true) return denied();
  return { status: 200, data: {
    ...snapshot,
    project: { ...snapshot.project, write: false, manage: false },
    // This connection enables native case review only. File objects are outside its authorization.
    subjects: snapshot.subjects.map(subject => ({ ...subject, documentsAllowed: false })),
    materials: [],
    deliverables: [],
  } };
}
