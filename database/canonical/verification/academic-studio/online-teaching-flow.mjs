import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {registerHooks} from 'node:module';
import {createAcademyPilotProvider} from '../../forward-candidates/academic-studio/runtime/academy-provider.mjs';
import {createPrivateAcademyTeachingBindings} from '../../forward-candidates/academic-studio/runtime/academy-teaching-bindings.mjs';
import {academyRecordId} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';
import {prepareTeachingScreenshots} from './teaching-screenshots.mjs';
import {verifyExerciseVersions} from './exercise-version-acceptance.mjs';
import {lesson09} from '../../../../website/phoenix-nova-website-v5/lib/academy-lesson-templates.ts';
import {verifyLessonMedia} from './lesson-media-acceptance.mjs';
import {assertGuardianRead,guardianFixture} from './guardian-operations-fixture.mjs';
import {verifyLearningReports} from './learning-report-acceptance.mjs';
import {verifyYear8Practice} from './year8-practice-acceptance.mjs';
import pilot from './year8-pilot.json' with {type:'json'};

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
    const {handleFamilyLearningPilot} = await import(new URL('family-learning.ts', webLib));
    const {handleAcademyPilot} = await import(new URL('academy-pilot-request.ts', webLib));
    return {suggestFeedback,handleFamilyLearningPilot,handleAcademyPilot};
  } finally {
    hook.deregister();
  }
}

/** Exercise the website's actual request handler and Canonical provider.
 * The test supplies only synthetic session proofs and fixture records. */
