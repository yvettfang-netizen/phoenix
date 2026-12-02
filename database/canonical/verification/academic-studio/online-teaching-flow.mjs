import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createAcademyPilotProvider} from '../../forward-candidates/academic-studio/runtime/academy-provider.mjs';
import {createAcademyFamilyLearningProvider} from '../../forward-candidates/academic-studio/runtime/academy-family-learning.mjs';
import {academyRecordId} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';
import {prepareTeachingScreenshots} from './teaching-screenshots.mjs';
import {lesson09} from '../../../../website/phoenix-nova-website-v5/lib/academy-lesson-templates.ts';

const pilot = JSON.parse(readFileSync(new URL('./year8-pilot.json', import.meta.url), 'utf8'));
const engine = new URL('../../../../askwise/askwise-learning-engine/src/lib/engine/', import.meta.url);
const webLib = new URL('../../../../website/phoenix-nova-website-v5/lib/', import.meta.url);

async function loadRuntime() {
  // Native type stripping for the actual engine used by the ASKWISE app.
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if ((context.parentURL?.startsWith(engine.href) || context.parentURL?.startsWith(webLib.href)) &&
          /^\.\/[a-z0-9-]+$/.test(specifier)) {
        return next(specifier+'.ts', context);
      }
      return next(specifier, context);
    },
  });
  try {
    const {suggestTeacherFeedback:suggestFeedback} = await import(new URL('teacher-feedback.ts', engine));
    const {readFamilyLearning} = await import(new URL('family-learning.ts', webLib));
    const {handleAcademyPilot} = await import(new URL('academy-pilot-request.ts', webLib));
    return {suggestFeedback,readFamilyLearning,handleAcademyPilot};
  } finally {
    hook.deregister();
  }
}

/** Exercise the website's actual request handler and Canonical provider.
 * The test supplies only synthetic session proofs and fixture records. */
