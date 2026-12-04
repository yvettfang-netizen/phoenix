import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const api = '/api/academy';
const meetingUrl = 'https://meeting.tencent.com/dm/NovaHallSyntheticBrowserLoop';
const responseText = 'Synthetic exercise response. I split the 18 items into two equal groups and estimated 8 items.';
const feedback = 'Synthetic teacher feedback. Show why half of 18 is 9, then check another even quantity.';
const practicePrompt = 'Divide 18 into two equal groups and count the items in one group.';
const privateNote = 'Synthetic private marking note for the teaching browser verification.';

function action(page, method, path, button) {
  return Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === api + path
      && response.request().method() === method),
    button.click(),
  ]).then(([response]) => response);
}

async function readResponse(response, expected, operation) {
  assert.equal(response.status(), expected, operation);
  return response.json();
}

function requestReference(response) {
  const id = response.request().postDataJSON().requestId;
  assert.match(id, /^[0-9a-f-]{36}$/i);
  return id;
}

async function scheduleLesson(teacher, student, refs, output, runSimulatedClassroom) {
  const calendar = teacher.getByRole('region', {name:'Online lesson calendar', exact:true});
  const now = Date.now();
  const startsAt = new Date(Math.ceil((now + 10 * 60_000) / 60_000) * 60_000).toISOString();
  const localStart = await teacher.evaluate(value => {
    const date = new Date(value);
    const pad = number => String(number).padStart(2, '0');
    const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
    return day + 'T' + [pad(date.getHours()), pad(date.getMinutes())].join(':');
  }, startsAt);
  const firstDay = localStart.slice(0, 10);
  await calendar.getByLabel('Start date', {exact:true}).fill(firstDay);
  await calendar.getByLabel('End date', {exact:true}).fill(firstDay);
  const availability = await action(teacher, 'POST', '/lessons/availability',
    calendar.getByRole('button', {name:'Set availability', exact:true}));
  assert.deepEqual(await readResponse(availability, 200, 'teacher opens availability'), {ok:true});
  await teacher.getByText('The server accepted the availability window.', {exact:true}).waitFor();

  const roster = teacher.getByRole('combobox', {name:/^Authorised student and class/});
  await roster.locator(`option[value="${refs.classId}"]`).waitFor({state:'attached'});
  await roster.selectOption(refs.classId);
  await teacher.getByLabel('Start time', {exact:true}).fill(localStart);
  await teacher.getByLabel(/^Tencent Meeting URL/).fill(meetingUrl);
  const scheduled = await action(teacher, 'POST', '/lessons/create',
    teacher.getByRole('button', {name:'Create lesson', exact:true}));
  const lesson = await readResponse(scheduled, 201, 'teacher creates classroom lesson');
  const request = scheduled.request().postDataJSON();
  assert.equal(request.classId, refs.classId);
  assert.equal(request.startsAt, startsAt);
  assert.equal(request.durationMinutes, 60);
  await teacher.getByText(`The server accepted the creation request. Lesson reference: ${lesson.id}`, {exact:true}).waitFor();

  const agenda = student.getByRole('region', {name:'Student lesson calendar', exact:true});
  await agenda.getByLabel('Start date', {exact:true}).fill(firstDay);
  await agenda.getByLabel('End date', {exact:true}).fill(firstDay);
  const readCalendar = await action(student, 'GET', '/lessons/student-calendar',
    agenda.getByRole('button', {name:'Read my lessons', exact:true}));
  const events = await readResponse(readCalendar, 200, 'student reads scoped lesson calendar');
  const booked = events.lessons.find(event => event.id === lesson.id);
  assert(booked);
  assert.equal(Date.parse(booked.endsAt) - Date.parse(booked.startsAt), 60 * 60_000);
  assert(!JSON.stringify(events).includes(meetingUrl), 'calendar must not publish the meeting link before authorisation');
  const card = agenda.getByRole('article').filter({has:student.getByText(lesson.id, {exact:true})}).first();
  const selected = await action(student, 'GET', '/lessons/join',
    card.getByRole('button', {name:'Select lesson', exact:true}));
  const joinResult = await readResponse(selected, 200, 'student requests the scoped classroom entry');
  assert.equal(joinResult.lesson.id, lesson.id);
  assert.equal(joinResult.joinUrl, meetingUrl);
  const joinLink = card.getByRole('link', {name:'Entry authorised', exact:true});
  await joinLink.waitFor();
  assert.equal(await joinLink.getAttribute('href'), meetingUrl);
  await card.screenshot({path:join(output, 'teaching-01-student-calendar.png'), animations:'disabled'});
  console.log('PASS teaching browser: teacher created a 60-minute lesson; student selected it and saw the scoped synthetic classroom link');
  const simulation = await runSimulatedClassroom?.({teacher, student, lesson, meetingUrl, joinLink});
  return {lessonId:lesson.id, startsAt, ...simulation};
}

