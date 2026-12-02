import {createHash} from 'node:crypto';
import {academyRecordId} from './academy-scheduling.mjs';

const id = value => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[0-9a-f]{12}$/i.test(value);
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const has = (value, keys) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const ids = (value, keys) => keys.every(key => id(value[key]));
const output = (status, body) => ({status, body});
const deny = () => output(403, {error: 'ASSIGNMENT_ACCESS_DENIED'});
const conflict = code => output(409, {error: code});
const mutate = (channel, keys, validate, execute) => ({
  method: 'POST',
  validate: input => has(input, keys) && validate(input),
  execute: (client, input, currentChannel) => channel === currentChannel ? execute(client, input) : deny(),
});

async function write(client, query, args, success, project) {
  const result = (await client.query(query, args)).rows[0];
  if (result?.outcome === 'VERSION_CONFLICT') return conflict('ASSIGNMENT_VERSION_CONFLICT');
  if (result?.outcome === 'CONFLICT' && result.reason_code === 'ATTEMPT_CHANGED') {
    return conflict('ASSIGNMENT_ATTEMPT_CHANGED');
  }
  if (result?.outcome === 'CONFLICT') return conflict('ASSIGNMENT_CHANGE_CONFLICT');
  if (result?.outcome === 'REPLAY' || success.includes(result?.outcome)) {
    return output(result.outcome === 'REPLAY' ? 200 : 201, {...project(result), replayed: result.outcome === 'REPLAY'});
  }
  return deny();
}

function validRubric(value) {
  if (!record(value)) return false;
  if (value.kind === 'teacher-review') return has(value, ['kind']);
  if (value.kind === 'historical-topic') return has(value, ['kind','exercise']) &&
    ['ELLIPSE_VIETA','POLITICS_CONCEPT_COMPARISON'].includes(value.exercise);
  return value.kind === 'reviewed-number' && has(value, ['kind','expectedValue','expectedUnit','retryPrompt']) &&
    Number.isFinite(value.expectedValue) && text(value.expectedUnit, 50) && text(value.retryPrompt, 400);
}

const assignment = row => ({
  id: row.assignment_id, versionId: row.exercise_version_id, version: row.version_no, title: row.title,
  question: row.student_prompt_payload?.question, publishedAt: row.published_at, latestAttemptId: row.latest_attempt_id,
});

