import assert from 'node:assert/strict';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function verifyBusinessBrowserAudit({teaching, actors, query}) {
  const {lesson, assignment, attempt, review} = teaching;
  const rows = [
    ['askwise_assignment', 'assignment_id', assignment.assignmentId, 'publish_request_id', assignment.publishRequestId],
    ['askwise_attempt', 'attempt_id', attempt.attemptId, 'request_id', attempt.submitRequestId],
    ['askwise_suggestion', 'suggestion_id', review.suggestionId, 'request_id', review.suggestionRequestId],
    ['askwise_official_review', 'review_id', review.reviewId, 'request_id', review.reviewRequestId],
    ['askwise_review_publication', 'publication_id', review.publicationId, 'request_id', review.publishReviewRequestId],
  ];
  for (const [table, key, recordId, column, requestId] of rows) {
    assert.match(recordId, uuid);
    assert.match(requestId, uuid);
    assert.equal(query(`SELECT ${column} FROM academy.${table} WHERE ${key}='${recordId}'`),
      requestId, `${table} browser write and PostgreSQL request`);
  }

  const events = [
    ['CREATE', 'LEARNING_ONLINE_PILOT', lesson.lessonId, 'teacher'],
    ['READ', 'LEARNING_ONLINE_PILOT', lesson.lessonId, 'student'],
    ['PUBLISH', 'ASKWISE_ASSIGNMENT', assignment.assignmentId, 'teacher'],
    ['SUBMIT', 'ASKWISE_ATTEMPT', attempt.attemptId, 'student'],
    ['REVIEW', 'ASKWISE_OFFICIAL_REVIEW', review.reviewId, 'teacher'],
    ['PUBLISH', 'ASKWISE_REVIEW_PUBLICATION', review.publicationId, 'teacher'],
    ['READ', 'ASKWISE_PUBLISHED_REVIEW', review.reviewId, 'guardian'],
  ];
  for (const [action, kind, recordId, role] of events) {
    const {principalId} = actors[role];
    assert.match(recordId, uuid);
    assert.match(principalId, uuid);
    const count = query(`SELECT count(*) FROM audit.access_events WHERE decision='ALLOW'
      AND action='${action}' AND resource_kind='${kind}' AND resource_id='${recordId}' AND principal_id='${principalId}'`);
    assert(Number(count) > 0, `${kind} ${action} database audit for ${role}`);
  }
  console.log('PASS Canonical browser teaching evidence: 5 write request references and 7 role-scoped ALLOW audit events matched');

  if (lesson.attendance) {
    assert.equal(query(`SELECT slot.status||':'||count(*)::text||':'||min(attendance.status)
      FROM learning.schedule_slot slot JOIN learning.attendance_record attendance USING(slot_id)
      WHERE slot.slot_id='${lesson.lessonId}' GROUP BY slot.status`), 'COMPLETED:1:PRESENT');
    console.log('PASS Canonical recorded one PRESENT attendance for the simulated class');
  }
}