export async function verifyOnlineTeachingFlow({appPool, binderPool, actors, refs, revokeTeacher, revokeGuardian, dropStudentClass,dropOtherClass,
  mediaStore,privateGuide,failNextMediaPut,elapseLesson,revokeReviewer,allowReviewerConsent,withRevokedAppExecute}) {
  const {suggestFeedback,handleFamilyLearningPilot,handleAcademyPilot} = await loadRuntime();
  const screenshots = await prepareTeachingScreenshots({privateGuide:Boolean(privateGuide),studentName:pilot.studentPersona});
  const server = createServer((req, res) => { void handle(req, res); });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = 'http://127.0.0.1:'+server.address().port;
  const lesson09TeacherGuide = privateGuide ?? {
    title:'Lesson 09 | Teacher guide', lessonMinutes:60, homeworkMinutes:30,
    sections:[
      {heading:'Classroom plan',body:'SYNTHETIC_PRIVATE_TIMING_09'},
      {heading:'Class reference answers',body:'SYNTHETIC_PRIVATE_ANSWER_KEY_09'},
      {heading:'Assessment',body:'SYNTHETIC_PRIVATE_MARKING_09'},
    ],
  };
  const guideReads = [];
  let pauseGuideRead;
  const sessions = new Map();
  // Rendering six workspaces plus the fake microphone workflow can exceed
  // five minutes on a shared runner. Revocation and expiry are exercised below.
  const sessionLifetime = 900_000;
  const tokens = Object.fromEntries(Object.entries(actors).map(([name, template]) => {
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, {name, scope: {...template, sessionId: academyRecordId(), expiresAt: Date.now()+sessionLifetime}});
    return [name, token];
  }));
  const options = {origin, appPool, binderPool, suggestFeedback, withStudentFeedback:true,mediaStore,
    async resolveLesson09TeacherGuide(scope) {
      guideReads.push(scope);
      if (scope.classId!==refs.classId || scope.courseVersionId!==refs.courseVersionId) return undefined;
      await pauseGuideRead?.();
      return {...lesson09TeacherGuide,sourceRevision:'SYNTHETIC_PRIVATE_PROVIDER_METADATA'};
    },
    withLearningReports:true,withMistakeReview:true,
    resolveBoundSession: async identity => {
      const bound = sessions.get(identity.sessionHash);
      return bound?.name === identity.customerId ? bound.scope : null;
    }};
  const auth = {origin, recordAccess: async () => {}, async verifySession(request) {
    const token = tokenOf(request.headers.get('cookie'));
    const bound = sessions.get(token);
    return bound ? {id:bound.name,username:bound.name,token_hash:token,
      created_at:bound.scope.expiresAt-sessionLifetime,valid_until:bound.scope.expiresAt} : null;
  }};
  const tokenOf = cookie => /^academy_fixture=([\w-]+)$/.exec(cookie ?? '')?.[1];
  let settings;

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
      const result = req.url === '/api/family-learning' ? await handleFamilyLearningPilot(request,settings,'development') :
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

  async function readGuardian(actor,expected=200) {
    const response = await fetch(origin+'/api/family-learning',{headers:{cookie:'academy_fixture='+tokens[actor]}});
    assert.equal(response.status,expected,actor+' family learning');
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    return response.json();
  }

  try {
    const bindingOptions={...options,auth,mode:'development'};
    await assert.rejects(createPrivateAcademyTeachingBindings({...bindingOptions,mode:'production'}),
      /ACADEMY_RUNTIME_DEVELOPMENT_REQUIRED/);
    await assert.rejects(createPrivateAcademyTeachingBindings({...bindingOptions,auth:{...auth,origin:'http://127.0.0.1:1'}}),
      /ACADEMY_RUNTIME_CORE_SESSION_REQUIRED/);
    await assert.rejects(createPrivateAcademyTeachingBindings({...bindingOptions,appPool:binderPool}),
      /ACADEMY_RUNTIME_APP_ROLE_INVALID/);
    await assert.rejects(createPrivateAcademyTeachingBindings({...bindingOptions,binderPool:appPool}),
      /ACADEMY_RUNTIME_BINDER_ROLE_INVALID/);
    const writeFunctions=[
      'academy.change_learning_report(text, text, uuid, uuid, uuid, text, text, uuid)',
      'academy.submit_askwise_attempt_media(uuid, uuid, uuid, uuid, text, text, text, integer, uuid)',
      'learning.complete_online_pilot_slot(uuid, uuid, text, text)',
      'learning.create_online_pilot_slot(uuid, uuid, timestamp with time zone, text, text, uuid, uuid, uuid, uuid, text, integer)',
    ];
    const missing = app => ({message:'ACADEMY_RUNTIME_CANONICAL_FEATURES_MISSING',cause:{app,binder:[]}});
    await withRevokedAppExecute(writeFunctions,async()=>{
      await assert.rejects(createPrivateAcademyTeachingBindings(bindingOptions),missing(writeFunctions));
      await assert.rejects(createPrivateAcademyTeachingBindings({...bindingOptions,suggestFeedback:undefined}),missing(writeFunctions));
    });
    const missingSuggestion=['academy.append_askwise_teacher_suggestion(uuid, uuid, uuid, text, jsonb, text)'];
    await withRevokedAppExecute(missingSuggestion,async()=>{
      await assert.rejects(createPrivateAcademyTeachingBindings(bindingOptions),missing(missingSuggestion));
      await createPrivateAcademyTeachingBindings({...bindingOptions,suggestFeedback:undefined});
    });
    settings=await createPrivateAcademyTeachingBindings(bindingOptions);
    assert.equal((await handleAcademyPilot(new Request(origin+'/api/academy/teacher/workspace'),settings,'production')).status,404);
    assert.equal((await handleFamilyLearningPilot(new Request(origin+'/api/family-learning'),settings,'production')).status,404);
    console.log('PASS private teaching startup: shared Academy/Family bindings, separate app/binder roles and closed production routes');
    console.log('PASS private teaching startup requires enabled write functions, reports missing signatures and keeps ASKWISE optional');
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
    assert.equal(initialWorkspace.mistakeReviewEnabled,true);
    assert.deepEqual(initialWorkspace.roster.map(item => item.enrollmentId),[refs.enrollmentId,refs.otherEnrollmentId]);
    const [target] = initialWorkspace.roster;
    assert.equal(target.studentName,pilot.studentPersona);
    assert.equal(target.classId,refs.classId);
    assert.equal(target.enrollmentId,refs.enrollmentId);
    assert.equal(target.courseVersionId,refs.courseVersionId);
    assert.equal(target.schedulingCandidate,true);
    assert.deepEqual(initialWorkspace.work,[]);
    const guidePath = '/teacher/lesson-guides?'+new URLSearchParams({
      classId: refs.classId, enrollmentId: refs.enrollmentId,
    });
    const teacherGuideResponse = await call('teacher',guidePath,200);
    const teacherGuide = teacherGuideResponse?.guide;
    assert(teacherGuide && typeof teacherGuide === 'object');
    assert.equal(teacherGuide.title,'Lesson 09 | Teacher guide');
    assert.equal(teacherGuide.lessonMinutes,60);
    assert.equal(teacherGuide.homeworkMinutes,30);
    assert(Array.isArray(teacherGuide.sections) && teacherGuide.sections.length > 0);
    assert(teacherGuide.sections.every(section => typeof section.heading === 'string' &&
      typeof section.body === 'string' && section.body.length > 0));
    assert(teacherGuide.sections.every((section,index)=>section.heading===lesson09TeacherGuide.sections[index]?.heading &&
      section.body===lesson09TeacherGuide.sections[index]?.body) && teacherGuide.sections.length===lesson09TeacherGuide.sections.length);
    assert.deepEqual(guideReads,[{classId:refs.classId,courseVersionId:refs.courseVersionId}]);
    assert(!Object.hasOwn(teacherGuide,'sourceRevision'));
    const assertV1ProjectionOmitsTeacherGuide = (projection, label) => {
      const serialized = JSON.stringify(projection);
      for (const marker of [lesson09TeacherGuide.title,...lesson09TeacherGuide.sections.map(section=>section.body),
        'SYNTHETIC_PRIVATE_PROVIDER_METADATA']) {
        assert(!serialized.includes(JSON.stringify(marker).slice(1,-1)),label+' contains private guide content');
      }
      for (const key of ['guide','lessonMinutes','homeworkMinutes','answerKey','authorNotes']) {
        assert(!serialized.includes('"'+key+'"'),label+' contains private guide field '+key);
      }
      const withoutPublicPlan = JSON.stringify(projection,(key,value)=>key==='lessonPlan' ? undefined : value);
      assert(!withoutPublicPlan.includes('"sections"'),label+' contains sections outside its public lesson plan');
    };
    await call('student',guidePath,403);
    await call('guardian',guidePath,403);
    await call('otherTeacher',guidePath,403);
    const scopedIdentity={customerId:'teacher',sessionHash:tokens.teacher};
    async function requestGuideFrom(binding) {
      return createAcademyPilotProvider({...options,resolveLesson09TeacherGuide:undefined,...binding})
        .handle(new Request(origin+'/api/academy'+guidePath),scopedIdentity);
    }
    const legacyGuide=await requestGuideFrom({lesson09TeacherGuide});
    assert.equal(legacyGuide.status,200);
    assert(JSON.stringify((await legacyGuide.json()).guide)===JSON.stringify(teacherGuide));
    for (const binding of [{},{resolveLesson09TeacherGuide:async()=>({invalid:true})},
      {resolveLesson09TeacherGuide:async()=>{throw new Error('SYNTHETIC_PRIVATE_SOURCE_FAILURE');}}]) {
      const unavailable=await requestGuideFrom(binding);
      assert.equal(unavailable.status,503);
      assert.deepEqual(await unavailable.json(),{error:'ACADEMY_LESSON_GUIDE_UNAVAILABLE'});
    }
    await call('teacher','/teacher/lesson-guides?'+new URLSearchParams({
      classId: refs.classId, enrollmentId: refs.otherEnrollmentId,
    }),403);
    await call('teacher','/teacher/lesson-guides?'+new URLSearchParams({
      classId: refs.otherClassId, enrollmentId: refs.enrollmentId,
    }),403);
    assert.equal(guideReads.length,1,'denied requests must not reach the private source');
    await call('teacher','/teacher/lesson-guides?'+new URLSearchParams({
      classId:refs.otherClassId,enrollmentId:refs.otherEnrollmentId,
    }),503);
    await call('guardian','/teacher/workspace',403);
    await call('student','/teacher/workspace',403);
    assert.deepEqual(await call('otherTeacher','/teacher/workspace',200),{mistakeReviewEnabled:true,roster:[],work:[]});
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
    const courseTitle='Year 8 Admissions Preparation';
    const studentLesson=studentCalendar.lessons.find(lesson => lesson.id===slot.id);
    assert.equal(studentLesson?.courseTitle,courseTitle);
    assert.equal(studentLesson.timezone,'Asia/Hong_Kong');
    assert.deepEqual(Object.keys(studentLesson).sort(),['courseTitle','endsAt','id','startsAt','timezone']);
    assert(!JSON.stringify(studentCalendar).includes(meetingUrl));
    assert.deepEqual((await call('otherStudent','/lessons/student-calendar?'+calendar,200)).lessons,[]);
    const join = await call('student','/lessons/join?id='+slot.id,200);
    assert.equal(join.joinUrl,meetingUrl);
    await call('guardian','/lessons/join?id='+slot.id,403);
    const parentRead = (snapshot,assigned,submitted,reviewed) => assertGuardianRead(snapshot,{
      ref:refs.studentRef,progress:{assigned,submitted,reviewed},attendance:'LATE',meetingUrl,
    });
    assert.deepEqual(parentRead(await readGuardian('guardian'),0,0,0).courses,[],
      'the class history and published recap are available before any ASKWISE assignment');
    await readGuardian('student',403);
    await readGuardian('teacher',403);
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
    const assignedView = parentRead(await readGuardian('guardian'),1,0,0);
    assert.deepEqual(assignedView.courses.map(course=>[course.practiceTitle,course.status]),[['Ratio and units','ASSIGNED']]);
    const otherView = assertGuardianRead(await readGuardian('otherGuardian'),{
      ref:refs.otherStudentRef,progress:{assigned:1,submitted:0,reviewed:0},attendance:'ABSENT',meetingUrl,
    });
    assert.equal(otherView.courses[0]?.status,'ASSIGNED');
    const studentList = await call('student','/assignments',200);
    const initialAssignment = studentList.assignments.find(item => item.id === assignment.assignmentId);
    assert.equal(initialAssignment?.question,task.prompt);
    assert.equal(initialAssignment.latestAttemptId,null);
    assertV1ProjectionOmitsTeacherGuide(studentList,'student V1 assignment projection');
    assert(!Object.hasOwn(initialAssignment,'lessonPlan'));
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
    const submittedView = parentRead(await readGuardian('guardian'),1,1,0);
    assert.equal(submittedView.courses[0]?.status,'SUBMITTED');
    assert(!JSON.stringify(submittedView).includes(request.answer.response));
    const pending = await call('teacher','/teacher/workspace',200);
    assert.deepEqual(pending.work.map(item => item.attemptId),[attempt.attemptId]);
    assert(!JSON.stringify(pending).includes(request.answer.response));
    assert.deepEqual(await call('otherTeacher','/teacher/workspace',200),{mistakeReviewEnabled:true,roster:[],work:[]});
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
    const privateDraft = parentRead(await readGuardian('guardian'),2,2,0);
    assert.equal(privateDraft.courses.find(course=>course.practiceTitle==='Ratio and units')?.status,'SUBMITTED');
    assert(!JSON.stringify(privateDraft).includes(summary));
    await call('teacher','/reviews/publish',201,{reviewId:review.reviewId,requestId:academyRecordId()});
    const afterPublication = await call('teacher','/teacher/workspace',200);
    assert.deepEqual(afterPublication.work.map(item => item.attemptId),[recognized.attemptId]);
    const official = await call('guardian',summaryRoute,200);
    assert.equal(official.summary,summary);
    assert(!JSON.stringify(official).includes(request.answer.response));
    assert(!Object.hasOwn(official,'suggestion'));
    await call('otherStudent',summaryRoute,403);
    const familyProjection = await readGuardian('guardian');
    assert.equal(parentRead(familyProjection,2,2,1).courses[0]?.status,'REVIEWED');
    assertV1ProjectionOmitsTeacherGuide(familyProjection,'Family V1 projection');
    assert.equal(familyProjection.students[0]?.courses[0]?.feedback?.summary,summary);
    assert(!JSON.stringify(familyProjection).includes(request.answer.response));
    await call('otherGuardian',summaryRoute,403);
    console.log('PASS Family OS reads attendance corrections, published recaps and reports before ASKWISE, and tracks assigned/submitted/reviewed states');
    const browserEvidence = await screenshots?.capture({origin,tokens,slotId:slot.id,startsAt:slot.startsAt ?? startsAt,
      courseTitle,summary,attemptId:recognized.attemptId});
    if (screenshots) {
      assert(typeof browserEvidence?.browserAttemptId === 'string');
      console.log('PASS browser student agenda: course timezone, independent date-range filters, and existing join authorization on desktop and mobile');
    }
    // Both real reusable prompts, with synthetic submissions and teacher-only review notes.
    // Run on both PG versions; in the browser-enabled run, also render the saved prompts.
    const lesson09Reviews = [];
    const mistakesPath='/assignments/mistake-review';
    const readMistakes=async (actor='student')=>(await call(actor,mistakesPath,200)).items;
    for (const actor of ['teacher','guardian','otherGuardian']) await call(actor,mistakesPath,403);
    await call('student',mistakesPath+'?assignmentId='+academyRecordId(),400);
    const disabledProvider=createAcademyPilotProvider({...options,withMistakeReview:false});
    const disabledMistakes=await disabledProvider.handle(new Request(origin+'/api/academy'+mistakesPath),
      {customerId:'student',sessionHash:tokens.student});
    assert.equal(disabledMistakes.status,404);
    let homework;
    const classroomPlans = [];
    for (const preset of lesson09) {
      const versionId = academyRecordId();
      const exercise = {exerciseId:academyRecordId(),versionId,courseVersionId:refs.courseVersionId,
        key:preset.key,title:preset.title,version:1,prompt:preset.question,
        rubric:{kind:'teacher-review'},lessonPlan:preset.lessonPlan};
      const privateNote = 'SYNTHETIC_TEACHER_ONLY_REVIEW_NOTE_'+preset.key;
      const [firstSection,...remainingSections] = preset.lessonPlan.sections;
      await call('teacher','/exercises/create',400,{...exercise,lessonPlan:{...preset.lessonPlan,
        sections:[{...firstSection,body:'This private material is outside the published question.'},...remainingSections]}});
      await call('teacher','/exercises/create',400,{...exercise,lessonPlan:{...preset.lessonPlan,
        sections:[{...firstSection,answerKey:'PRIVATE_CLASSROOM_ANSWER'},...remainingSections]}});
      if (screenshots) {
        // The real teacher component loads this exact shared template, then saves,
        // reviews and publishes it. Use the IDs returned by its HTTP responses.
        const published = await screenshots.publishLesson09({origin,tokens,preset,privateNote});
        exercise.versionId = published.versionId;
        exercise.exerciseId = published.exerciseId;
        exercise.assignmentId = published.assignmentId;
      } else {
        await call('teacher','/exercises/create',201,exercise);
        assert(!(await call('student','/assignments',200)).assignments.some(item=>item.versionId===versionId));
        await call('teacher','/exercises/review',201,{versionId,requestId:academyRecordId(),note:privateNote});
        const published = await call('teacher','/assignments/publish',201,{
          versionId,classId:refs.classId,enrollmentId:refs.enrollmentId,requestId:academyRecordId(),
        });
        exercise.assignmentId = published.assignmentId;
      }
      const list = await call('student','/assignments',200);
      assert.equal(list.studentFeedbackEnabled,true);
      assert.equal(list.mistakeReviewEnabled,true);
      assert.equal(list.mediaSubmissionEnabled,true);
      const visible = list.assignments.find(item=>item.id===exercise.assignmentId);
      assert.equal(visible?.question,preset.question);
      assert.equal(visible?.title,preset.title);
      assert.equal(visible?.versionId,exercise.versionId);
      assert.deepEqual(visible.lessonPlan,preset.lessonPlan);
      assert.equal(visible.lessonPlan.sections.reduce((sum,section)=>sum+section.minutes,0),
        preset.key.includes('-class-') ? 60 : 30);
      classroomPlans.push({versionId:exercise.versionId,lessonPlan:preset.lessonPlan});
      const teacherDrafts = await call('teacher','/teacher/exercises?courseVersionId='+refs.courseVersionId,200);
      assert.deepEqual(teacherDrafts.exercises.find(item=>item.versionId===exercise.versionId)?.lessonPlan,preset.lessonPlan);
      assert(!JSON.stringify(list).includes(privateNote));
      assert(!Object.hasOwn(visible,'rubric'));
      assertV1ProjectionOmitsTeacherGuide(list,'Lesson 09 assignment projection');
      const foreign = await call('otherStudent','/assignments',200);
      assert(!foreign.assignments.some(item=>item.id===exercise.assignmentId));
      const feedbackPath = '/assignments/feedback?'+new URLSearchParams({assignmentId:exercise.assignmentId});
      assert.deepEqual(await call('student',feedbackPath,200),{feedback:[]});
      for (const actor of ['otherStudent','teacher','guardian']) await call(actor,feedbackPath,403);
      const raw = 'SYNTHETIC_RESPONSE_'+preset.key+': I tried a new strategy and showed my working.';
      const submission = {assignmentId:exercise.assignmentId,versionId:exercise.versionId,
        requestId:academyRecordId(),previousAttemptId:null,answer:{response:raw}};
      await call('otherStudent','/assignments/submit',403,submission);
      await call('student','/assignments/submit',409,{...submission,versionId:academyRecordId()});
      const browserSubmission = screenshots
        ? await screenshots.submitLesson09({origin,tokens,preset,assignmentId:exercise.assignmentId,versionId:exercise.versionId,raw})
        : null;
      const result = browserSubmission?.attempt ?? await call('student','/assignments/submit',201,submission);
      const acceptedSubmission = browserSubmission?.request ?? submission;
      assert.deepEqual(acceptedSubmission,{...submission,requestId:acceptedSubmission.requestId});
      assert.equal((await call('student','/assignments/submit',200,acceptedSubmission)).attemptId,result.attemptId);
      await call('otherTeacher','/attempts/detail?attemptId='+result.attemptId,403);
      const detail = await call('teacher','/attempts/detail?attemptId='+result.attemptId,200);
      assert.equal(detail.answer.response,raw);
      const suggestion = await call('teacher','/attempts/suggest',201,{attemptId:result.attemptId,requestId:academyRecordId()});
      assert.equal(suggestion.suggestion.source,'TEACHER_ONLY');
      assert.equal(suggestion.suggestion.publishable,false);
      const summary = 'Synthetic teacher feedback for '+preset.key+': explain one reason and show working.';
      const mistakeReason = 'Synthetic confirmed misconception for '+preset.key+': compared absolute values instead of parts of a whole.';
      const draftInput={attemptId:result.attemptId,versionId:exercise.versionId,requestId:academyRecordId(),
        decision:'NEEDS_REVISION',summary,mistakeReason};
      await call('teacher','/attempts/review',400,{...draftInput,decision:'CORRECT'});
      await call('teacher','/attempts/review',400,{...draftInput,mistakeReason:'x'.repeat(501)});
      await call('guardian','/attempts/review',403,draftInput);
      let draftVerified = false;
      const verifyBeforePublication = async reviewId => {
        await call('guardian','/reviews/summary?reviewId='+reviewId,403);
        assert.deepEqual(await call('student',feedbackPath,200),{feedback:[]});
        assert(!(await readMistakes()).some(item=>item.assignmentId===exercise.assignmentId));
        draftVerified = true;
      };
      let review;
      if (screenshots) {
        const browserReview = await screenshots.reviewLesson09({origin,tokens,preset,attemptId:result.attemptId,
          versionId:exercise.versionId,raw,summary,mistakeReason,verifyBeforePublication});
        review = browserReview.review;
        assert.equal(browserReview.publication.reviewId,review.reviewId);
      } else {
        review = await call('teacher','/attempts/review',201,draftInput);
        assert.equal((await call('teacher','/attempts/review',200,draftInput)).reviewId,review.reviewId);
        await call('teacher','/attempts/review',409,{...draftInput,mistakeReason:'Different confirmed cause.'});
        await verifyBeforePublication(review.reviewId);
        await call('teacher','/reviews/publish',201,{reviewId:review.reviewId,requestId:academyRecordId()});
      }
      assert(draftVerified,'guardian must be denied before official release');
      const reviewPath = '/reviews/summary?reviewId='+review.reviewId;
      const guardianReview = await call('guardian',reviewPath,200);
      assert.equal(guardianReview.summary,summary);
      assert(!JSON.stringify(guardianReview).includes(raw));
      assert(!JSON.stringify(guardianReview).includes(privateNote));
      assert(!JSON.stringify(guardianReview).includes(mistakeReason));
      assert(!JSON.stringify(await readGuardian('guardian')).includes(mistakeReason));
      assertV1ProjectionOmitsTeacherGuide(guardianReview,'Lesson 09 guardian review');
      assert.equal((await call('student',reviewPath,200)).summary,summary);
      await call('otherStudent',reviewPath,403);
      const studentFeedback = await call('student',feedbackPath,200);
      assert.equal(studentFeedback.feedback.length,1);
      const [feedback] = studentFeedback.feedback;
      assert(Number.isFinite(Date.parse(feedback.publishedAt)));
      assert.deepEqual(feedback,{attemptId:result.attemptId,decision:'NEEDS_REVISION',summary,mistakeReason,publishedAt:feedback.publishedAt});
      const mistakes=await readMistakes();
      const queueEntry=mistakes.find(item=>item.assignmentId===exercise.assignmentId);
      assert.deepEqual(queueEntry,{assignmentId:exercise.assignmentId,title:preset.title,version:1,
        attemptId:result.attemptId,decision:'NEEDS_REVISION',summary,mistakeReason,publishedAt:feedback.publishedAt});
      assert(!JSON.stringify(mistakes).includes(raw));
      assertV1ProjectionOmitsTeacherGuide(mistakes,'student mistake review');
      assert(!(await readMistakes('otherStudent')).some(item=>item.assignmentId===exercise.assignmentId));
      assertV1ProjectionOmitsTeacherGuide(studentFeedback,'Lesson 09 student feedback');
      if (screenshots) await screenshots.captureGuardianLesson09({origin,tokens,preset,summary,guardianFixture});
      lesson09Reviews.push({reviewId:review.reviewId,attemptId:result.attemptId,assignmentId:exercise.assignmentId,
        versionId:exercise.versionId,summary,mistakeReason,reviewPath,feedbackPath});
      if (preset.key.includes('-homework-')) {
        homework = {assignmentId:exercise.assignmentId,versionId:exercise.versionId,preset};
      }
    }
    assert.equal(lesson09Reviews.length,2);
    const [classReview,homeworkReview]=lesson09Reviews;
    const correction='Synthetic revision: use equal parts of the same whole and explain each calculation.';
    let correctedAttempt;
    if (screenshots) {
      correctedAttempt=await screenshots.captureLesson09({origin,tokens,presets:lesson09,reviews:lesson09Reviews,correction,teacherGuide});
      console.log('PASS Lesson 09 browser: learning goals, segment navigation and retained answers, both exercises submitted at 390px, teacher publication and scoped feedback');
    }
    correctedAttempt??=await call('student','/assignments/submit',201,{assignmentId:classReview.assignmentId,
      versionId:classReview.versionId,requestId:academyRecordId(),previousAttemptId:classReview.attemptId,
      answer:{response:correction}});
    assert.equal(correctedAttempt.assignmentId,classReview.assignmentId);
    assert.equal(correctedAttempt.versionId,classReview.versionId);
    assert.notEqual(correctedAttempt.attemptId,classReview.attemptId);
    const corrected=await call('teacher','/attempts/review',201,{attemptId:correctedAttempt.attemptId,
      versionId:classReview.versionId,requestId:academyRecordId(),decision:'CORRECT',summary:'Synthetic revision confirmed correct.'});
    const mistakeForClass = async()=> (await readMistakes()).find(item=>item.assignmentId===classReview.assignmentId);
    assert.equal((await mistakeForClass())?.attemptId,classReview.attemptId);
    await call('teacher','/reviews/publish',201,{reviewId:corrected.reviewId,requestId:academyRecordId()});
    assert.equal(await mistakeForClass(),undefined);
    const lateReview=await call('teacher','/attempts/review',201,{attemptId:classReview.attemptId,
      versionId:classReview.versionId,requestId:academyRecordId(),decision:'INCORRECT',summary:'Synthetic amendment to older feedback.',
      mistakeReason:classReview.mistakeReason});
    await call('teacher','/reviews/publish',201,{reviewId:lateReview.reviewId,requestId:academyRecordId()});
    assert.equal(await mistakeForClass(),undefined);
    assert.equal((await readMistakes()).find(item=>item.assignmentId===homeworkReview.assignmentId)?.attemptId,homeworkReview.attemptId);
    console.log('PASS mistake review: scoped official reasons, idempotent draft, same-version retry and published correction clears only its question');
    console.log('PASS both Lesson 09 templates: scoped publication, exact multiline prompt, submission, teacher-only review, guardian publication');
    const exerciseScores=await verifyExerciseVersions({call,refs,async readFamily() {
      const response=await fetch(origin+'/api/family-learning',{headers:{cookie:'academy_fixture='+tokens.guardian}});
      assert.equal(response.status,200);
      return response.json();
    }});
    const year8Practice=await verifyYear8Practice({call,refs,pilot,readGuardian,
      submitInBrowser:screenshots ? item=>screenshots.submitYear8Practice({origin,tokens,...item}) : undefined});
    assert(homework);
    const media = await verifyLessonMedia({origin,tokens,call,homework,screenshots,failNextMediaPut});
    settings=await createPrivateAcademyTeachingBindings({...bindingOptions,suggestFeedback:undefined});
    await call('teacher','/teacher/workspace',200);
    assert.deepEqual(await call('teacher','/attempts/suggest',503,{
      attemptId:attempt.attemptId,requestId:academyRecordId(),
    }),{error:'ASKWISE_FEEDBACK_UNAVAILABLE'});

    const offlineStart=Date.parse(startsAt)+4*60*60_000;
    const offlineStartsAt=new Date(offlineStart).toISOString();
    const longStartsAt=new Date(offlineStart+2*60*60_000).toISOString();
    await call('teacher','/lessons/availability',200,{
      from:offlineStartsAt,until:new Date(offlineStart+4*60*60_000).toISOString(),
    });
    const offlineLesson={classId:refs.classId,startsAt:offlineStartsAt,timezone:lessonInput.timezone,meetingUrl};
    const {id:offlineSlotId}=await call('teacher','/lessons/create',201,offlineLesson);
    const {id:longSlotId}=await call('teacher','/lessons/create',201,{
      ...offlineLesson,startsAt:longStartsAt,durationMinutes:90,
    });
    const offlineCalendar=(await call('teacher','/lessons/calendar?'+calendar,200)).lessons;
    const longLesson=offlineCalendar.find(lesson=>lesson.id===longSlotId);
    assert.equal(Date.parse(longLesson?.endsAt)-Date.parse(longLesson?.startsAt),90*60_000);
    await call('teacher','/lessons/cancel',200,{id:longSlotId});

    const familyLessonAt=(snapshot,start)=>snapshot.students.find(student=>student.ref===refs.studentRef)
      ?.academyCourses.find(course=>course.title===courseTitle)
      ?.lessons.find(lesson=>Date.parse(lesson.startsAt)===start);
    const scheduledOffline=familyLessonAt(await readGuardian('guardian'),offlineStart);
    assert.equal(scheduledOffline?.status,'SCHEDULED');
    assert.equal(scheduledOffline.attendance,null);
    assert.equal(Date.parse(scheduledOffline.endsAt)-offlineStart,60*60_000);
    assert.equal(scheduledOffline.summary,undefined);

    const attendance={id:offlineSlotId,attendance:'PRESENT'};
    await call('teacher','/lessons/complete',409,attendance);
    const elapsedStart=await elapseLesson(offlineSlotId);
    await call('student','/lessons/complete',403,attendance);
    assert.deepEqual(await call('teacher','/lessons/complete',200,attendance),{ok:true});
    await call('teacher','/lessons/complete',409,attendance);
    const authoredReports = await verifyLearningReports({call,readGuardian,refs,completedSlot:offlineSlotId,
      readCardLesson:snapshot=>familyLessonAt(snapshot,elapsedStart),revokeReviewer,allowReviewerConsent,
      submitInBrowser:screenshots ? stage=>screenshots.changeLearningReport({origin,tokens,record:stage,actor:'teacher'}) : undefined,
      publishInBrowser:screenshots ? ({stage})=>screenshots.changeLearningReport({origin,tokens,record:stage,actor:'reviewer'}) : undefined});
    console.log('PASS ASKWISE unavailable: default 60 and explicit 90-minute scheduling, attendance, recap publication and scoped Family OS read');
    const entered = Promise.withResolvers();
    const resume = Promise.withResolvers();
    pauseGuideRead=()=>{entered.resolve();return resume.promise;};
    const revokingGuide = call('teacher',guidePath,403);
    try {
      await Promise.race([entered.promise,revokingGuide]);
      await revokeTeacher();
    } finally {
      resume.resolve();
      pauseGuideRead=undefined;
    }
    const duringRevocation = await revokingGuide;
    assert.deepEqual(duringRevocation,{error:'ASSIGNMENT_ACCESS_DENIED'});
    console.log('PASS private Lesson 09 guide: scoped source, legacy value, failure closure and roster revocation during lookup');
    await media.checkRevokedTeacher();
    await call('teacher',guidePath,403);
    await call('student','/lessons/join?id='+slot.id,403);
    assert.deepEqual((await call('student','/lessons/student-calendar?'+calendar,200)).lessons,[]);
    await call('teacher','/attempts/detail?attemptId='+attempt.attemptId,403);
    const afterRevocation = await call('teacher','/teacher/workspace',200);
    assert.deepEqual(afterRevocation.roster.map(item => item.enrollmentId),[refs.otherEnrollmentId]);
    assert.deepEqual(afterRevocation.work,[]);
    console.log('PASS teacher roster and latest unpublished queue, scoped before and after assignment revocation');
    await revokeGuardian();
    for (const {reviewPath} of lesson09Reviews) await call('guardian',reviewPath,403);
    for (const {reviewPath} of year8Practice) await call('guardian',reviewPath,403);
    await call('guardian',summaryRoute,403);
    const revokedProjection = await fetch(origin+'/api/family-learning',{
      headers:{cookie:'academy_fixture='+tokens.guardian},
    });
    assert.equal(revokedProjection.status,403);
    assert(!(await revokedProjection.text()).includes(summary));
    sessions.delete(tokens.guardian);
    await call('guardian',summaryRoute,401);
    await dropStudentClass();
    assert.deepEqual(await readMistakes(),[]);
    const droppedAssignments = await call('student','/assignments',200);
    assert(!droppedAssignments.assignments.some(item=>classroomPlans.some(plan=>plan.versionId===item.versionId)));
    assert(!droppedAssignments.assignments.some(item=>year8Practice.some(practice=>practice.versionId===item.versionId)));
    for (const {reviewPath} of year8Practice) await call('student',reviewPath,403);
    console.log('PASS version-bound public lesson objectives and sections, original worksheet, nested privacy and dropped enrollment');
    await media.checkDroppedStudent();
    for (const {feedbackPath,reviewPath} of lesson09Reviews) {
      await call('student',feedbackPath,403);
      await call('student',reviewPath,403);
    }
    sessions.delete(tokens.student);
    await call('student',lesson09Reviews[0].feedbackPath,401);
    await call('student',mistakesPath,401);
    await dropOtherClass();
    assert.deepEqual(await readGuardian('otherGuardian'),{role:'PARENT',students:[]});
    console.log('PASS Guardian class history and progress respect cross-family isolation, live consent and dropped enrollment');
    console.log('PASS scoped student feedback excludes drafts, preserves both Lesson 09 summaries and denies dropped enrollment and expired session');
    console.log('PASS synthetic Academy HTTP versioned submission, replay, conflicts, official feedback and revoked guardian session');
    return {attemptId: attempt.attemptId,retryAttemptId:retry.attemptId,reviewId: review.reviewId,slotId: slot.id,
      suggestionId: proposal.suggestionId, hintAssignmentId:hinted.assignmentId,
      teacherGuide,homeworkVersionId:homework.versionId,
      browserAttemptId:browserEvidence?.browserAttemptId,
      exerciseScores,
      year8Practice,
      authoredReports,
      offlineSlotId,
      classroomPlans,
      lesson09PublishedFeedback:lesson09Reviews.map(({reviewId,attemptId,summary,mistakeReason}) =>
        ({reviewId,attemptId,summary,mistakeReason})),
      correctedReview:{reviewId:corrected.reviewId,attemptId:correctedAttempt.attemptId,versionId:classReview.versionId},
      mediaEvidence:media.evidence};
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