export function createAcademyAssignmentOperations(suggestFeedback) { return {
  '/api/academy/teacher/workspace': {
    method: 'GET',
    validate: p => has(p, []),
    async execute(client, _input, channel) {
      if (channel !== 'STAFF') return deny();
      const roster = await client.query('SELECT * FROM academy.list_askwise_teacher_roster()');
      const work = await client.query('SELECT * FROM academy.list_askwise_teacher_work()');
      return output(200, {
        roster: roster.rows.map(row => ({
          classId: row.class_id, classLabel: row.class_label, courseVersionId: row.course_version_id,
          enrollmentId: row.enrollment_id, studentName: row.student_name,
          schedulingCandidate: row.scheduling_candidate,
        })),
        work: work.rows.map(row => ({
          attemptId: row.attempt_id, courseTitle: row.course_title, exerciseTitle: row.exercise_title,
          studentName: row.student_name, submittedAt: row.submitted_at,
        })),
      });
    },
  },
  '/api/academy/assignments': {
    method: 'GET',
    validate: p => has(p, []),
    async execute(client, _input, channel) {
      if (channel !== 'STUDENT') return deny();
      const read = await client.query('SELECT * FROM academy.list_askwise_student_assignments()');
      return output(200, {assignments: read.rows.map(assignment)});
    },
  },
  '/api/academy/exercises/create': mutate('STAFF',
    ['exerciseId','versionId','courseVersionId','key','version','title','prompt','rubric'],
    p => ids(p, ['exerciseId','versionId','courseVersionId']) && text(p.key, 200) &&
      Number.isInteger(p.version) && p.version >= 1 && p.version <= 2147483647 &&
      text(p.title, 300) && text(p.prompt, 5000) && validRubric(p.rubric),
    (client, p) => {
      const payload = JSON.stringify({question: p.prompt, rubric: p.rubric});
      return write(client, 'SELECT * FROM academy.create_askwise_exercise_version($1,$2,$3,$4,$5,$6,$7,$8)',
        [p.exerciseId, p.versionId, p.courseVersionId, p.key, p.version, p.title, payload,
          createHash('sha256').update(payload).digest('hex')], ['CREATED'],
        row => ({exerciseId: row.exercise_id, versionId: row.exercise_version_id, version: row.version_no}));
    }),
  '/api/academy/exercises/review': mutate('STAFF',
    ['versionId','requestId','note'], p => ids(p, ['versionId','requestId']) && text(p.note, 2000),
    (client, p) => write(client, 'SELECT * FROM academy.review_askwise_exercise_version($1,$2,$3,$4)',
      [academyRecordId(), p.versionId, p.requestId, p.note], ['REVIEWED'],
      row => ({reviewId: row.review_event_id, versionId: row.exercise_version_id}))),
  '/api/academy/assignments/publish': mutate('STAFF',
    ['versionId','classId','enrollmentId','requestId'],
    p => ids(p, ['versionId','classId','enrollmentId','requestId']),
    (client, p) => write(client, 'SELECT * FROM academy.publish_askwise_exercise($1,$2,$3,$4,$5)',
      [academyRecordId(), p.versionId, p.classId, p.enrollmentId, p.requestId], ['PUBLISHED'],
      row => ({assignmentId: row.assignment_id, versionId: row.exercise_version_id}))),
  '/api/academy/assignments/submit': mutate('STUDENT',
    ['assignmentId','versionId','requestId','previousAttemptId','answer'],
    p => ids(p, ['assignmentId','versionId','requestId']) && record(p.answer) &&
      (p.previousAttemptId === null || id(p.previousAttemptId)) &&
      (has(p.answer, ['response']) || (has(p.answer, ['response','finalValue','finalUnit']) &&
        Number.isFinite(p.answer.finalValue) && text(p.answer.finalUnit, 50))) && text(p.answer.response, 5000),
    (client, p) => write(client, 'SELECT * FROM academy.submit_askwise_attempt($1,$2,$3,$4,$5,$6)',
      [academyRecordId(), p.assignmentId, p.versionId, p.requestId, JSON.stringify(p.answer), p.previousAttemptId], ['SUBMITTED'],
      row => ({attemptId: row.attempt_id, assignmentId: row.assignment_id, versionId: row.exercise_version_id}))),
  '/api/academy/attempts/hint': mutate('STUDENT', ['attemptId'], p => id(p.attemptId),
    async (client, p) => {
      if (typeof suggestFeedback !== 'function') return output(503, {error:'ASKWISE_FEEDBACK_UNAVAILABLE'});
      const basis = (await client.query('SELECT * FROM academy.read_askwise_hint_basis($1)',[p.attemptId])).rows[0];
      if (!basis) return deny();
      if (basis.existing_level !== null) {
        return output(200,{level:basis.existing_level,hint:basis.existing_hint,replayed:true});
      }
      const rubric = {kind:'historical-topic',exercise:basis.exercise};
      if (!validRubric(rubric)) return conflict('ASSIGNMENT_HINT_UNAVAILABLE');
      const suggestion = suggestFeedback(rubric,{response:basis.response},[],basis.previous_level);
      if (suggestion.hintLevel === 0) return output(200,{level:0,hint:null,replayed:false});
      const saved = (await client.query('SELECT * FROM academy.record_askwise_hint($1,$2,$3,$4,$5)',[
        p.attemptId,p.attemptId,basis.previous_level,suggestion.hintLevel,suggestion.nextPractice,
      ])).rows[0];
      if (saved?.outcome === 'CONFLICT') return conflict('ASSIGNMENT_CHANGE_CONFLICT');
      if (saved?.outcome === 'REPLAY' || saved?.outcome === 'RECORDED') {
        return output(200,{level:saved.hint_level,hint:saved.hint_text,replayed:saved.outcome==='REPLAY'});
      }
      return deny();
    }),
  '/api/academy/attempts/detail': {
    method: 'GET',
    validate: p => has(p, ['attemptId']) && id(p.attemptId),
    async execute(client, input, channel) {
      if (channel !== 'STAFF') return deny();
      const attempt = (await client.query('SELECT * FROM academy.read_askwise_attempt_for_teacher($1)',
        [input.attemptId])).rows[0];
      if (!attempt) return deny();
      return output(200, {attemptId: attempt.attempt_id, versionId: attempt.exercise_version_id,
        answer: attempt.raw_answer, submittedAt: attempt.submitted_at});
    },
  },
  '/api/academy/attempts/suggest': mutate('STAFF', ['attemptId','requestId'], p => ids(p, ['attemptId','requestId']),
    async (client, p) => {
      if (typeof suggestFeedback !== 'function') return output(503, {error: 'ASKWISE_FEEDBACK_UNAVAILABLE'});
      const attempt = (await client.query('SELECT * FROM academy.read_askwise_attempt_for_teacher($1)',
        [p.attemptId])).rows[0];
      if (!attempt) return deny();
      const rubric = validRubric(attempt.reviewed_rubric) ? attempt.reviewed_rubric : {kind:'teacher-review'};
      const suggestion = suggestFeedback(rubric, attempt.raw_answer);
      return write(client, 'SELECT * FROM academy.append_askwise_teacher_suggestion($1,$2,$3,$4,$5,$6)',
        [academyRecordId(), p.attemptId, p.requestId, 'TEACHER_REVIEW_PROPOSAL', JSON.stringify(suggestion),
          'askwise-teacher-feedback.v1'], ['APPENDED'],
        row => ({suggestionId: row.suggestion_id, suggestion}));
    }),
  '/api/academy/attempts/review': mutate('STAFF',
    ['attemptId','versionId','requestId','decision','summary'],
    p => ids(p, ['attemptId','versionId','requestId']) && ['CORRECT','NEEDS_REVISION','INCORRECT'].includes(p.decision) &&
      text(p.summary, 1200),
    (client, p) => write(client, 'SELECT * FROM academy.review_askwise_attempt($1,$2,$3,$4,$5,$6)',
      [academyRecordId(), p.attemptId, p.requestId, p.versionId, p.decision, p.summary], ['REVIEWED'],
      row => ({reviewId: row.review_id, attemptId: row.attempt_id}))),
  '/api/academy/reviews/publish': mutate('STAFF',
    ['reviewId','requestId'], p => ids(p, ['reviewId','requestId']),
    (client, p) => write(client, 'SELECT * FROM academy.publish_askwise_review($1,$2,$3)',
      [academyRecordId(), p.reviewId, p.requestId], ['PUBLISHED'],
      row => ({reviewId: row.review_id, publicationId: row.publication_id}))),
  '/api/academy/reviews/summary': {
    method: 'GET',
    validate: p => has(p, ['reviewId']) && id(p.reviewId),
    async execute(client, p) {
      const row = (await client.query('SELECT * FROM academy.read_askwise_published_review($1)',
        [p.reviewId])).rows[0];
      return row ? output(200, {reviewId: row.review_id, decision: row.decision,
        summary: row.official_summary, publishedAt: row.published_at}) : deny();
    },
  },
}; }
