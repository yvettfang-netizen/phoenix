import assert from 'node:assert/strict';
import {academyRecordId as id} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';

const workspace='/reports/workspace';
const save='/reports/save';
const transition='/reports/transition';

export async function verifyLearningReports({call,readGuardian,refs,completedSlot,readCardLesson,submitInBrowser,publishInBrowser,
  revokeReviewer,allowReviewerConsent}) {
  const card = {id:id(),kind:'AFTER_CLASS',enrollmentId:refs.enrollmentId,slotId:completedSlot,
    summary:'Synthetic authored Lesson 09 card: practise fractions with a short explanation.'};
  const stage = {id:id(),kind:'STAGE',enrollmentId:refs.enrollmentId,period:'Synthetic Term 4',
    summary:'Synthetic authored stage report: reading fluency and fraction reasoning advanced.'};
  const records = [card,stage];
  const action = (record,name) => ({id:record.id,kind:record.kind,action:name,requestId:id()});
  const readRecord = async (actor,record) => (await call(actor,workspace,200)).records.find(item=>item.id===record.id);
  const guardianHas = async (record,expected) => {
    const snapshot=await readGuardian('guardian');
    assert.equal(JSON.stringify(snapshot).includes(record.summary),expected,record.kind);
    if (record===card) {
      const lesson=readCardLesson(snapshot);
      assert.equal(lesson?.status,'COMPLETED');
      assert.equal(lesson.attendance,'PRESENT');
      assert.equal(lesson.summary,expected ? record.summary : undefined);
    }
    assert(!JSON.stringify(await readGuardian('otherGuardian')).includes(record.summary));
  };
  await call('guardian',workspace,403);
  await call('student',workspace,403);
  const teacher = await call('teacher',workspace,200);
  assert.equal(teacher.reviewer,false);
  assert(teacher.classes.some(entry=>entry.enrollmentId===refs.enrollmentId &&
    entry.completedLessons.some(lesson=>lesson.slotId===completedSlot)));
  const reviewer = await call('reviewer',workspace,200);
  assert.equal(reviewer.reviewer,true);
  assert.deepEqual(reviewer.classes,[]);

  for (const record of records) {
    await call('student',save,403,record);
    await call('otherTeacher',save,403,record);
    assert.deepEqual(await call('teacher',save,201,record),{id:record.id,status:'DRAFT',replayed:false});
    assert.deepEqual(await call('teacher',save,200,record),{id:record.id,status:'DRAFT',replayed:true});
    await call('teacher',save,409,{...record,summary:'A different synthetic draft.'});
    assert.equal((await readRecord('teacher',record)).canSubmit,true);
    assert.equal(await readRecord('otherTeacher',record),undefined);
    assert.equal(await readRecord('reviewer',record),undefined);
    await call('reviewer',transition,403,action(record,'PUBLISH'));
    await guardianHas(record,false);
    const submit = action(record,'SUBMIT');
    if (record===stage && submitInBrowser) await submitInBrowser(stage);
    else assert.deepEqual(await call('teacher',transition,200,submit),{id:record.id,status:'SUBMITTED',replayed:false});
    assert.deepEqual(await call('teacher',transition,200,submit),{id:record.id,status:'SUBMITTED',replayed:true});
    assert.equal(await readRecord('reviewer',record),undefined);
    await call('reviewer',transition,403,action(record,'PUBLISH'));
    await call('teacher',transition,403,action(record,'PUBLISH'));
    await guardianHas(record,false);
  }
  await allowReviewerConsent();
  for (const record of records) assert.equal((await readRecord('reviewer',record))?.canPublish,true);

  const publishCard = action(card,'PUBLISH');
  assert.deepEqual(await call('reviewer',transition,200,publishCard),{id:card.id,status:'PUBLISHED',replayed:false});
  assert.deepEqual(await call('reviewer',transition,200,publishCard),{id:card.id,status:'PUBLISHED',replayed:true});
  await guardianHas(card,true);
  if (publishInBrowser) await publishInBrowser({stage,card});
  else await call('reviewer',transition,200,action(stage,'PUBLISH'));
  await guardianHas(stage,true);

  const retract = action(card,'RETRACT');
  assert.deepEqual(await call('reviewer',transition,200,retract),{id:card.id,status:'RETRACTED',replayed:false});
  assert.deepEqual(await call('reviewer',transition,200,retract),{id:card.id,status:'RETRACTED',replayed:true});
  await guardianHas(card,false);
  await call('reviewer',transition,409,publishCard);
  await revokeReviewer();
  await call('reviewer',workspace,401);
  await call('reviewer',transition,401,action(stage,'RETRACT'));
  await guardianHas(stage,true);
  console.log('PASS teaching records: teacher draft and submit, reviewer publish/retract, Family OS visibility, retry and live reviewer revocation');
  return {cardId:card.id,stageId:stage.id};
}
