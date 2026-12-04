'use client';

import {useEffect, useState} from 'react';
import Link from 'next/link';
import {BookOpen, ClipboardCheck} from 'lucide-react';
import type {FamilyLearning, LearningAcademyCourse, LearningAcademyLesson} from '@/lib/family-learning';

type View = {state: 'loading' | 'unavailable' | 'denied' | 'sign-in'} | {state: 'ready'; data: FamilyLearning; loadedAt: number};

function GuardianCourses({courses,locale,loadedAt}:{courses:LearningAcademyCourse[];locale:'zh'|'en';loadedAt:number}) {
  const t = (zh:string,en:string) => locale === 'en' ? en : zh;
  const slotDate = new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'});
  const slotTime = new Intl.DateTimeFormat(locale,{timeStyle:'short'});
  const states = {SCHEDULED:t('已排课','Scheduled'),COMPLETED:t('已完成','Completed'),CANCELLED:t('已取消','Cancelled')};
  const attendance = {PRESENT:t('出席','Present'),ABSENT:t('缺席','Absent'),LATE:t('迟到','Late'),LEAVE:t('请假','Excused absence')};
  const next = courses.flatMap(course => course.lessons.map(lesson => ({title:course.title, lesson})))
    .filter(({lesson}) => lesson.status === 'SCHEDULED' && Date.parse(lesson.startsAt) >= loadedAt)
    .sort((first, second) => Date.parse(first.lesson.startsAt) - Date.parse(second.lesson.startsAt))[0];
  const slot = (lesson: LearningAcademyLesson) => <div className="fc-learning-slot">
    <time dateTime={lesson.startsAt}>{slotDate.format(new Date(lesson.startsAt))}</time>
    <span>– <time dateTime={lesson.endsAt}>{slotTime.format(new Date(lesson.endsAt))}</time></span>
  </div>;
  return <>
    <section className="fc-learning-next" aria-labelledby="fc-learning-next">
      <h3 id="fc-learning-next">{t('下一节课','Next lesson')}</h3>
      {next ? <><strong>{next.title}</strong>{slot(next.lesson)}</> :
        <p>{t('暂无即将开始的课程。','No upcoming lesson is scheduled.')}</p>}
    </section>
    <div className="fc-learning-grid">
    {courses.map((course,index) => <section key={index} aria-labelledby={`guardian-course-${index}`}>
      <h3 id={`guardian-course-${index}`}>{course.title}</h3>
      <h4>{t('课程与出勤','Lessons and attendance')}</h4>
      {course.lessons.length ? <ul className="fc-learning-lessons">{course.lessons.map((lesson,lessonIndex) =>
        <li key={lessonIndex} className="fc-learning-arrangement">
          {slot(lesson)}
          <div className="fc-learning-badges">
            <span>{states[lesson.status]}</span>
            {lesson.attendance ? <span>{attendance[lesson.attendance]}</span> : lesson.status === 'COMPLETED' &&
              <span>{t('出勤待登记','Attendance not recorded')}</span>}
          </div>
          {lesson.summary && <details className="fc-learning-feedback">
            <summary>{t('已发布的课堂反馈','Published lesson feedback')}</summary>
            <p>{lesson.summary}</p>
          </details>}
        </li>
      )}</ul> : <p>{t('暂无课程记录。','No lesson records yet.')}</p>}
      <h4>{t('学习进度','Learning progress')}</h4>
      <ul className="fc-learning-badges">
        <li>{t('已分派','Assigned')} <strong>{course.progress.assigned}</strong></li>
        <li>{t('已提交','Submitted')} <strong>{course.progress.submitted}</strong></li>
        <li>{t('已反馈','Reviewed')} <strong>{course.progress.reviewed}</strong></li>
      </ul>
      <h4>{t('已发布的阶段反馈','Published progress reports')}</h4>
      {course.reports?.length ? course.reports.map((report, reportIndex) =>
        <details className="fc-learning-feedback" key={reportIndex}>
          <summary>{report.period}</summary>
          <p>{report.summary}</p>
        </details>) : <p>{t('暂无已发布的阶段反馈。','No progress reports have been published.')}</p>}
    </section>)}
    </div>
  </>;
}