export async function publishAssignment(teacher, refs, output) {
  const tag = randomBytes(5).toString('hex');
  const title = `Nova Hall browser exercise ${tag}`;
  await selectTeacherRoster(teacher, refs);
  const form = teacher.locator('form').filter({hasText:'Create an exercise'});
  await form.getByRole('button', {name:'Lesson 09 class template (60 min)', exact:true}).click();
  await form.getByLabel('Exercise key', {exact:true}).fill(`core-password-loop-${tag}`);
  await form.getByLabel('Title', {exact:true}).fill(title);
  await form.locator('summary').filter({hasText:'Numeric rubric (optional)'}).click();
  await form.getByLabel('Expected number', {exact:true}).fill('9');
  await form.getByLabel('Expected unit', {exact:true}).fill('items');
  await form.getByLabel('Practice prompt', {exact:true}).fill(practicePrompt);
  const created = await action(teacher, 'POST', '/exercises/create',
    form.getByRole('button', {name:'Save draft', exact:true}));
  const draft = await readResponse(created, 201, 'teacher saves an exercise version');
  await teacher.getByText('Exercise version saved.', {exact:true}).waitFor();
  const publishForm = teacher.locator('form').filter({hasText:'Review and assign'});
  await publishForm.getByLabel('Answer review notes', {exact:true}).fill(privateNote);
  const published = await action(teacher, 'POST', '/assignments/publish',
    publishForm.getByRole('button', {name:'Confirm review and publish', exact:true}));
  const assignment = await readResponse(published, 201, 'teacher publishes the assignment');
  assert.equal(assignment.versionId, draft.versionId);
  assert.equal(published.request().postDataJSON().enrollmentId, refs.enrollmentId);
  await teacher.getByText(`Published assignment ${assignment.assignmentId}`, {exact:false}).waitFor();
  await teacher.screenshot({path:join(output, 'teaching-02-teacher-assignment.png'), animations:'disabled', fullPage:true});
  return {title, exerciseId:draft.exerciseId, versionId:draft.versionId, assignmentId:assignment.assignmentId,
    publishRequestId:requestReference(published)};
}

