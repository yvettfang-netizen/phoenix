import assert from 'node:assert/strict';
import {academyRecordId as id} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';

const practiceCases = [
  {code:'READ-WHY-HOW-EVIDENCE',title:'Reading: explain with evidence',mobile:true,
    answer:'Lina waited for the thermometer to adjust to the shade.\n\nHer note that the reading was “four degrees lower” supports the comparison.'},
  {code:'WRITE-REVISION',title:'Writing: revise tense and clarity',mobile:true,
    answer:'Yesterday Mia and Ben started a science poster. Ben found two pictures, and Mia added a title.\n\nI used past tense throughout and named each person to clarify who did what.'},
  {code:'REASON-VERBAL',title:'Reasoning practice: verbal relationships',
    answer:'A pin. It holds the sheet on the board, just as a hinge allows a door to turn.'},
  {code:'REASON-QUANTITATIVE',title:'Reasoning practice: number patterns',
    answer:'24. Start at 3, add 2 to get 5, and double to get 10. Add 2 to get 12, then double to get 24.'},
  {code:'REASON-NONVERBAL',title:'Reasoning practice: shape patterns',mobile:true,
    answer:'▲○ comes next because the same two shapes swap their positions every time.'},
  {code:'REASON-SPATIAL',title:'Reasoning practice: spatial rotation',
    answer:'The star moves to the top right and the dot moves to the top left.'},
];

export async function verifyYear8Practice({call,refs,pilot,readGuardian,submitInBrowser}) {
  const results=[];
  for (const {code,title,mobile,answer} of practiceCases) {
    const exercise=pilot.exercises.find(item=>item.code===code);
    assert(exercise,`Missing synthetic practice ${code}`);
    const prompt=code.startsWith('REASON-') ? `${exercise.prompt}\n\n${pilot.assessmentLimitation}` : exercise.prompt;
    const rubric={kind:'teacher-review',criteria:exercise.reviewNotes};
    const versionId=id();
    const draft={exerciseId:id(),versionId,courseVersionId:refs.courseVersionId,key:code,version:1,title,prompt,rubric};
    await call('teacher','/exercises/create',201,draft);
    await call('teacher','/exercises/review',201,{versionId,requestId:id(),note:exercise.reviewNotes});
    const {assignmentId}=await call('teacher','/assignments/publish',201,{versionId,classId:refs.classId,
      enrollmentId:refs.enrollmentId,requestId:id()});
    const listed=(await call('student','/assignments',200)).assignments.find(item=>item.id===assignmentId);
    assert.equal(listed.question,prompt);
    assert.equal(listed.versionId,versionId);
    assert(!JSON.stringify(listed).includes(exercise.reviewNotes));
    assert(!Object.hasOwn(listed,'rubric'));

    const submission={assignmentId,versionId,requestId:id(),previousAttemptId:null,answer:{response:answer}};
    await call('otherStudent','/assignments/submit',403,submission);
    const browser=Boolean(mobile && submitInBrowser);
    const recorded=browser ? await submitInBrowser({code,title,prompt,submission,criteria:rubric.criteria}) :
      {submission,attempt:await call('student','/assignments/submit',201,submission)};
    assert.deepEqual(recorded.submission,{...submission,requestId:recorded.submission.requestId});
    const {attemptId}=recorded.attempt;
    assert.equal((await call('student','/assignments/submit',200,recorded.submission)).attemptId,attemptId);
    const detail='/attempts/detail?attemptId='+attemptId;
    const teacher=await call('teacher',detail,200);
    assert.equal(teacher.versionId,versionId);
    assert.deepEqual(teacher.answer,{response:answer});
    assert.deepEqual(teacher.rubric,rubric);
    for (const actor of ['student','guardian','otherTeacher']) await call(actor,detail,403);

    const summary=`Synthetic teacher observation for ${code}: reasoning reviewed.`;
    const {reviewId}=await call('teacher','/attempts/review',201,{attemptId,versionId,requestId:id(),decision:'CORRECT',summary});
    const reviewPath='/reviews/summary?reviewId='+reviewId;
    const feedbackPath='/assignments/feedback?assignmentId='+assignmentId;
    assert.deepEqual(await call('student',feedbackPath,200),{feedback:[]});
    await call('guardian',reviewPath,403);
    await call('teacher','/reviews/publish',201,{reviewId,requestId:id()});
    const [feedback]=(await call('student',feedbackPath,200)).feedback;
    assert.equal(feedback.attemptId,attemptId);
    assert.equal(feedback.summary,summary);
    const family=await call('guardian',reviewPath,200);
    assert.equal(family.summary,summary);
    for (const response of [feedback,family]) {
      assert.equal(response.score,undefined);
      assert(!Object.hasOwn(response,'rubric'));
      assert(!JSON.stringify(response).includes(rubric.criteria));
      assert(!JSON.stringify(response).includes(JSON.stringify(answer).slice(1,-1)));
    }
    await call('otherGuardian',reviewPath,403);
    results.push({code,attemptId,assignmentId,versionId,reviewId,reviewPath,summary,browser});
  }
  const family=JSON.stringify(await readGuardian('guardian'));
  for (const result of results) assert(family.includes(result.summary),`Family learning is missing ${result.code}`);
  for (const {code,answer} of practiceCases) {
    assert(!family.includes(JSON.stringify(answer).slice(1,-1)));
    assert(!family.includes(pilot.exercises.find(item=>item.code===code).reviewNotes));
  }
  assert.equal(results.filter(item=>item.browser).length,submitInBrowser ? 3 : 0);
  console.log('PASS Year 8 reading, writing and four original reasoning styles: publication, exact text, scoped teacher review, guardian feedback and replay');
  return results;
}
