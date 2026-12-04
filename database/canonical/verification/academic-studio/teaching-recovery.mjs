import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAcademyPilotProvider} from '../../forward-candidates/academic-studio/runtime/academy-provider.mjs';
import {createAcademyFamilyLearningProvider} from '../../forward-candidates/academic-studio/runtime/academy-family-learning.mjs';
import {academyRecordId} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';
import {syntheticPng,syntheticWav} from './lesson-media-acceptance.mjs';

const origin='http://127.0.0.1:8200';
const mediaPath=attemptId=>'/attempts/media?'+new URLSearchParams({attemptId});
const reviewPath=reviewId=>'/reviews/summary?'+new URLSearchParams({reviewId});
const guidePath=({classId,enrollmentId})=>'/teacher/lesson-guides?'+new URLSearchParams({classId,enrollmentId});
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

function recoveryCaller({appPool,binderPool,actors,mediaStore,scope,guide}) {
  const sessions=Object.fromEntries(Object.entries(actors).map(([key,actor])=>[key,{
    ...actor,sessionId:academyRecordId(),expiresAt:Date.now()+120_000,
  }]));
  const resolveBoundSession=async identity=>sessions[identity.customerId];
  const provider=createAcademyPilotProvider({origin,appPool,binderPool,mediaStore,
    resolveBoundSession,
    resolveLesson09TeacherGuide:async ({classId,courseVersionId})=>
      classId===scope.classId && courseVersionId===scope.courseVersionId ? guide : undefined});
  async function call(actor,route,status,body) {
    const headers=body ? {origin} : {};
    if (body && !(body instanceof FormData)) headers['content-type']='application/json';
    const request=new Request(origin+'/api/academy'+route,{
      method:body ? 'POST' : 'GET',headers,body:body instanceof FormData ? body : JSON.stringify(body),
    });
    const response=await provider.handle(request,{customerId:actor});
    assert.equal(response.status,status,`${actor} ${route}`);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    return response;
  }
  return {call,resolveBoundSession};
}

function attachmentForm({assignmentId,versionId,requestId,previousAttemptId,mediaType},media) {
  const form=new FormData();
  form.set('assignmentId',assignmentId);
  form.set('versionId',versionId);
  form.set('requestId',requestId);
  form.set('previousAttemptId',previousAttemptId ?? '');
  form.set('response','Synthetic independent response for the recovery rehearsal.');
  form.set('media',new Blob([media],{type:mediaType}),'recovery-fixture');
  return form;
}

export async function populateRecoveryClass({appPool,binderPool,actors,mediaStore,scope,guide,versionId}) {
  const {call}=recoveryCaller({appPool,binderPool,actors,mediaStore,scope,guide});
  const assignment=await (await call('teacher','/assignments/publish',201,{versionId,
    classId:scope.classId,enrollmentId:scope.enrollmentId,requestId:academyRecordId()})).json();
  const attempts=[];
  for (const [media,mediaType] of [[syntheticWav(),'audio/wav'],[syntheticPng,'image/png']]) {
    const request={assignmentId:assignment.assignmentId,versionId,mediaType,requestId:academyRecordId(),
      previousAttemptId:attempts.at(-1)?.attachment.attemptId};
    const {attemptId}=await (await call('otherStudent','/assignments/submit-media',201,attachmentForm(request,media))).json();
    attempts.push({request,attachment:{attemptId,mediaType,bytes:media.length,sha256:sha256(media)}});
  }
  const summary='Synthetic recovery class feedback.';
  const {reviewId}=await (await call('teacher','/attempts/review',201,{attemptId:attempts.at(-1).attachment.attemptId,versionId,
    requestId:academyRecordId(),decision:'CORRECT',summary})).json();
  await call('teacher','/reviews/publish',201,{reviewId,requestId:academyRecordId()});
  return {scope,attempts,reviewId,summary};
}

export async function verifyRecoveredTeachingAccess({appPool,binderPool,actors,mediaStore,guide,expectedGuide,active,revoked}) {
  let readMode;
  const checkedStore={...mediaStore,async get(attemptId,digest) {
    if (readMode==='missing') return null;
    const bytes=await mediaStore.get(attemptId,digest);
    if (readMode==='corrupt' && bytes) bytes[0]^=255;
    return bytes;
  }};
  const {call,resolveBoundSession}=recoveryCaller({appPool,binderPool,actors,mediaStore:checkedStore,scope:active.scope,guide});
  const route=guidePath(active.scope);
  const reopened=await (await call('teacher',route,200)).json();
  assert(sha256(JSON.stringify(reopened.guide))===sha256(JSON.stringify(expectedGuide)),'Restored guide changed');
  for (const actor of ['otherStudent','otherGuardian','otherTeacher']) await call(actor,route,403);

  for (const {request,attachment} of active.attempts) {
    const {attemptId,mediaType,sha256:digest,bytes:length}=attachment;
    let media;
    for (const actor of ['teacher','otherStudent']) {
      const response=await call(actor,mediaPath(attemptId),200);
      media=Buffer.from(await response.arrayBuffer());
      assert.equal(response.headers.get('content-type'),mediaType);
      assert.equal(media.length,length);
      assert.equal(sha256(media),digest);
    }
    for (const actor of ['student','otherGuardian','otherTeacher']) await call(actor,mediaPath(attemptId),403);
    const replay=await (await call('otherStudent','/assignments/submit-media',200,attachmentForm(request,media))).json();
    assert.equal(replay.attemptId,attemptId);
  }
  for (const mode of ['missing','corrupt']) {
    readMode=mode;
    const response=await call('teacher',mediaPath(active.attempts[0].attachment.attemptId),503);
    assert.deepEqual(await response.json(),{error:'ACADEMY_MEDIA_UNAVAILABLE'});
  }
  readMode=undefined;
  const summary=await (await call('otherGuardian',reviewPath(active.reviewId),200)).json();
  assert.equal(summary.summary,active.summary);
  assert(!Object.hasOwn(summary,'media'));

  const familyProvider=createAcademyFamilyLearningProvider({origin,appPool,binderPool,resolveBoundSession,withGuardianOperations:true});
  const family=await familyProvider.resolve({customerId:'otherGuardian'});
  assert(family && await family.assertCurrent());
  const projected=JSON.stringify(await family.readAssignedProgress());
  assert(projected.includes(active.summary));
  for (const {attachment} of active.attempts) assert(!projected.includes(attachment.sha256));
  for (const section of expectedGuide.sections) assert(!projected.includes(JSON.stringify(section.body).slice(1,-1)));
  assert.equal(await familyProvider.resolve({customerId:'guardian'}),null);

  await call('teacher',guidePath(revoked.scope),403);
  await call('teacher',mediaPath(revoked.attemptId),403);
  await call('student',mediaPath(revoked.attemptId),403);
  await call('guardian',reviewPath(revoked.reviewId),403);
}