export function FamilyLearningP1({locale, reviewOnly = false}: {locale: 'zh' | 'en'; reviewOnly?: boolean}) {
  const en = locale === 'en';
  const t = (zh: string, english: string) => en ? english : zh;
  const [view, setView] = useState<View>({state: reviewOnly ? 'unavailable' : 'loading'});
  const [section, setSection] = useState<'academy' | 'practice'>('academy');
  const [subject, setSubject] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (reviewOnly) return;
    let request: AbortController | undefined;
    let refreshTimer: ReturnType<typeof setTimeout>;
    const clear = () => {
      request?.abort();
      clearTimeout(refreshTimer);
      setView({state: 'loading'});
    };
    const load = async () => {
      clear();
      if (document.visibilityState !== 'visible') return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort('timeout'), 8000);
      try {
        const response = await fetch('/api/family-learning', {cache: 'no-store', signal: controller.signal});
        const next: View = response.ok ? {state: 'ready', data: await response.json(), loadedAt: Date.now()} :
          {state: response.status === 401 ? 'sign-in' : response.status === 403 ? 'denied' : 'unavailable'};
        if (!controller.signal.aborted) {
          setView(next);
          if (next.state === 'ready') refreshTimer = setTimeout(() => void load(), 30000);
        }
      } catch {
        if (!controller.signal.aborted || controller.signal.reason === 'timeout') setView({state: 'unavailable'});
      } finally {
        clearTimeout(timeout);
      }
    };
    void load();
    const visibility = () => { if (document.visibilityState === 'visible') void load(); else clear(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', visibility);
    return () => {
      request?.abort();
      clearTimeout(refreshTimer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', visibility);
    };
  }, [refresh, reviewOnly]);
  const data = !reviewOnly && view.state === 'ready' ? view.data : undefined;
  const state = reviewOnly ? 'unavailable' : view.state;
  const selected = data?.students.find(student => student.ref === subject) ?? data?.students[0];
  const hasAcademy = Boolean(selected?.plan || selected?.courses.length || selected?.academyCourses?.length);
  const statuses = {ASSIGNED: t('已分派', 'Assigned'), SUBMITTED: t('已提交', 'Submitted'), REVIEWED: t('已反馈', 'Feedback available')};
  return <section className="fc-panel fc-learning" aria-labelledby="family-learning-heading">
    <h2 id="family-learning-heading">{t('我的学习', 'My Learning')}</h2>
    {data?.role === 'PARENT' && selected && (data.students.length > 1 ?
      <label className="fc-learning-child">
        <span>{t('选择学生', 'Choose a student')}</span>
        <select value={selected.ref} onChange={event => setSubject(event.target.value)}>
          {data.students.map(student => <option value={student.ref} key={student.ref}>{student.name}</option>)}
        </select>
      </label> : <div className="fc-learning-child">
        <span>{t('当前学生', 'Current student')}</span><strong>{selected.name}</strong>
      </div>)}
    <nav className="fc-learning-nav" aria-label={t('学习模块', 'Learning sections')}>
      <button type="button" aria-pressed={section === 'academy'} onClick={() => setSection('academy')}>
        <BookOpen size={20} aria-hidden="true"/>{t('启明堂', 'Nova Hall')}
      </button>
      <button type="button" aria-pressed={section === 'practice'} onClick={() => setSection('practice')}>
        <ClipboardCheck size={20} aria-hidden="true"/>ASKWISE {t('练习', 'practice')}
      </button>
    </nav>
    {section === 'academy' && selected && hasAcademy && (selected.academyCourses?.length
      ? <GuardianCourses courses={selected.academyCourses} locale={locale} loadedAt={view.state === 'ready' ? view.loadedAt : 0}/>
      : <div className="fc-learning-grid">
      <section aria-labelledby="fc-course-plan">
        <h3 id="fc-course-plan">{t('课程规划', 'Course plan')}</h3>
        {selected.plan && <>
          <p><strong>{selected.plan.period}</strong></p>
          {selected.plan.goals.length > 0 && <ul>{selected.plan.goals.map((goal, index) => <li key={index}>{goal}</li>)}</ul>}
        </>}
        {!selected.plan && <p>{t('暂未发布课程规划。', 'A course plan has not been published yet.')}</p>}
        {selected.courses.length > 0 && <ul>{selected.courses.map((course, index) => <li key={index}>{course.title}</li>)}</ul>}
      </section>
      <section aria-labelledby="fc-teacher-arrangements">
        <h3 id="fc-teacher-arrangements">{t('老师安排', 'Teacher arrangements')}</h3>
        {selected.courses.map((course, index) => {
          const arrangement = course.teacherArrangement;
          return <div className="fc-learning-arrangement" key={index}>
            <strong>{course.title}</strong>
            {arrangement ? <><p>{arrangement.teacherName}</p>
              {arrangement.meeting && <p>{arrangement.meeting}</p>}
              {arrangement.delivery && <p>{arrangement.delivery === 'ONLINE' ? t('线上', 'Online') : t('线下', 'In person')}</p>}
            </> : <p>{t('老师安排待发布。', 'Teacher arrangement pending publication.')}</p>}
          </div>;
        })}
      </section>
    </div>)}
    {section === 'practice' && selected && <div className="fc-learning-grid">
      <section><h3>{t('练习进度', 'Practice progress')}</h3>
        {selected.courses.map((course, index) => course.practiceTitle &&
          <div key={index}>
            <p>{course.practiceTitle}</p><small>{statuses[course.status]}</small>
            {course.feedback && <div className="fc-learning-arrangement fc-learning-practice-feedback">
              <strong>{t('老师反馈', 'Teacher feedback')}</strong>
              <p>{course.feedback.summary}</p>
              {course.feedback.nextPractice && <p>{t('建议复练：', 'Suggested practice: ')}{course.feedback.nextPractice}</p>}
            </div>}
          </div>)}
        {!selected.courses.some(course => course.practiceTitle) && <p>{t('暂无已分派练习。', 'No practice has been assigned.')}</p>}
      </section>
    </div>}
    <div role="status" className="fc-learning-status">
      {state === 'loading' && t('正在核验学习资料…', 'Verifying access to learning records…')}
      {state === 'unavailable' && (reviewOnly
        ? section === 'academy' ? t('账号接通后，可在这里查看孩子已发布的课程规划和老师安排。', 'Once account access is connected, published course plans and teacher arrangements will appear here.')
          : t('练习服务接通后，可在这里查看获授权的练习进度。', 'Authorized practice progress will appear here once the practice service is connected.')
        : t('学习资料暂不可用。', 'Learning records are temporarily unavailable.'))}
      {state === 'denied' && t('当前账号没有学习资料访问权限。', 'This account has no access to learning records.')}
      {state === 'sign-in' && <Link href={`/${locale}/account`}>{t('登录后查看学习资料', 'Sign in to see learning records')}</Link>}
      {state === 'ready' && ((!hasAcademy && section === 'academy') || !selected) &&
        t('暂无已分派课程。', 'No courses have been assigned.')}
    </div>
    {state === 'unavailable' && !reviewOnly && <button type="button" className="fc-gold" onClick={() => setRefresh(value => value + 1)}>{t('重新读取', 'Retry')}</button>}
  </section>;
}
