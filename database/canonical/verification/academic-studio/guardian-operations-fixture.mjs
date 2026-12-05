import assert from 'node:assert/strict';

export const guardianFixture = {
  publicCard:'Synthetic published lesson recap: practise explaining equivalent fractions.',
  privateCard:'PRIVATE_DRAFT_AFTER_CLASS_CARD',
  publicReport:'Synthetic published progress: fractions improved; continue explaining methods.',
  period:'Synthetic Term 1',
  privateReport:'PRIVATE_DRAFT_STAGE_REPORT',
  retractedReport:'PRIVATE_RETRACTED_STAGE_REPORT',
  privateRoom:'PRIVATE_GUARDIAN_FIXTURE_ROOM',
  hiddenBeforeJoin:'PRIVATE_LESSON_BEFORE_ENROLLMENT',
};

// Seed finalized Canonical data to exercise the existing publication readers.
// This fixture does not simulate teacher or supervisor UAT for authoring.
export function seedGuardianOperations(query,id) {
  const f=guardianFixture;
  query(`
    INSERT INTO learning.schedule_slot(slot_id,class_id,teacher_person_id,starts_at,ends_at,room_label,status,created_by_principal_id) VALUES
      ('${id(201)}','${id(53)}','${id(1)}',now()-interval '4 hours',now()-interval '3 hours','${f.privateRoom}','COMPLETED','${id(11)}'),
      ('${id(202)}','${id(57)}','${id(1)}',now()-interval '6 hours',now()-interval '5 hours',NULL,'COMPLETED','${id(11)}'),
      ('${id(203)}','${id(53)}','${id(1)}',now()-interval '2 days',now()-interval '47 hours',NULL,'COMPLETED','${id(11)}'),
      ('${id(204)}','${id(53)}','${id(1)}',now()-interval '9 hours',now()-interval '8 hours',NULL,'COMPLETED','${id(11)}');
    INSERT INTO learning.attendance_record(attendance_id,slot_id,class_id,enrollment_id,family_id,student_person_id,status,recorded_by_teacher_person_id) VALUES
      ('${id(211)}','${id(201)}','${id(53)}','${id(55)}','${id(100)}','${id(2)}','PRESENT','${id(1)}'),
      ('${id(212)}','${id(202)}','${id(57)}','${id(56)}','${id(101)}','${id(4)}','ABSENT','${id(1)}');
    INSERT INTO learning.attendance_correction(correction_id,attendance_id,new_status,reason_code,corrected_by_teacher_person_id,corrected_at) VALUES
      ('${id(213)}','${id(211)}','ABSENT','SYNTHETIC_PRIVATE_CORRECTION','${id(1)}',clock_timestamp()),
      ('${id(214)}','${id(211)}','LATE','SYNTHETIC_PRIVATE_CORRECTION','${id(1)}',clock_timestamp()+interval '1 second');
    INSERT INTO learning.after_class_card(card_id,slot_id,class_id,enrollment_id,family_id,student_person_id,author_teacher_person_id,summary_text,status) VALUES
      ('${id(221)}','${id(201)}','${id(53)}','${id(55)}','${id(100)}','${id(2)}','${id(1)}','${f.publicCard}','PUBLISHED'),
      ('${id(222)}','${id(204)}','${id(53)}','${id(55)}','${id(100)}','${id(2)}','${id(1)}','${f.privateCard}','DRAFT'),
      ('${id(223)}','${id(203)}','${id(53)}','${id(55)}','${id(100)}','${id(2)}','${id(1)}','${f.hiddenBeforeJoin}','PUBLISHED');
    INSERT INTO learning.publication(publication_id,card_id,family_id,event_kind,acted_by_principal_id) VALUES
      ('${id(224)}','${id(221)}','${id(100)}','PUBLISHED','${id(11)}'),
      ('${id(225)}','${id(223)}','${id(100)}','PUBLISHED','${id(11)}');
    INSERT INTO learning.stage_report(report_id,enrollment_id,family_id,student_person_id,author_teacher_person_id,period_label,summary_text,status) VALUES
      ('${id(231)}','${id(55)}','${id(100)}','${id(2)}','${id(1)}','${f.period}','${f.publicReport}','PUBLISHED'),
      ('${id(232)}','${id(55)}','${id(100)}','${id(2)}','${id(1)}','Synthetic Term 2','${f.privateReport}','DRAFT'),
      ('${id(233)}','${id(55)}','${id(100)}','${id(2)}','${id(1)}','Synthetic Term 3','${f.retractedReport}','RETRACTED');
  `);
}

export function assertGuardianRead(snapshot,{ref,progress,attendance,meetingUrl}) {
  assert.equal(snapshot.role,'PARENT');
  assert.equal(snapshot.students.length,1);
  const [student]=snapshot.students;
  assert.equal(student.ref,ref);
  assert.equal(student.academyCourses.length,1);
  const [course]=student.academyCourses;
  assert.equal(course.title,'Year 8 Admissions Preparation');
  assert.deepEqual(course.progress,progress);
  assert.deepEqual(course.lessons.flatMap(lesson=>lesson.attendance ? [lesson.attendance] : []),[attendance]);
  const firstFamily=attendance==='LATE';
  const f=guardianFixture;
  assert.deepEqual(course.reports,firstFamily ? [{period:f.period,summary:f.publicReport}] : []);
  assert.deepEqual(course.lessons.flatMap(lesson=>lesson.summary ? [lesson.summary] : []),firstFamily ? [f.publicCard] : []);
  if (firstFamily) {
    assert.equal(course.lessons.filter(lesson=>lesson.status==='COMPLETED').length,2,
      'lesson history must only include slots since enrollment');
    assert(course.lessons.some(lesson=>lesson.status==='SCHEDULED' && lesson.attendance===null));
  }
  const serialized=JSON.stringify(snapshot);
  for (const privateValue of [meetingUrl,f.privateRoom,f.privateCard,f.hiddenBeforeJoin,f.privateReport,f.retractedReport,
    'SYNTHETIC_PRIVATE_CORRECTION','"roomLabel"','"reasonCode"','"classId"','"enrollmentId"','"answer"','"rubric"']) {
    assert(!serialized.includes(privateValue));
  }
  return student;
}
