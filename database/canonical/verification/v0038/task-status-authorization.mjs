import assert from 'node:assert/strict';
import {id} from './cluster.mjs';

// All mutations below use the real HTTP adapter and database command. Bootstrap
// reads observe side effects; they never substitute a privileged write for a denial.
export async function verifyTaskStatusAuthorization({db,rt,project,offset=0,check}){
 const projectId=id(project),resource='projects/'+projectId;
 const expect=(response,status=200)=>{assert.equal(response.status,status,JSON.stringify(response.body));return response.body;};
 const revision=()=>Number(db.sql("SELECT revision FROM service.workbench_settings WHERE service_project_id='"+projectId+"'"));
 const command=(alias,kind,payload)=>rt.call(alias,resource+'/commands',{kind,payload:{revision:revision(),...payload}});
 const taskState=task=>JSON.parse(db.sql("SELECT jsonb_build_object('status',t.task_status,'updatedAt',t.updated_at,'updatedBy',t.updated_by_principal_id,'completedAt',t.completed_at,'revision',w.revision,'taskEvents',(SELECT count(*) FROM service.task_events e WHERE e.task_id=t.task_id),'workbenchEvents',(SELECT count(*) FROM service.workbench_events e WHERE e.service_project_id=t.service_project_id)) FROM service.tasks t JOIN service.workbench_settings w USING(service_project_id) WHERE t.task_id='"+task+"'"));
 const auditCount=(principal,decision)=>Number(db.sql("SELECT count(*) FROM audit.access_events WHERE action='TASK_STATUS' AND resource_kind='SERVICE_WORKBENCH' AND resource_id='"+projectId+"' AND principal_id='"+id(principal)+"' AND decision='"+decision+"' AND reason_code='"+(decision==='DENY'?'WORKBENCH_SCOPE_DENIED':'WORKBENCH_COMMAND_COMMITTED')+"'"));
 const transition=async(alias,principal,task,status,allowed)=>{
  const before=taskState(task),denials=auditCount(principal,'DENY'),commits=auditCount(principal,'ALLOW');
  expect(await command(alias,'TASK_STATUS',{id:task,status,reason:'SYNTHETIC_TASK_SCOPE_CHECK'}),allowed?200:403);
  const after=taskState(task);
  if(!allowed){
   assert.deepEqual(after,before,'denied task command must not change task, revision, or business history');
   assert.equal(auditCount(principal,'DENY'),denials+1,'scope denial must be recorded for the actual actor');
   assert.equal(auditCount(principal,'ALLOW'),commits,'scope denial must not record a successful write');
  }else{
   assert.equal(after.status,status);
   assert.equal(after.updatedBy,id(principal));
   assert.equal(after.revision,before.revision+1);
   assert.equal(after.taskEvents,before.taskEvents+1);
   assert.equal(after.workbenchEvents,before.workbenchEvents+1);
   assert.equal(auditCount(principal,'ALLOW'),commits+1,'allowed task mutation must retain its audit');
   assert.equal(auditCount(principal,'DENY'),denials);
  }
 };
 const createTask=async(task,assignee,audience)=>{
  expect(await command('manager','TASK_CREATE',{id:task,subjectId:id(1),title:'Synthetic task-status authorization '+audience,priority:'MEDIUM',assignee:id(assignee),dueAt:null,audience}));
 };
 const manager=expect(await rt.call('manager',resource));
 assert.equal(manager.project.manage,true);
 const managerRole=manager.team.find(member=>member.principalId===id(212))?.role;
 assert.equal(managerRole,project===310?'PROJECT_MANAGER':'PROJECT_OWNER');
 for(const [index,alias,principal,role]of [[0,'advisor-a',210,'SPECIALIST'],[1,'advisor-b',211,'COORDINATOR']]){
  const view=expect(await rt.call(alias,resource));
  assert.equal(view.project.staff,true);assert.equal(view.project.write,true);assert.equal(view.project.manage,false);
  assert.equal(view.team.find(member=>member.principalId===id(principal))?.role,role);
  const ownClient=id(70000+offset+index*10),otherClient=id(70001+offset+index*10),ownStaff=id(70002+offset+index*10);
  await createTask(ownClient,principal,'CLIENT');
  await createTask(otherClient,principal===210?211:210,'CLIENT');
  await createTask(ownStaff,principal,'STAFF');
  await transition(alias,principal,otherClient,'IN_PROGRESS',false);
  await transition(alias,principal,ownStaff,'IN_PROGRESS',false);
  await transition(alias,principal,ownClient,'CANCELLED',false);
  await transition(alias,principal,ownClient,'IN_PROGRESS',true);
  await transition(alias,principal,ownClient,'COMPLETED',true);
  check(role+' task status: only own CLIENT advancement; other assignee, STAFF, and cancellation denied without business writes and with denial audit');
  await transition('manager',212,otherClient,'IN_PROGRESS',true);
  await transition('manager',212,otherClient,'COMPLETED',true);
  await transition('manager',212,ownStaff,'CANCELLED',true);
 }
 const clientTask=id(70030+offset);
 await createTask(clientTask,201,'CLIENT');
 await transition('client-a',201,clientTask,'CANCELLED',false);
 await transition('client-a',201,clientTask,'IN_PROGRESS',true);
 await transition('client-a',201,clientTask,'COMPLETED',true);
 check(managerRole+' may advance others and cancel STAFF tasks within current project/subject scope; client own-task advancement remains audited');
}