export async function verifyOnlineTeachingFlow({appPool, binderPool, actors, refs, revokeTeacher, revokeGuardian}) {
  const {suggestFeedback,readFamilyLearning,handleAcademyPilot} = await loadRuntime();
  const screenshots = await prepareTeachingScreenshots();
  const server = createServer((req, res) => { void handle(req, res); });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = 'http://127.0.0.1:'+server.address().port;
  const sessions = new Map();
  const sessionLifetime = 300_000;
  const tokens = Object.fromEntries(Object.entries(actors).map(([name, template]) => {
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, {name, scope: {...template, sessionId: academyRecordId(), expiresAt: Date.now()+sessionLifetime}});
    return [name, token];
  }));
  const options = {origin, appPool, binderPool, suggestFeedback,
    resolveBoundSession: async identity => {
      const bound = sessions.get(identity.sessionHash);
      return bound?.name === identity.customerId ? bound.scope : null;
    }};
  const provider = createAcademyPilotProvider(options);
  const guardian = createAcademyFamilyLearningProvider(options);
  const auth = {origin, recordAccess: async () => {}, async verifySession(request) {
    const token = tokenOf(request.headers.get('cookie'));
    const bound = sessions.get(token);
    return bound ? {id:bound.name,username:bound.name,token_hash:token,
      created_at:bound.scope.expiresAt-sessionLifetime,valid_until:bound.scope.expiresAt} : null;
  }};
  const tokenOf = cookie => /^academy_fixture=([\w-]+)$/.exec(cookie ?? '')?.[1];
  const settings = {
    FAMILY_P1_ENABLED:'1', ACADEMY_PILOT_ENABLED:'true', CANONICAL_CUSTOMER_AUTH_ENABLED:'1',
    CUSTOMER_AUTH_ORIGIN:origin, CANONICAL_CUSTOMER_AUTH_PROVIDER:auth, ACADEMY_PILOT_PROVIDER:provider,
  };

  async function handle(req, res) {
    try {
      const token = tokenOf(req.headers.cookie);
      const session = sessions.get(token);
      if (session && screenshots?.serve(req,res)) return;
      const request = new Request(origin+req.url, {
        method: req.method,
        headers: req.headers,
        ...(req.method === 'POST' ? {body: req, duplex: 'half'} : {}),
      });
      const result = req.url === '/api/family-learning' ? await readFamilyLearning(request,auth,guardian) :
        await handleAcademyPilot(request,settings,'development');
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
    } catch {
      res.writeHead(500).end();
    }
  }

  async function call(actor, endpoint, status, body) {
    const headers = {cookie: 'academy_fixture='+tokens[actor]};
    if (body) Object.assign(headers, {origin, 'content-type': 'application/json'});
    const response = await fetch(origin+'/api/academy'+endpoint, {
      headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, status, actor+' '+endpoint);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return status === 401 ? null : response.json();
  }

  try {
    const workspaceUrl = origin+'/api/academy/teacher/workspace';
    const unbound = await fetch(workspaceUrl);
    assert.equal(unbound.status,401);
    assert.deepEqual(await unbound.json(),{error:'AUTH_REQUIRED'});
    const expired = sessions.get(tokens.otherTeacher);
    const expiresAt = expired.scope.expiresAt;
    expired.scope.expiresAt = Date.now()-1;
    await call('otherTeacher','/teacher/workspace',401);
    expired.scope.expiresAt = expiresAt;
    const initialWorkspace = await call('teacher','/teacher/workspace',200);
    assert.deepEqual(initialWorkspace.roster.map(item => item.enrollmentId),[refs.enrollmentId,refs.otherEnrollmentId]);
    const [target] = initialWorkspace.roster;
    assert.equal(target.studentName,'Synthetic Coco');
    assert.equal(target.classId,refs.classId);
    assert.equal(target.enrollmentId,refs.enrollmentId);
    assert.equal(target.courseVersionId,refs.courseVersionId);
    assert.equal(target.schedulingCandidate,true);
    assert.deepEqual(initialWorkspace.work,[]);
    await call('guardian','/teacher/workspace',403);
    await call('student','/teacher/workspace',403);
    assert.deepEqual(await call('otherTeacher','/teacher/workspace',200),{roster:[],work:[]});
    const task = pilot.exercises.find(item => item.code === 'MATH-RATIO-UNIT');
    const startsAt = new Date(Math.ceil((Date.now()+10*60_000)/60_000)*60_000).toISOString();
    const meetingUrl = 'https://meeting.tencent.com/dm/synthetic-fixture';
    const lessonInput = {
      classId: refs.classId, startsAt, timezone: 'Asia/Hong_Kong', meetingUrl, durationMinutes: 60,
    };
    await call('teacher','/lessons/create',400,{...lessonInput,durationMinutes:45});
    await call('teacher','/lessons/create',409,lessonInput);
    await call('teacher','/lessons/availability',200,{
      from:startsAt,until:new Date(Date.parse(startsAt)+3*60*60_000).toISOString(),
    });
    const slot = screenshots
      ? await screenshots.schedule({origin,tokens,startsAt,meetingUrl})
      : await call('teacher','/lessons/create',201,lessonInput);
    const calendar = new URLSearchParams({
      from: new Date(Date.now()-60_000).toISOString(), until: new Date(Date.now()+86_400_000).toISOString(),
    });
    const lessons = (await call('teacher','/lessons/calendar?'+calendar,200)).lessons;
    const scheduled = lessons.find(lesson => lesson.id === slot.id);
    assert(scheduled);
    assert.equal((Date.parse(scheduled.endsAt)-Date.parse(scheduled.startsAt))/60_000,60);
    const studentCalendar = await call('student','/lessons/student-calendar?'+calendar,200);
    assert(studentCalendar.lessons.some(lesson => lesson.id === slot.id));
    assert(!JSON.stringify(studentCalendar).includes(meetingUrl));
    assert.deepEqual((await call('otherStudent','/lessons/student-calendar?'+calendar,200)).lessons,[]);
    const join = await call('student','/lessons/join?id='+slot.id,200);
    assert.equal(join.joinUrl,meetingUrl);
    await call('guardian','/lessons/join?id='+slot.id,403);
    console.log('PASS synthetic Teacher HTTP schedules 60 minutes; Student receives scoped join link');

    const exerciseId = academyRecordId();
    const versionId = academyRecordId();
    const exercise = {
      exerciseId,versionId,courseVersionId:refs.courseVersionId,key:task.code,title:'Ratio and units',
      version:pilot.exerciseVersion,prompt:task.prompt,rubric:task.rubric,
    };
    await call('teacher','/exercises/create',201,exercise);
    assert.equal((await call('teacher','/exercises/create',200,exercise)).versionId,versionId);
    await call('teacher','/exercises/create',409,{...exercise,title:'A different title'});
    await call('teacher','/exercises/review',201,{versionId,requestId:academyRecordId(),note:task.reviewNotes});
    const assignment = await call('teacher','/assignments/publish',201,{
      versionId,classId:refs.classId,enrollmentId:refs.enrollmentId,requestId:academyRecordId(),
    });
    const otherAssignment = await call('teacher','/assignments/publish',201,{
      versionId,classId:refs.otherClassId,enrollmentId:refs.otherEnrollmentId,requestId:academyRecordId(),
    });
    const studentList = await call('student','/assignments',200);
    const initialAssignment = studentList.assignments.find(item => item.id === assignment.assignmentId);
    assert.equal(initialAssignment?.question,task.prompt);
    assert.equal(initialAssignment.latestAttemptId,null);
    assert(!studentList.assignments.some(item => item.id === otherAssignment.assignmentId),
      'student A cannot read student B assignment');
    assert(!JSON.stringify(studentList).includes('expectedValue'));
    const otherStudentList = await call('otherStudent','/assignments',200);
    assert(otherStudentList.assignments.some(item => item.id === otherAssignment.assignmentId),
      'authorized student B can read their own assignment');
    assert(!otherStudentList.assignments.some(item => item.id === assignment.assignmentId),
      'student B cannot read student A assignment');
    const request = {assignmentId: assignment.assignmentId,versionId,requestId:academyRecordId(),previousAttemptId:null,
      answer:{response:'6 ÷ 2 = 3. 250 × 3 = 750 L.',finalValue:750,finalUnit:'L'}};
    await call('otherStudent','/assignments/submit',403,request);
    await call('student','/assignments/submit',409,{...request,versionId:academyRecordId()});
    const attempt = await call('student','/assignments/submit',201,request);
    const pending = await call('teacher','/teacher/workspace',200);
    assert.deepEqual(pending.work.map(item => item.attemptId),[attempt.attemptId]);
    assert(!JSON.stringify(pending).includes(request.answer.response));
    assert.deepEqual(await call('otherTeacher','/teacher/workspace',200),{roster:[],work:[]});
    const repeated = await call('student','/assignments/submit',200,request);
    assert.equal(repeated.attemptId,attempt.attemptId);
    assert.equal(repeated.replayed,true);
    await call('student','/assignments/submit',409,{...request,answer:{response:'A different response.'}});
    assert.deepEqual(await call('student','/assignments/submit',409,{...request,requestId:academyRecordId()}),
      {error:'ASSIGNMENT_ATTEMPT_CHANGED'});
    const resumed = (await call('student','/assignments',200)).assignments.find(item => item.id===assignment.assignmentId);
    assert.equal(resumed.latestAttemptId,attempt.attemptId);
    assert(!JSON.stringify(resumed).includes(request.answer.response));

    const hintVersion = academyRecordId();
    await call('teacher','/exercises/create',201,{
      exerciseId:academyRecordId(),versionId:hintVersion,courseVersionId:refs.courseVersionId,
      key:'ELLIPSE-PRACTICE',title:'Ellipse reasoning',version:1,
      prompt:'A line crosses an ellipse at two points. What algebraic relationship could connect the two intersections?',
      rubric:{kind:'historical-topic',exercise:'ELLIPSE_VIETA'},
    });
    await call('teacher','/exercises/review',201,{
      versionId:hintVersion,requestId:academyRecordId(),note:'Check the distinction between roots and coordinates.',
    });
    const hinted = await call('teacher','/assignments/publish',201,{
      versionId:hintVersion,classId:refs.classId,enrollmentId:refs.enrollmentId,requestId:academyRecordId(),
    });
    const hintAttempt = {assignmentId:hinted.assignmentId,versionId:hintVersion,
      requestId:academyRecordId(),previousAttemptId:null,answer:{response:'不会。'}};
    const otherHinted = await call('teacher','/assignments/publish',201,{
      versionId:hintVersion,classId:refs.otherClassId,enrollmentId:refs.otherEnrollmentId,requestId:academyRecordId(),
    });
    const otherHintList = await call('otherStudent','/assignments',200);
    assert(otherHintList.assignments.some(item=>item.id===otherHinted.assignmentId));
    assert(!otherHintList.assignments.some(item=>item.id===hinted.assignmentId));
    const first = await call('student','/assignments/submit',201,hintAttempt);
    const hintRequest = {attemptId:first.attemptId};
    await call('otherStudent','/attempts/hint',403,hintRequest);
    const hintOne = await call('student','/attempts/hint',200,hintRequest);
    assert.equal(hintOne.level,1);
    assert(hintOne.hint && !hintOne.hint.includes('韦达'));
    assert.deepEqual(await call('student','/attempts/hint',200,hintRequest),{...hintOne,replayed:true});
    const retryRequest = {...hintAttempt,requestId:academyRecordId(),previousAttemptId:first.attemptId,
      answer:{response:'看到了已知条件，还是不会。'}};
    const competing = {...retryRequest,requestId:academyRecordId(),answer:{response:'另一个页面提交了同一轮作答。'}};
    const requestFromTab = payload => fetch(origin+'/api/academy/assignments/submit',{
      method:'POST',headers:{cookie:'academy_fixture='+tokens.student,origin,'content-type':'application/json'},
      body:JSON.stringify(payload),
    });
    const fromTabs = await Promise.all([retryRequest,competing].map(requestFromTab));
    assert.deepEqual(fromTabs.map(response=>response.status).sort(),[201,409]);
    const acceptedIndex = fromTabs.findIndex(response=>response.status===201);
    const retry = await fromTabs[acceptedIndex].json();
    assert.deepEqual(await fromTabs[1-acceptedIndex].json(),{error:'ASSIGNMENT_ATTEMPT_CHANGED'});
    assert.notEqual(first.attemptId,retry.attemptId);
    const hintTwo = await call('student','/attempts/hint',200,{attemptId:retry.attemptId});
    assert.equal(hintTwo.level,2);
    assert(hintTwo.hint && !hintTwo.hint.includes('韦达'));
    await call('student','/attempts/hint',403,hintRequest);
    const recognized = await call('student','/assignments/submit',201,{
      ...hintAttempt,requestId:academyRecordId(),previousAttemptId:retry.attemptId,
      answer:{response:'代入直线，得到一元二次方程，再使用韦达关系。'},
    });
    const recoveredRetry = await call('student','/assignments/submit',200,[retryRequest,competing][acceptedIndex]);
    assert.equal(recoveredRetry.attemptId,retry.attemptId);
    assert.deepEqual(await call('student','/attempts/hint',200,{attemptId:recognized.attemptId}),
      {level:0,hint:null,replayed:false});
    console.log('PASS persistent Hint 1, replay without escalation, independent retry, Hint 2 and no Hint 0 row');
    console.log('PASS one initial attempt, a single retry across competing tabs, and exact replay after a subsequent attempt');

    const suggestionRequest = {attemptId:attempt.attemptId,requestId:academyRecordId()};
    await call('guardian','/attempts/suggest',403,suggestionRequest);
    const proposal = await call('teacher','/attempts/suggest',201,suggestionRequest);
    assert.equal(proposal.suggestion.source,'REVIEWED_RUBRIC');
    assert.deepEqual(proposal.suggestion.observations,{value:'MATCH',unit:'CHECK'});
    assert.equal(proposal.suggestion.publishable,false);

    const summary = 'The scale factor is sound. Recheck the unit requested in the question.';
    const review = await call('teacher','/attempts/review',201,{
      attemptId:attempt.attemptId,versionId,requestId:academyRecordId(),decision:'NEEDS_REVISION',summary,
    });
    const summaryRoute = '/reviews/summary?reviewId='+review.reviewId;
    await call('guardian',summaryRoute,403);
    await call('teacher','/reviews/publish',201,{reviewId:review.reviewId,requestId:academyRecordId()});
    const afterPublication = await call('teacher','/teacher/workspace',200);
    assert.deepEqual(afterPublication.work.map(item => item.attemptId),[recognized.attemptId]);
    const official = await call('guardian',summaryRoute,200);
    assert.equal(official.summary,summary);
    assert(!JSON.stringify(official).includes(request.answer.response));
    assert(!Object.hasOwn(official,'suggestion'));
    await call('otherStudent',summaryRoute,403);
    const family = await fetch(origin+'/api/family-learning',{headers:{cookie:'academy_fixture='+tokens.guardian}});
    assert.equal(family.status,200);
    const familyProjection = await family.json();
    assert.equal(familyProjection.students[0]?.courses[0]?.feedback?.summary,summary);
    assert(!JSON.stringify(familyProjection).includes(request.answer.response));
    const browserEvidence = await screenshots?.capture({origin,tokens,slotId:slot.id,summary,attemptId:recognized.attemptId});
    if (screenshots) assert(typeof browserEvidence?.browserAttemptId === 'string');
    // Both real reusable prompts, with synthetic submissions and teacher-only review notes.
    // Run on both PG versions; in the browser-enabled run, also render the saved prompts.
    const lesson09AttemptIds = [];
    const lesson09Reviews = [];
    for (const preset of lesson09) {
      const versionId = academyRecordId();
      const exercise = {exerciseId:academyRecordId(),versionId,courseVersionId:refs.courseVersionId,
        key:preset.key,title:preset.title,version:1,prompt:preset.question,rubric:{kind:'teacher-review'}};
      const privateNote = 'SYNTHETIC_TEACHER_ONLY_REVIEW_NOTE_'+preset.key;
      if (screenshots) {
        // The real teacher component loads this exact shared template, then saves,
        // reviews and publishes it. Use the IDs returned by its HTTP responses.
        const published = await screenshots.publishLesson09({origin,tokens,preset,privateNote});
        exercise.versionId = published.versionId;
        exercise.exerciseId = published.exerciseId;
        exercise.assignmentId = published.assignmentId;
      } else {
        await call('teacher','/exercises/create',201,exercise);
        await call('teacher','/exercises/review',201,{versionId,requestId:academyRecordId(),note:privateNote});
        const published = await call('teacher','/assignments/publish',201,{
          versionId,classId:refs.classId,enrollmentId:refs.enrollmentId,requestId:academyRecordId(),
        });
        exercise.assignmentId = published.assignmentId;
      }
      const list = await call('student','/assignments',200);
      const visible = list.assignments.find(item=>item.id===exercise.assignmentId);
      assert.equal(visible?.question,preset.question);
      assert.equal(visible?.title,preset.title);
      assert.equal(visible?.versionId,exercise.versionId);
      assert(!JSON.stringify(list).includes(privateNote));
      assert(!Object.hasOwn(visible,'rubric'));
      const foreign = await call('otherStudent','/assignments',200);
      assert(!foreign.assignments.some(item=>item.id===exercise.assignmentId));
      const raw = 'SYNTHETIC_RESPONSE_'+preset.key+': I tried a new strategy and showed my working.';
      const submission = {assignmentId:exercise.assignmentId,versionId:exercise.versionId,
        requestId:academyRecordId(),previousAttemptId:null,answer:{response:raw}};
      await call('otherStudent','/assignments/submit',403,submission);
      await call('student','/assignments/submit',409,{...submission,versionId:academyRecordId()});
      const result = await call('student','/assignments/submit',201,submission);
      assert.equal((await call('student','/assignments/submit',200,submission)).attemptId,result.attemptId);
      await call('otherTeacher','/attempts/detail?attemptId='+result.attemptId,403);
      const detail = await call('teacher','/attempts/detail?attemptId='+result.attemptId,200);
      assert.equal(detail.answer.response,raw);
      const suggestion = await call('teacher','/attempts/suggest',201,{attemptId:result.attemptId,requestId:academyRecordId()});
      assert.equal(suggestion.suggestion.source,'TEACHER_ONLY');
      assert.equal(suggestion.suggestion.publishable,false);
      const summary = 'Synthetic teacher feedback for '+preset.key+': explain one reason and show working.';
      const review = await call('teacher','/attempts/review',201,{attemptId:result.attemptId,versionId:exercise.versionId,
        requestId:academyRecordId(),decision:'NEEDS_REVISION',summary});
      const reviewPath = '/reviews/summary?reviewId='+review.reviewId;
      await call('guardian',reviewPath,403);
      await call('teacher','/reviews/publish',201,{reviewId:review.reviewId,requestId:academyRecordId()});
      const guardianReview = await call('guardian',reviewPath,200);
      assert.equal(guardianReview.summary,summary);
      assert(!JSON.stringify(guardianReview).includes(raw));
      assert(!JSON.stringify(guardianReview).includes(privateNote));
      await call('otherStudent',reviewPath,403);
      lesson09AttemptIds.push(result.attemptId);
      lesson09Reviews.push({reviewPath,summary});
    }
    assert.equal(lesson09AttemptIds.length,2);
    if (screenshots) await screenshots.captureLesson09({origin,tokens,presets:lesson09});
    console.log('PASS both Lesson 09 templates: scoped publication, exact multiline prompt, submission, teacher-only review, guardian publication');
    await revokeTeacher();
    await call('student','/lessons/join?id='+slot.id,403);
    assert.deepEqual((await call('student','/lessons/student-calendar?'+calendar,200)).lessons,[]);
    await call('teacher','/attempts/detail?attemptId='+attempt.attemptId,403);
    const afterRevocation = await call('teacher','/teacher/workspace',200);
    assert.deepEqual(afterRevocation.roster.map(item => item.enrollmentId),[refs.otherEnrollmentId]);
    assert.deepEqual(afterRevocation.work,[]);
    console.log('PASS teacher roster and latest unpublished queue, scoped before and after assignment revocation');
    await revokeGuardian();
    for (const {reviewPath} of lesson09Reviews) await call('guardian',reviewPath,403);
    await call('guardian',summaryRoute,403);
    const revokedProjection = await fetch(origin+'/api/family-learning',{
      headers:{cookie:'academy_fixture='+tokens.guardian},
    });
    assert.equal(revokedProjection.status,403);
    assert(!(await revokedProjection.text()).includes(summary));
    sessions.delete(tokens.guardian);
    await call('guardian',summaryRoute,401);
    console.log('PASS synthetic Academy HTTP versioned submission, replay, conflicts, official feedback and revoked guardian session');
    return {attemptId: attempt.attemptId,retryAttemptId:retry.attemptId,reviewId: review.reviewId,slotId: slot.id,
      suggestionId: proposal.suggestionId, hintAssignmentId:hinted.assignmentId,
      browserAttemptId:browserEvidence?.browserAttemptId,lesson09AttemptIds};
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
