import {createHash} from 'node:crypto';
import {academyRecordId} from './academy-scheduling.mjs';
import {ACADEMY_MEDIA_MAX_BYTES,detectAcademyMedia,readAcademyMediaSubmission} from './academy-media-store.mjs';

const formats = new Map([['audio/wav','wav'],['image/png','png'],['image/jpeg','jpg']]);
const uuid = value => typeof value==='string' && /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value);
const validId = (input,key) => Object.keys(input).length===1 && uuid(input[key]);
const digestOf = bytes => createHash('sha256').update(bytes).digest('hex');
const output = (status,body) => ({status,body});
const denied = () => output(403,{error:'ASSIGNMENT_ACCESS_DENIED'});

export async function readAttemptMedia(client,attemptId) {
  return (await client.query('SELECT * FROM academy.read_askwise_attempt_media($1)',[attemptId])).rows[0];
}

async function submitMedia(client,input,channel,isCurrent,store) {
  if (channel!=='STUDENT') return denied();
  const digest = digestOf(input.media);
  await client.query('BEGIN');
  let newAttempt;
  let committing = false;
  async function rollback() {
    const tentative = newAttempt;
    newAttempt = undefined;
    await client.query('ROLLBACK');
    // Replay bytes and writes whose commit acknowledgement was lost may
    // already be referenced. Leave those objects available for recovery.
    if (tentative && !committing) await store.discard(tentative,digest);
  }
  try {
    const {rows:[row]} = await client.query('SELECT * FROM academy.submit_askwise_attempt_media($1,$2,$3,$4,$5,$6,$7,$8,$9)',[
      academyRecordId(),input.assignmentId,input.versionId,input.requestId,input.response,
      digest,input.mediaType,input.media.length,input.previousAttemptId,
    ]);
    if (row?.outcome!=='SUBMITTED' && row?.outcome!=='REPLAY') {
      await client.query('COMMIT');
      if (row?.outcome==='INVALID') return output(400,{error:'INVALID_REQUEST'});
      if (row?.outcome==='VERSION_CONFLICT') return output(409,{error:'ASSIGNMENT_VERSION_CONFLICT'});
      if (row?.outcome==='CONFLICT' && row.reason_code==='ATTEMPT_CHANGED') {
        return output(409,{error:'ASSIGNMENT_ATTEMPT_CHANGED'});
      }
      if (row?.outcome==='CONFLICT') return output(409,{error:'ASSIGNMENT_CHANGE_CONFLICT'});
      return denied();
    }
    if (row.outcome==='SUBMITTED') newAttempt = row.attempt_id;
    await store.put(row.attempt_id,digest,input.media);
    if (!await isCurrent()) {
      await rollback();
      return output(401,{error:'AUTH_REQUIRED'});
    }
    const reference = await readAttemptMedia(client,row.attempt_id);
    if (!reference || reference.sha256!==digest ||
        reference.media_type!==input.mediaType || reference.byte_length!==input.media.length) {
      await rollback();
      return denied();
    }
    committing = true;
    await client.query('COMMIT');
    const replayed = row.outcome==='REPLAY';
    return output(replayed?200:201,{
      attemptId:row.attempt_id,assignmentId:row.assignment_id,versionId:row.exercise_version_id,
      replayed,media:{mediaType:input.mediaType,byteLength:input.media.length},
    });
  } catch (error) {
    await rollback();
    throw error;
  }
}

export function createAcademyMediaOperations(store) {
  let active = 0;
  const acquire = () => {
    if (active>=4) return null;
    active++;
    return () => { active--; };
  };
  return {
    '/api/academy/assignments/submit-media':{
      method:'POST',acquire,
      readInput:readAcademyMediaSubmission,
      validate: p => uuid(p.assignmentId) && uuid(p.versionId) && uuid(p.requestId) &&
        (p.previousAttemptId===null || uuid(p.previousAttemptId)) &&
        Buffer.isBuffer(p.media) && formats.has(p.mediaType),
      execute:(client,p,channel,isCurrent) => submitMedia(client,p,channel,isCurrent,store),
    },
    '/api/academy/assignments/media':{
      method:'GET',
      validate:p => validId(p,'assignmentId'),
      async execute(client,p,channel) {
        if (channel!=='STUDENT') return denied();
        const {rows:[row]} = await client.query('SELECT academy.list_askwise_student_media($1) AS media',[p.assignmentId]);
        return Array.isArray(row?.media) ? output(200,{attachments:row.media}) : denied();
      },
    },
    '/api/academy/attempts/media':{
      method:'GET',acquire,
      validate:p => validId(p,'attemptId'),
      async execute(client,p,channel) {
        if (channel!=='STUDENT' && channel!=='STAFF') return denied();
        const reference = await readAttemptMedia(client,p.attemptId);
        if (!reference) return denied();
        const bytes = await store.get(reference.attempt_id,reference.sha256);
        if (!Buffer.isBuffer(bytes) || bytes.length>ACADEMY_MEDIA_MAX_BYTES ||
            bytes.length!==reference.byte_length || digestOf(bytes)!==reference.sha256 ||
            detectAcademyMedia(bytes)!==reference.media_type) {
          return output(503,{error:'ACADEMY_MEDIA_UNAVAILABLE'});
        }
        if (!await readAttemptMedia(client,p.attemptId)) return denied();
        const disposition = reference.media_type==='audio/wav' ? 'inline' : 'attachment';
        return new Response(bytes,{headers:{
          'Content-Type':reference.media_type,
          'Content-Length':String(bytes.length),
          'Content-Disposition':`${disposition}; filename="homework.${formats.get(reference.media_type)}"`,
          'Content-Security-Policy':"default-src 'none'; sandbox",
        }});
      },
    },
  };
}