export async function submitAssignment(student, assignment, output, openStudentAssignment) {
  await student.reload();
  await openStudentAssignment?.(student);
  const work = student.getByLabel('Published work');
  const option = work.getByRole('option', {name:assignment.title, exact:true});
  await option.waitFor({state:'attached'});
  assert.equal(await option.getAttribute('value'), assignment.assignmentId);
  await work.selectOption(assignment.assignmentId);
  await student.getByRole('heading', {name:assignment.title, exact:true}).waitFor();
  assert.equal(await student.getByText(privateNote, {exact:true}).count(), 0);
  const answer = student.getByLabel('Your independent response', {exact:true});
  await answer.fill(responseText);
  const form = student.locator('form').filter({has:answer});
  await form.getByLabel('Final number, if applicable', {exact:true}).fill('8');
  await form.getByLabel('Unit, if applicable', {exact:true}).fill('items');
  const received = await action(student, 'POST', '/assignments/submit',
    form.getByRole('button', {name:'Submit response', exact:true}));
  const attempt = await readResponse(received, 201, 'student submits answer');
  assert.equal(attempt.assignmentId, assignment.assignmentId);
  assert.equal(attempt.versionId, assignment.versionId);
  assert.deepEqual(received.request().postDataJSON().answer, {response:responseText, finalValue:8, finalUnit:'items'});
  await student.getByRole('status').filter({hasText:attempt.attemptId}).waitFor();
  assert(await student.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await student.screenshot({path:join(output, 'teaching-03-student-submission.png'), animations:'disabled', fullPage:true});
  console.log('PASS teaching browser: teacher published the assignment and student submitted the same version from the mobile workbench');
  return {attemptId:attempt.attemptId, submitRequestId:requestReference(received)};
}

async function selectTeacherRoster(page, {classId, enrollmentId}) {
  const roster = page.getByLabel('Authorized roster');
  const key = `${classId}:${enrollmentId}`;
  await roster.locator(`option[value="${key}"]`).waitFor({state:'attached'});
  await roster.selectOption(key);
}

export async function reviewAndPublish({teacher, guardian, origin, assignment, attempt, refs, withAskwise, output}) {
  await teacher.reload();
  await selectTeacherRoster(teacher, refs);
  const queue = teacher.getByLabel('Attempts awaiting feedback');
  await queue.locator(`option[value="${attempt.attemptId}"]`).waitFor({state:'attached'});
  await queue.selectOption(attempt.attemptId);
  const loaded = await action(teacher, 'GET', '/attempts/detail', teacher.getByRole('button', {name:'Load response', exact:true}));
  const detail = await readResponse(loaded, 200, 'teacher reads the submitted answer');
  assert.equal(detail.attemptId, attempt.attemptId);
  assert.equal(detail.versionId, assignment.versionId);
  assert.equal(detail.answer.response, responseText);
  await teacher.getByText(responseText, {exact:true}).waitFor();
  let suggestion;
  if (withAskwise) {
    const generated = await action(teacher, 'POST', '/attempts/suggest',
      teacher.getByRole('button', {name:'Generate ASKWISE suggestion', exact:true}));
    const body = await readResponse(generated, 201, 'teacher generates a review suggestion');
    assert(body.suggestionId);
    assert.equal(body.suggestion.source, 'REVIEWED_RUBRIC');
    assert.deepEqual(body.suggestion.observations, {value:'CHECK', unit:'MATCH'});
    assert.equal(body.suggestion.publishable, false);
    await teacher.getByText(practicePrompt, {exact:false}).waitFor();
    suggestion = {suggestionId:body.suggestionId, suggestionRequestId:requestReference(generated)};
    console.log('PASS teaching browser: ASKWISE generated a private rule-based suggestion for teacher review');
  }

  const form = teacher.locator('form').filter({hasText:'Review an attempt'});
  await form.getByLabel('Decision').selectOption('NEEDS_REVISION');
  await form.getByLabel('Official feedback', {exact:true}).fill(feedback);
  const reviewed = await action(teacher, 'POST', '/attempts/review',
    form.getByRole('button', {name:'Save teacher review', exact:true}));
  const review = await readResponse(reviewed, 201, 'teacher saves feedback');
  assert.equal(review.attemptId, attempt.attemptId);
  const summaryPath = origin + api + '/reviews/summary?' + new URLSearchParams({reviewId:review.reviewId});
  assert.equal((await guardian.request.get(summaryPath)).status(), 403, 'guardian cannot read the unannounced review');
  const published = await action(teacher, 'POST', '/reviews/publish',
    teacher.getByRole('button', {name:'Publish official feedback', exact:true}));
  const publication = await readResponse(published, 201, 'teacher publishes official feedback');
  assert.equal(publication.reviewId, review.reviewId);
  await teacher.getByText('Teacher feedback published.', {exact:true}).waitFor();

  const guardianResponse = await guardian.request.get(summaryPath);
  assert.equal(guardianResponse.status(), 200);
  const guardianSummary = await guardianResponse.json();
  assert.equal(guardianSummary.summary, feedback);
  assert(!JSON.stringify(guardianSummary).includes(responseText));
  assert(!JSON.stringify(guardianSummary).includes(privateNote));
  await guardian.reload();
  await guardian.getByRole('button', {name:'ASKWISE practice', exact:true}).click();
  await guardian.getByText(assignment.title, {exact:true}).waitFor();
  await guardian.getByText(feedback, {exact:true}).waitFor();
  assert.equal(await guardian.getByText(responseText, {exact:true}).count(), 0);
  assert.equal(await guardian.getByText(privateNote, {exact:true}).count(), 0);
  await guardian.screenshot({path:join(output, 'teaching-04-guardian-feedback.png'), animations:'disabled', fullPage:true});
  console.log('PASS teaching browser: teacher reviewed and published the same attempt; guardian saw only the published feedback');
  return {reviewId:review.reviewId, publicationId:publication.publicationId, reviewRequestId:requestReference(reviewed),
    publishReviewRequestId:requestReference(published), ...suggestion};
}

export async function verifyCorePasswordTeachingBrowser({origin, workspaces, refs, output, withAskwise=false,
  runSimulatedClassroom}) {
  const teacher = workspaces.teacher.page;
  const student = workspaces.student.page;
  const guardian = workspaces.guardian.page;
  const lesson = await scheduleLesson(teacher, student, refs, output, runSimulatedClassroom);
  const assignment = await publishAssignment(teacher, refs, output);
  const attempt = await submitAssignment(student, assignment, output);
  const review = await reviewAndPublish({teacher, guardian, origin, assignment, attempt, refs, withAskwise, output});
  const evidence = {scope:'SYNTHETIC_0037_BROWSER', lesson, assignment, attempt, review};
  await writeFile(join(output, 'teaching-browser-references.json'), JSON.stringify(evidence, null, 2) + '\n');
  return evidence;
}
