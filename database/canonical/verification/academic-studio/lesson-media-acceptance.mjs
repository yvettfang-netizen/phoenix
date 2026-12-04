import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {academyRecordId} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';
import {detectAcademyMedia} from '../../forward-candidates/academic-studio/runtime/academy-media-store.mjs';

const service = '/api/academy';
const mediaPath = id => '/attempts/media?'+new URLSearchParams({attemptId:id});
export const syntheticPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF9sAAAAASUVORK5CYII=','base64');

export function syntheticWav(samples=800) {
  const bytes = Buffer.alloc(44+samples*2);
  bytes.write('RIFF',0);
  bytes.writeUInt32LE(bytes.length-8,4);
  bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);
  bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(8000,24);
  bytes.writeUInt32LE(16000,28);
  bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);
  bytes.write('data',36);
  bytes.writeUInt32LE(samples*2,40);
  return bytes;
}

export async function verifyLessonMedia({origin,tokens,call,homework,screenshots,failNextMediaPut}) {
  const {assignmentId,versionId,preset} = homework;
  const history = '/assignments/media?'+new URLSearchParams({assignmentId});
  const cookie = actor => 'academy_fixture='+tokens[actor];
  const upload = async (actor,status,input) => {
    const form = new FormData();
    for (const key of ['assignmentId','versionId','requestId','response']) form.set(key,input[key]);
    form.set('previousAttemptId',input.previousAttemptId ?? '');
    form.set('media',new Blob([input.bytes],{type:input.mediaType}),'fixture');
    const result = await fetch(origin+service+'/assignments/submit-media',{
      method:'POST',headers:{origin,cookie:cookie(actor)},body:form,
    });
    assert.equal(result.status,status,actor+' submit media');
    assert.equal(result.headers.get('cache-control'),'private, no-store');
    return result.json();
  };
  const download = async (actor,id,status) => {
    const result = await fetch(origin+service+mediaPath(id),{headers:{cookie:cookie(actor)}});
    assert.equal(result.status,status,actor+' private media');
    assert.equal(result.headers.get('cache-control'),'private, no-store');
    return result;
  };
  const makeEvidence = (attemptId,bytes,mediaType) => ({
    attemptId,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),mediaType,
  });
  const prior = (await call('student','/assignments',200)).assignments.find(item=>item.id===assignmentId);
  assert.equal(prior?.versionId,versionId);
  assert.match(prior.latestAttemptId,/^[0-9a-f-]{36}$/i);
  const original = {assignmentId,versionId,requestId:academyRecordId(),previousAttemptId:prior.latestAttemptId,
    response:'Synthetic speaking notes for Lesson 09.',bytes:syntheticWav(),mediaType:'audio/wav'};
  assert.deepEqual(await call('student',history,200),{attachments:[]});
  await call('otherStudent',history,403);
  await call('guardian',history,403);
  await upload('otherStudent',403,original);
  await upload('guardian',403,original);
  await upload('student',409,{...original,versionId:academyRecordId()});
  await upload('student',400,{...original,previousAttemptId:'invalid'});
  const staleInitial=await upload('student',409,{...original,previousAttemptId:null});
  assert.equal(staleInitial.error,'ASSIGNMENT_ATTEMPT_CHANGED');
  await upload('student',415,{...original,mediaType:'image/png'});
  await upload('student',415,{...original,bytes:syntheticWav(480001)});
  failNextMediaPut();
  await upload('student',503,original);
  assert.deepEqual(await call('student',history,200),{attachments:[]});
  const audio = await upload('student',201,original);
  assert.deepEqual(audio.media,{mediaType:'audio/wav',byteLength:original.bytes.length});
  assert.equal((await upload('student',200,original)).attemptId,audio.attemptId);
  await upload('student',409,{...original,bytes:syntheticWav(801)});
  const photoInput={...original,response:'',requestId:academyRecordId(),bytes:syntheticPng,mediaType:'image/png'};
  const stalePhoto=await upload('student',409,photoInput);
  assert.equal(stalePhoto.error,'ASSIGNMENT_ATTEMPT_CHANGED');
  const photo = await upload('student',201,{...photoInput,previousAttemptId:audio.attemptId});
  assert.equal((await upload('student',200,original)).attemptId,audio.attemptId);
  const staleReplay=await upload('student',409,{...original,previousAttemptId:photo.attemptId});
  assert.equal(staleReplay.error,'ASSIGNMENT_ATTEMPT_CHANGED');

  const evidence = [];
  for (const [item,bytes,type] of [[audio,original.bytes,'audio/wav'],[photo,syntheticPng,'image/png']]) {
    for (const actor of ['student','teacher']) {
      const result = await download(actor,item.attemptId,200);
      assert.equal(result.headers.get('content-type'),type);
      assert.equal(result.headers.get('x-content-type-options'),'nosniff');
      assert.deepEqual(Buffer.from(await result.arrayBuffer()),bytes);
    }
    for (const actor of ['otherStudent','guardian','otherTeacher']) await download(actor,item.attemptId,403);
    const detail = await call('teacher','/attempts/detail?attemptId='+item.attemptId,200);
    assert.deepEqual(detail.media,{mediaType:type,byteLength:bytes.length});
    assert.deepEqual(Object.keys(detail.answer),['response']);
    await call('teacher','/attempts/suggest',409,{attemptId:item.attemptId,requestId:academyRecordId()});
    evidence.push(makeEvidence(item.attemptId,bytes,type));
  }
  if (screenshots) {
    const recorded = await screenshots.recordLesson09Audio({origin,tokens,preset,assignmentId,versionId,
      previousAttemptId:photo.attemptId});
    const response = await download('teacher',recorded.attemptId,200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(detectAcademyMedia(bytes),'audio/wav');
    evidence.push(makeEvidence(recorded.attemptId,bytes,'audio/wav'));
  }
  const saved = (await call('student',history,200)).attachments;
  assert.deepEqual(saved.map(({attemptId})=>attemptId).sort(),evidence.map(row=>row.attemptId).sort());
  assert(saved.every(row => Object.keys(row).sort().join(',')==='attemptId,byteLength,mediaType,submittedAt'));

  const summary = 'Synthetic speaking feedback: give one example and add a follow-up.';
  const review = await call('teacher','/attempts/review',201,{attemptId:audio.attemptId,versionId,
    requestId:academyRecordId(),decision:'NEEDS_REVISION',summary});
  await call('guardian','/reviews/summary?reviewId='+review.reviewId,403);
  await call('teacher','/reviews/publish',201,{reviewId:review.reviewId,requestId:academyRecordId()});
  const published = await call('guardian','/reviews/summary?reviewId='+review.reviewId,200);
  assert.equal(published.summary,summary);
  assert(!('media' in published));
  await download('guardian',audio.attemptId,403);
  console.log('PASS Lesson 09 bounded private WAV and image submission, predecessor conflicts, replay, manual review, and scoped downloads');
  return {evidence,checkRevokedTeacher:()=>download('teacher',audio.attemptId,403),
    checkDroppedStudent:async()=>{await call('student',history,403);await download('student',audio.attemptId,403);}};
}
