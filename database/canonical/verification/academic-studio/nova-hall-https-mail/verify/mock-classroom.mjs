import assert from 'node:assert/strict';
import { join } from 'node:path';

const roomPath = '/__pilot/simulated-room';
const requiredRoles = ['student', 'teacher'];
const labels = { student: 'Student', teacher: 'Teacher' };
const noCache = { 'Cache-Control': 'private, no-store' };

export function createSimulatedClassroom(origin, core, {authorizedSubjects}) {
  assert.match(origin, /^https:\/\/(localhost|127\.0\.0\.1):[0-9]+$/);
  assert(Array.isArray(authorizedSubjects) && authorizedSubjects.length === 2 &&
    authorizedSubjects.every(subject => typeof subject === 'string' && subject.length > 0));
  const allowed = new Set(authorizedSubjects);
  assert.equal(allowed.size, 2);
  let openedLesson;
  const participants = new Set();

  return {
    open(lessonId) {
      assert.equal(openedLesson, undefined);
      assert.match(lessonId, /^[0-9a-f-]{36}$/i);
      openedLesson = lessonId;
      return `${origin}${roomPath}?lesson=${lessonId}`;
    },
    async handle(request) {
      const target = new URL(request.url);
      if (request.method !== 'GET') return new Response(null, {status: 405, headers: noCache});
      if (target.origin !== origin || target.pathname !== roomPath || !openedLesson ||
        target.search !== '?lesson=' + openedLesson) return new Response(null, {status: 404, headers: noCache});
      const session = await core.handleAuth(new Request(`${origin}/core-pilot/session`, {
        headers: {cookie: request.headers.get('cookie') ?? ''},
      }));
      const user = session?.ok ? (await session.json()).user : undefined;
      const role = user?.workspace;
      if (!requiredRoles.includes(role) || !allowed.has(user.id)) {
        return new Response(null, {status: 403, headers: noCache});
      }
      participants.add(role);
      const present = [...participants].sort().map(value => `<li>${labels[value]} joined</li>`).join('');
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Nova Hall simulation</title>
        <main style="margin:3rem auto;max-width:40rem;padding:1rem;font:18px system-ui;color:#19362b">
        <h1>Nova Hall simulated classroom</h1><p>Local mock meeting. Simulated presence only.</p>
        <p>Current view: ${labels[role]}</p><p>Lesson reference ${openedLesson}</p>
        <h2>Participants</h2><ul>${present}</ul></main></html>`, {
        status: 200, headers: {...noCache, 'Content-Type': 'text/html; charset=utf-8'},
      });
    },
  };
}

export async function rehearseClassroom({origin, workspaces, refs, output, classroom, elapseSimulatedClass, lesson, meetingUrl, joinLink}) {
  const {teacher, student, guardian} = workspaces;
  const room = classroom.open(lesson.id);
  assert.equal((await guardian.page.request.get(room)).status(), 403, 'guardian denied access to mock meeting');
  const teacherCalendar = teacher.page.getByRole('region', {name: 'Online lesson calendar', exact: true});
  const teacherCard = teacherCalendar.getByRole('article').filter({hasText: lesson.id});
  await teacherCard.waitFor();
  // The production teacher calendar has no host meeting button. Supply a
  // clearly-labeled, fixture-only launch link on this fixture's lesson card.
  await teacherCard.evaluate((card, href) => {
    const launch = document.createElement('a');
    launch.href = href;
    launch.target = '_blank';
    launch.rel = 'noopener noreferrer';
    launch.textContent = 'Open simulated classroom';
    card.append(launch);
  }, room);
  const [teacherMeeting] = await Promise.all([
    teacher.context.waitForEvent('page'),
    teacherCard.getByRole('link', {name: 'Open simulated classroom'}).click(),
  ]);
  await teacherMeeting.waitForURL(room);
  await teacherMeeting.getByText('Teacher joined', {exact: true}).waitFor();

  let tencentIntercepts = 0;
  await student.context.route('https://meeting.tencent.com/**', route => {
    if (route.request().url() !== meetingUrl) return route.abort();
    tencentIntercepts++;
    return route.fulfill({status: 302, headers: {location: room, ...noCache}});
  });
  const [studentMeeting] = await Promise.all([student.context.waitForEvent('page'), joinLink.click()]);
  await studentMeeting.waitForURL(room);
  await studentMeeting.getByText('Teacher joined', {exact: true}).waitFor();
  await studentMeeting.getByText('Student joined', {exact: true}).waitFor();
  await teacherMeeting.reload();
  await teacherMeeting.getByText('Student joined', {exact: true}).waitFor();
  assert.equal(tencentIntercepts, 1);
  await teacherMeeting.screenshot({path: join(output, 'meeting-01-teacher.png')});
  await studentMeeting.screenshot({path: join(output, 'meeting-02-student.png')});
  await Promise.all([teacherMeeting.close(), studentMeeting.close()]);
  console.log('PASS actual teacher and student browser clicks opened the same authenticated, same-origin mock room; no external meeting request');

  const completion = `${origin}/api/academy/lessons/complete`;
  const attendance = {id: lesson.id, attendance: 'PRESENT'};
  const options = {data: attendance, headers: {origin}};
  assert.equal((await teacher.page.request.post(completion, options)).status(), 409);
  assert.equal((await student.page.request.post(completion, options)).status(), 403);
  const elapsedStart = elapseSimulatedClass(lesson.id);
  await teacherCalendar.getByRole('button', {name: 'Read schedule', exact: true}).click();
  await teacherCard.getByRole('combobox', {name: `Attendance ${lesson.id}`}).selectOption('PRESENT');
  const [completionResult] = await Promise.all([
    teacher.page.waitForResponse(response => response.url() === completion && response.request().method() === 'POST'),
    teacherCard.getByRole('button', {name: 'Record attendance', exact: true}).click(),
  ]);
  assert.equal(completionResult.status(), 200);
  assert.deepEqual(await completionResult.json(), {ok: true});
  await teacher.page.getByText('The server accepted the attendance record.', {exact: true}).waitFor();
  await teacher.page.screenshot({path: join(output, 'meeting-03-teacher-attendance.png'), fullPage: true});
  assert.equal((await teacher.page.request.post(completion, options)).status(), 409);

  const familyResponse = await guardian.page.request.get(`${origin}/api/family-learning`);
  assert.equal(familyResponse.status(), 200);
  const family = await familyResponse.json();
  const studentScope = family.students.find(person => person.ref === refs.studentRef);
  assert(studentScope, 'guardian can see the authorised student');
  const completed = studentScope.academyCourses.flatMap(course => course.lessons)
    .find(item => Date.parse(item.startsAt) === elapsedStart);
  assert.equal(completed?.status, 'COMPLETED');
  assert.equal(completed?.attendance, 'PRESENT');
  assert(!JSON.stringify(family).includes(meetingUrl));
  await guardian.page.reload();
  await guardian.page.getByText('Completed', {exact: true}).first().waitFor();
  await guardian.page.getByText('Present', {exact: true}).first().waitFor();
  await guardian.page.screenshot({path: join(output, 'meeting-04-guardian-attendance.png'), fullPage: true});
  console.log('PASS teacher completed the elapsed mock lesson in the real attendance UI; early, student and duplicate attempts rejected; guardian sees only authorised attendance');
  return {meeting: {scope: 'LOCAL_ONLY', participants: requiredRoles, guardianDenied: true, externalMeetingRequests: 0},
    attendance: {status: 'COMPLETED', mark: 'PRESENT', simulatedStart: new Date(elapsedStart).toISOString()}};
}
