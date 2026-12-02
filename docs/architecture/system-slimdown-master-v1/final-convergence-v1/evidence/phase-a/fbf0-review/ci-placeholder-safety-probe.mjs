import assert from 'node:assert/strict';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = resolve(process.argv[2] ?? '.');
const { routeChanges, planDigest } = await import(pathToFileURL(join(root, '.github/scripts/ci-v2-router.mjs')));
const { collectEvidence } = await import(pathToFileURL(join(root, '.github/scripts/ci-v2-aggregate-gate.mjs')));
const { applicableChecks, evaluateGate } = await import(pathToFileURL(join(root, '.github/scripts/ci-v2-gate.mjs')));
const head = 'a'.repeat(40), base = 'b'.repeat(40), merge = 'c'.repeat(40);
const planContext = {source_head_sha: head, base_sha: base, expected_sha: merge, tested_sha: merge, source_mode: 'merge', run_id: '700', run_attempt: '1'};
const canonical = {id:700, run_attempt:1, head_sha:head}, website={id:701,run_attempt:1,head_sha:head};
const results = [];
async function probe(name, change = () => {}, expected = 'CI_BLOCKED') {
 const state = {
  plan: routeChanges([{status:'M',paths:['docs/handoff/probe.md']}], planContext),
  websiteJobs: [
   {id:1,name:'Route Website checks',run_id:701,run_attempt:1,status:'completed',conclusion:'success'},
   {id:2,name:'matrix.site',run_id:701,run_attempt:1,status:'completed',conclusion:'skipped'},
   {id:3,name:'Website routed checks',run_id:701,run_attempt:1,status:'completed',conclusion:'success'}
  ],
  routeAnnotation: merge,
  checkOverride: () => ({}),
  canonicalFilter: () => true
 };
 change(state);
 const canonicalJobs = applicableChecks(state.plan).filter(q => q.id.startsWith('canonical-0035-premerge.yml::')).map((q,i) => ({
  id:100+i, name:q.id.split('::')[1],run_id:700,run_attempt:1,status:'completed',conclusion:'success'
 })).filter(state.canonicalFilter);
 const readers = {
  listJobs: async ({run}) => run.id===700 ? canonicalJobs : state.websiteJobs,
  listAnnotations: async ({job}) => job.run_id===700 ? [{title:'CI V2 tested source',message:merge}]
    : job.name==='Route Website checks' && state.routeAnnotation ? [{title:'CI V2 tested source',message:state.routeAnnotation}] : [],
  getCheckRun: async ({job}) => ({id:job.id,name:job.name,app:{id:15368},head_sha:head,status:job.status,conclusion:job.conclusion,...state.checkOverride(job)})
 };
 const collected=await collectEvidence({owner:'synthetic',repo:'phoenix',token:'test-only',runsByWorkflow:new Map([['canonical-0035-premerge.yml',canonical],['website-pr-checks.yml',website]]),plan:state.plan,sharedBackendEnabled:true,currentRunId:700,readers});
 const evaluated=evaluateGate(state.plan,collected.evidence,{tested_sha:merge,run_id:'700',run_attempt:'1',workflow_expectations:collected.workflowExpectations,collector_problems:collected.integrityProblems});
 assert.equal(evaluated.status,expected,name+' '+JSON.stringify({problems:evaluated.problems,checks:evaluated.checks.filter(x=>!['PASSED','NOT_APPLICABLE'].includes(x.status))}));
 results.push({scenario:name,result:evaluated.status,counts:evaluated.counts,problems:evaluated.problems,collector_problems:collected.integrityProblems});
}
await probe('authentic docs-only skipped placeholder with independent source annotations',()=>{},'CI_PASS');
await probe('failed placeholder cannot be ignored',s=>{s.websiteJobs[1].conclusion='failure';});
await probe('cancelled placeholder cannot be ignored',s=>{s.websiteJobs[1].conclusion='cancelled';});
await probe('successful placeholder cannot pretend to be skipped',s=>{s.websiteJobs[1].conclusion='success';});
await probe('queued placeholder cannot be ignored',s=>{s.websiteJobs[1].status='queued';s.websiteJobs[1].conclusion=null;});
await probe('unknown skipped job name remains unmapped',s=>{s.websiteJobs[1].name='unexpected-matrix';});
await probe('nonempty direct Website route cannot ignore skipped placeholder',s=>{s.plan=routeChanges([{status:'M',paths:['website/phoenix-east/index.html']}],planContext);assert.ok(s.plan.website_matrix.site.length>0);assert.equal(s.plan.requires_workflow_fallback,false);});
await probe('wrong GitHub Actions app blocked',s=>{s.checkOverride=j=>j.id===2?{app:{id:1}}:{};});
await probe('wrong placeholder source Head blocked',s=>{s.checkOverride=j=>j.id===2?{head_sha:base}:{};});
await probe('wrong placeholder job identity blocked',s=>{s.checkOverride=j=>j.id===2?{id:999}:{};});
await probe('wrong placeholder run identity blocked',s=>{s.websiteJobs[1].run_id=999;});
await probe('mismatched placeholder check conclusion blocked',s=>{s.checkOverride=j=>j.id===2?{conclusion:'failure'}:{};});
await probe('missing Website route source annotation blocked',s=>{s.routeAnnotation=null;});
await probe('wrong Website route checkout source blocked',s=>{s.routeAnnotation=base;});
await probe('failed Website route cannot be laundered as N/A',s=>{s.websiteJobs[0].conclusion='failure';});
await probe('missing required Canonical route control blocked',s=>{s.canonicalFilter=j=>j.name!=='CI V2 routing and artifact contracts';});
await probe('tampered empty route cannot authorize N/A',s=>{s.plan=routeChanges([{status:'M',paths:['website/phoenix-east/index.html']}],planContext);s.plan.website_matrix={site:[]};s.plan.routing_digest=planDigest(s.plan);});
process.stdout.write(JSON.stringify({source_head:'fbf0a643dda56b33d94d643d619cd02336db8f7b',type:'local_negative_scenario_probe',passed:results.length,failed:0,results},null,2)+'\n');

