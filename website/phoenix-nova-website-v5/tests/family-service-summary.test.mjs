import test from 'node:test';import assert from 'node:assert/strict';
import {validFamilyServiceSummary,summarySearch} from '../lib/family-service-summary.ts';
const id='01920000-0000-7000-8000-000000000136';
function payload(){return {schemaVersion:'service-project-summary.v2',projects:[{service_project_id:id,name:'Synthetic project',compass:'EDUCATION',status:'ACTIVE',current_stage:'MATERIALS',adviser:null,next_milestone:null,customer_todo_count:2,self_todo_count:1,authorized_child_todo_count:1,overdue_count:1,latest_progress:null,detail_href:'/en/my-services/'+id}],as_of:new Date().toISOString(),expires_at:new Date(Date.now()+1500).toISOString(),next_cursor:null};}
test('v2 explicitly refuses v1 producers and incomplete upgraded DTOs without inventing child counts',()=>{
 const old=payload();old.schemaVersion='service-project-summary.v1';
 delete old.projects[0].self_todo_count;delete old.projects[0].authorized_child_todo_count;
 assert.equal(validFamilyServiceSummary(old),false);
 const mislabeled=payload();mislabeled.schemaVersion='service-project-summary.v1';
 assert.equal(validFamilyServiceSummary(mislabeled),false);
 const missing=payload();delete missing.projects[0].authorized_child_todo_count;
 assert.equal(validFamilyServiceSummary(missing),false);
 assert.equal(validFamilyServiceSummary(payload()),true);
});
test('summary refuses stale, duplicate, clinical, nested and unbounded DTOs',()=>{
 assert(validFamilyServiceSummary(payload()));
 for(const mutate of [p=>p.secret='private',p=>p.projects[0].name={clinical:'private'},p=>p.projects[0].patient='private',p=>p.projects.push({...p.projects[0]}),p=>p.expires_at=new Date(Date.now()-1000).toISOString(),p=>p.expires_at=new Date(Date.now()+60000).toISOString(),p=>p.projects[0].detail_href='https://evil.test',p=>p.projects[0].compass='HEALTH',p=>p.projects[0].overdue_count=3]){
  const p=payload();mutate(p);assert.equal(validFamilyServiceSummary(p),false);
 }
 const p=payload();Object.assign(p.projects[0],{name:'HEALTH_SERVICE',compass:'HEALTH',current_stage:null,adviser:null,next_milestone:null,customer_todo_count:0,self_todo_count:0,authorized_child_todo_count:0,overdue_count:0,latest_progress:null});assert(validFamilyServiceSummary(p));
 for(const mutate of [q=>q.projects[0].name='patient diagnosis',q=>q.projects[0].adviser='Private adviser']){const q=payload();Object.assign(q.projects[0],{name:'HEALTH_SERVICE',compass:'HEALTH',current_stage:null,adviser:null,next_milestone:null,customer_todo_count:0,self_todo_count:0,authorized_child_todo_count:0,overdue_count:0,latest_progress:null});mutate(q);assert.equal(validFamilyServiceSummary(q),false);}
});
test('pagination accepts only bounded selectors, never authority parameters',()=>{
 for(const query of ['limit=51','limit=0','limit=20&limit=1','family_id=x','cursor=x'])assert.equal(summarySearch(new URL('http://localhost/?'+query)),null);
 const u=new URL('http://localhost/?limit=20');u.searchParams.set('cursor',JSON.stringify({at:new Date().toISOString(),project:id}));assert(summarySearch(u));
});
