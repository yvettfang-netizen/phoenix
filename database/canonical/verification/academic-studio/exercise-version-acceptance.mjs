import assert from 'node:assert/strict';
import {academyRecordId as id} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';

export async function verifyExerciseVersions({call, refs, readFamily}) {
  const exerciseId=id();
  const first={exerciseId,versionId:id(),courseVersionId:refs.courseVersionId,key:'SYNTHETIC-SCORED-REVISION',
    version:1,title:'Synthetic scored revision',prompt:'Write a fraction equal to one half.',
    rubric:{kind:'teacher-review',maxPoints:10,criteria:'PRIVATE_V1_FRACTION_REVIEW'}};
  const second={...first,versionId:id(),version:2,prompt:'Convert one half to a percentage.',
    rubric:{kind:'teacher-review',maxPoints:20,criteria:'PRIVATE_V2_PERCENTAGE_REVIEW'}};
  const library='/teacher/exercises?courseVersionId='+refs.courseVersionId;
  const publicOnly = payload => {
    const json=JSON.stringify(payload);
    for (const privateValue of [first.rubric.criteria,second.rubric.criteria,'"rubric"','"criteria"']) {
      assert(!json.includes(privateValue),`Private rubric material in public response: ${privateValue}`);
    }
  };
  async function release(exercise) {
    const assignment={versionId:exercise.versionId,classId:refs.classId,enrollmentId:refs.enrollmentId,requestId:id()};
    await call('teacher','/assignments/publish',403,assignment);
    await call('teacher','/exercises/review',201,{versionId:exercise.versionId,requestId:id(),note:'Synthetic private review'});
    return call('teacher','/assignments/publish',201,assignment);
  }
  const submit = (assignment,versionId,response,status=201) => call('student','/assignments/submit',status,{
    assignmentId:assignment.assignmentId,versionId,requestId:id(),previousAttemptId:null,answer:{response},
  });
  async function assertDraftIsPrivate(versionId) {
    const studentAssignments=await call('student','/assignments',200);
    assert(!studentAssignments.assignments.some(item=>item.versionId===versionId));
    publicOnly(studentAssignments);
    publicOnly(await readFamily());
  }
  await call('teacher','/exercises/create',201,first);
  await assertDraftIsPrivate(first.versionId);
  const firstAssignment=await release(first);
  const oldAttempt=await submit(firstAssignment,first.versionId,'Two quarters equal one half.');
  const before=await call('student','/assignments',200);
  assert.equal(before.assignments.find(item=>item.id===firstAssignment.assignmentId).question,first.prompt);
  publicOnly(before);

  await call('teacher','/exercises/create',409,{...second,version:3});
  await call('teacher','/exercises/create',201,second);
  assert.equal((await call('teacher','/exercises/create',200,second)).replayed,true);
  await call('teacher','/exercises/create',409,{...second,rubric:{...second.rubric,maxPoints:30}});
  await assertDraftIsPrivate(second.versionId);
  const secondAssignment=await release(second);
  assert.notEqual(firstAssignment.assignmentId,secondAssignment.assignmentId);
  await submit(firstAssignment,second.versionId,'Wrong version for old assignment.',409);
  const newAttempt=await submit(secondAssignment,second.versionId,'One half equals 50 percent.');
  const listed=await call('student','/assignments',200);
  for (const [exercise,assignment] of [[first,firstAssignment],[second,secondAssignment]]) {
    const visible=listed.assignments.find(item=>item.id===assignment.assignmentId);
    assert.equal(visible.version,exercise.version);
    assert.equal(visible.question,exercise.prompt);
  }
  publicOnly(listed);
  const teacherVersions=(await call('teacher',library,200)).exercises.filter(item=>item.exerciseId===exerciseId);
  assert.equal(teacherVersions.length,1);
  assert.equal(teacherVersions[0].versionId,second.versionId);
  assert.deepEqual(teacherVersions[0].rubric,second.rubric);
  assert.deepEqual(await call('otherTeacher',library,200),{exercises:[]});
  for (const role of ['student','guardian']) publicOnly(await call(role,library,403));

  const evidence=[];
  for (const [exercise,assignment,attempt,points] of [[first,firstAssignment,oldAttempt,10],[second,secondAssignment,newAttempt,18]]) {
    const detail='/attempts/detail?attemptId='+attempt.attemptId;
    const teacherRead=await call('teacher',detail,200);
    assert.equal(teacherRead.versionId,exercise.versionId);
    assert.deepEqual(teacherRead.rubric,exercise.rubric);
    for (const role of ['student','guardian','otherTeacher']) publicOnly(await call(role,detail,403));
    const review={attemptId:attempt.attemptId,versionId:exercise.versionId,requestId:id(),
      decision:'CORRECT',summary:'Synthetic teacher confirmed understanding.',points};
    if (exercise===first) {
      await call('teacher','/attempts/review',403,{...review,versionId:second.versionId});
    }
    const rejected=await call('teacher','/attempts/review',409,{...review,points:exercise.rubric.maxPoints+1});
    assert.equal(rejected.error,'ASSIGNMENT_SCORE_CONFLICT');
    const recorded=await call('teacher','/attempts/review',201,review);
    assert.equal((await call('teacher','/attempts/review',200,review)).reviewId,recorded.reviewId);
    await call('teacher','/attempts/review',409,{...review,points:points-1});
    const summaryPath='/reviews/summary?reviewId='+recorded.reviewId;
    const feedbackPath='/assignments/feedback?assignmentId='+assignment.assignmentId;
    publicOnly(await call('guardian',summaryPath,403));
    assert.deepEqual(await call('student',feedbackPath,200),{feedback:[]});
    await call('teacher','/reviews/publish',201,{reviewId:recorded.reviewId,requestId:id()});
    const score={points,maxPoints:exercise.rubric.maxPoints};
    const familySummary=await call('guardian',summaryPath,200);
    const studentFeedback=await call('student',feedbackPath,200);
    assert.deepEqual(familySummary.score,score);
    assert.deepEqual(studentFeedback.feedback.map(entry=>entry.score),[score]);
    publicOnly(familySummary);
    publicOnly(studentFeedback);
    evidence.push({reviewId:recorded.reviewId,version:exercise.version,...score});
  }
  publicOnly(await readFamily());
  console.log('PASS scored exercise API: private drafts, v1 10/10 after v2 publication, v2 18/20, immutable versions, score limits and scoped rubric');
  return evidence;
}
