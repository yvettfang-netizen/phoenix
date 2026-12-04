const uuid = value => typeof value==='string' && /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value);
const text = (value,max) => typeof value==='string' && value.trim().length>0 && value.length<=max;
const exact = (input,keys) => Object.keys(input).length===keys.length && keys.every(key=>Object.hasOwn(input,key));
const kind = value => value==='AFTER_CLASS' || value==='STAGE';
const denied = () => ({status:403,body:{error:'ACADEMY_REPORT_ACCESS_DENIED'}});

async function change(client,channel,params) {
  if (channel!=='STAFF') return denied();
  const {rows:[row]} = await client.query('SELECT academy.change_learning_report($1,$2,$3,$4,$5,$6,$7,$8) AS report',params);
  if (!row?.report) return denied();
  if (row.report.conflict) return {status:409,body:{error:'ACADEMY_REPORT_CONFLICT'}};
  return {status:row.report.replayed||params[1]!=='SAVE' ? 200 : 201,body:row.report};
}

export const academyLearningReportOperations = {
  '/api/academy/reports/workspace':{
    method:'GET',
    validate:input=>exact(input,[]),
    async execute(client,_input,channel) {
      if (channel!=='STAFF') return denied();
      const {rows:[row]} = await client.query('SELECT academy.read_learning_report_workspace() AS workspace');
      return row?.workspace ? {status:200,body:row.workspace} : denied();
    },
  },
  '/api/academy/reports/save':{
    method:'POST',
    validate:p=>kind(p.kind) && uuid(p.id) && uuid(p.enrollmentId) &&
      (p.kind==='STAGE'
        ? exact(p,['kind','id','enrollmentId','summary','period']) && text(p.period,60) && text(p.summary,4000)
        : exact(p,['kind','id','enrollmentId','summary','slotId']) && uuid(p.slotId) && text(p.summary,2000)),
    execute:(client,p,channel)=>change(client,channel,
      [p.kind,'SAVE',p.id,p.enrollmentId,p.slotId??null,p.period?.trim()??null,p.summary.trim(),null]),
  },
  '/api/academy/reports/transition':{
    method:'POST',
    validate:p=>exact(p,['id','kind','action','requestId']) && kind(p.kind) && uuid(p.id) && uuid(p.requestId) &&
      ['SUBMIT','PUBLISH','RETRACT'].includes(p.action),
    execute:(client,p,channel)=>change(client,channel,[p.kind,p.action,p.id,null,null,null,null,p.requestId]),
  },
};
