"use client";

import {useEffect, useRef, useState, type FormEvent} from "react";
import styles from "./academy-online-workspace.module.css";
import {lesson09, type ClassroomPlan} from "../lib/academy-lesson-templates";
import {academyRequestId} from "../lib/academy-request-id";
import {AttachmentFields, MediaAccess, StudentMediaHistory} from "./academy-attachment-fields";
import {AcademyClassroomPlan} from "./academy-classroom-plan";

type Assignment = {id: string; versionId: string; version: number; title: string; question?: string;
  latestAttemptId: string|null; lessonPlan?:ClassroomPlan};
type Rubric = {kind:string; expectedValue?:number; expectedUnit?:string; retryPrompt?:string;
  exercise?:string; maxPoints?:number; criteria?:string};
type ExerciseVersion = {exerciseId:string; versionId:string; version:number; key:string; title:string;
  question?:string; rubric:Rubric; lessonPlan?:ClassroomPlan};
const emptyExercise = {key:"",title:"",question:"",historical:"",expectedValue:"",expectedUnit:"",
  retryPrompt:"",maxPoints:"",criteria:""};
type Score = {points:number; maxPoints:number};
type RosterEntry = {classId: string; classLabel: string; courseVersionId: string; enrollmentId: string; studentName: string};
type PendingWork = {attemptId: string; exerciseTitle: string; courseTitle: string; studentName: string; submittedAt: string};
type TeacherWorkspace = {roster: RosterEntry[]; work: PendingWork[]; mistakeReviewEnabled?: boolean};
type LessonGuide = {title:string; lessonMinutes:number; homeworkMinutes:number; sections:{heading:string;body:string}[]};
type PublishedFeedback = {attemptId:string; decision:"CORRECT"|"NEEDS_REVISION"|"INCORRECT"; summary:string;
  publishedAt:string; score?:Score; mistakeReason?:string};
type MistakeReviewItem = {assignmentId:string; title:string; version:number; attemptId:string;
  decision:"NEEDS_REVISION"|"INCORRECT"; summary:string; mistakeReason?:string; publishedAt:string};
type Locale = "zh" | "en";
const flags = ["CORRECT", "NEEDS_REVISION", "INCORRECT"] as const;

const localizedErrors: Record<string, [string,string]> = {
  ASSIGNMENT_ACCESS_DENIED: ["当前会话无权执行此操作。", "This session cannot perform this action."],
  AUTH_REQUIRED: ["请重新登录后继续。", "Sign in again to continue."],
  ASSIGNMENT_VERSION_CONFLICT: ["作业版本已变化，请刷新后核对。", "Refresh to check the current assignment version."],
  ASSIGNMENT_ATTEMPT_CHANGED: ["已有更新的作答。请刷新作业后再继续。", "A newer response is saved. Refresh assignments to continue."],
  ASSIGNMENT_SCORE_CONFLICT: ["请按本作答对应版本的满分填写得分。", "Enter points within the maximum for this response’s version."],
  ASSIGNMENT_CHANGE_CONFLICT: ["记录与本次请求冲突，请核对后重试。", "This request conflicts with a saved record. Check it before retrying."],
  ASSIGNMENT_HINT_UNAVAILABLE: ["本题请等教师复核。", "This assignment uses teacher review."],
  ASSIGNMENT_MEDIA_REQUIRES_TEACHER: ["附件作答由教师人工复核。", "Attachments are reviewed by the teacher."],
  MEDIA_TYPE_REQUIRED: ["请选择有效的 PNG、JPEG 或 60 秒内的单声道 PCM WAV。", "Choose a valid PNG, JPEG or mono PCM WAV up to 60 seconds."],
  BODY_TOO_LARGE: ["附件不得超过 8 MiB。", "Attachments must be at most 8 MiB."],
  ACADEMY_MEDIA_BUSY: ["附件服务繁忙，请稍后重试。", "Attachment service is busy. Try again shortly."],
  ACADEMY_MEDIA_UNAVAILABLE: ["附件暂不可用，请稍后重试。", "The attachment is unavailable. Try again later."],
  ACADEMY_LESSON_GUIDE_UNAVAILABLE: ["教师教案尚未接入。", "The teacher guide is not configured."],
  ACADEMY_UNAVAILABLE: ["启明堂作业暂不可用，请稍后重试。", "Nova Hall assignments are unavailable. Try again later."],
};

async function academy<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/academy${path}`, {
    cache:"no-store", credentials:"same-origin",signal,
    ...(body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {}),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "ACADEMY_UNAVAILABLE");
  return payload as T;
}

function TeacherLessonGuide({locale, classId, enrollmentId}: {
  locale:Locale; classId:string; enrollmentId:string;
}) {
  const [guide, setGuide] = useState<LessonGuide>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const en = locale === "en";
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function loadGuide() {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setGuide(undefined);
    setError("");
    setLoading(true);
    try {
      const query = new URLSearchParams({classId,enrollmentId});
      const response = await academy<{guide:LessonGuide}>(`/teacher/lesson-guides?${query}`,undefined,controller.signal);
      if (!controller.signal.aborted) setGuide(response.guide);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <section aria-label={en ? "Teaching guides" : "教师教案"}>
    <h3>{en ? "Teaching guides" : "教师教案"}</h3>
    <button type="button" disabled={loading} onClick={() => { void loadGuide(); }}>
      {en ? "Open Lesson 09 teacher guide" : "打开 Lesson 09 教师教案"}
    </button>
    {loading && <p role="status">{en ? "Loading guide…" : "正在读取教案…"}</p>}
    {error && <p role="alert">{(localizedErrors[error] ?? localizedErrors.ACADEMY_UNAVAILABLE)[en ? 1 : 0]}</p>}
    {guide && <article aria-label={guide.title} lang="en">
      <h4>{guide.title}</h4>
      <p>Class {guide.lessonMinutes} min · Homework {guide.homeworkMinutes} min</p>
      {guide.sections.map((section,index) => <section key={`${index}:${section.heading}`}>
        <h5>{section.heading}</h5>
        <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{section.body}</p>
      </section>)}
    </article>}
  </section>;
}

function StudentPublishedFeedback({locale,assignmentId}: {locale:Locale; assignmentId:string}) {
  const [feedback,setFeedback] = useState<PublishedFeedback[]>();
  const [error,setError] = useState("");
  const en = locale === "en";
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({assignmentId});
    void academy<{feedback:PublishedFeedback[]}>(`/assignments/feedback?${query}`,undefined,controller.signal)
      .then(output => {
        if (!controller.signal.aborted) setFeedback(output.feedback);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
      });
    return () => controller.abort();
  }, [assignmentId]);
  const labels = en
    ? {CORRECT:"Correct",NEEDS_REVISION:"Needs revision",INCORRECT:"Incorrect"}
    : {CORRECT:"正确",NEEDS_REVISION:"需要订正",INCORRECT:"不正确"};
  return <section className={styles.assignmentSection} aria-label={en ? "Published teacher feedback" : "教师正式反馈"}>
    <h3>{en ? "Published teacher feedback" : "教师正式反馈"}</h3>
    {error && <p role="alert">{(localizedErrors[error] ?? localizedErrors.ACADEMY_UNAVAILABLE)[en ? 1 : 0]}</p>}
    {!feedback && !error && <p role="status">{en ? "Loading feedback…" : "正在读取反馈…"}</p>}
    {feedback?.length===0 && <p>{en ? "No published feedback yet." : "暂无已发布反馈。"}</p>}
    {!!feedback?.length && <ol className={styles.reviewList}>
      {feedback.map((entry,index) => <li key={`${entry.attemptId}:${entry.publishedAt}:${index}`}>
        <strong>{labels[entry.decision]}</strong>
        {!!entry.score && <p>{en ? "Score" : "得分"} {entry.score.points}/{entry.score.maxPoints}</p>}
        <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{entry.summary}</p>
        {entry.mistakeReason && <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>
          <strong>{en ? "Mistake reason" : "错因说明"}</strong><br/><span>{entry.mistakeReason}</span>
        </p>}
        <time dateTime={entry.publishedAt}>{new Date(entry.publishedAt).toLocaleString(locale)}</time>
      </li>)}
    </ol>}
  </section>;
}

function StudentMistakeReview({locale,refreshKey,disabled,onReview}: {
  locale:Locale; refreshKey:number; disabled:boolean; onReview:(item:MistakeReviewItem)=>void;
}) {
  const [items,setItems] = useState<MistakeReviewItem[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const en = locale === "en";
  useEffect(() => {
    const controller = new AbortController();
    void academy<{items:MistakeReviewItem[]}>("/assignments/mistake-review",undefined,controller.signal)
      .then(output => {
        if (controller.signal.aborted) return;
        setItems(output.items);
        setError("");
        setLoading(false);
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
        setLoading(false);
      });
    return () => controller.abort();
  },[refreshKey]);
  const labels = en
    ? {NEEDS_REVISION:"Needs revision",INCORRECT:"Incorrect"}
    : {NEEDS_REVISION:"需要订正",INCORRECT:"不正确"};
  return <section className={styles.assignmentSection} aria-label={en ? "Mistake review" : "错题复盘"}>
    <h3>{en ? "Mistake review" : "错题复盘"}</h3>
    {loading && <p role="status">{en ? "Loading mistake review…" : "正在读取错题复盘…"}</p>}
    {error && <p role="alert">{(localizedErrors[error] ?? localizedErrors.ACADEMY_UNAVAILABLE)[en ? 1 : 0]}</p>}
    {!loading && !error && items.length===0 &&
      <p>{en ? "No questions need review." : "暂无需要复盘的题目。"}</p>}
    {!!items.length && <ol className={styles.reviewList}>
      {items.map(item => <li key={`${item.assignmentId}:${item.attemptId}`}>
        <strong>{item.title}</strong>
        <p>{labels[item.decision]} · {en ? `Version ${item.version}` : `第 ${item.version} 版`}</p>
        <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>
          <strong>{en ? "Feedback" : "教师反馈"}</strong><br/>{item.summary}
        </p>
        {item.mistakeReason && <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>
          <strong>{en ? "Mistake reason" : "错因说明"}</strong><br/><span>{item.mistakeReason}</span>
        </p>}
        <time dateTime={item.publishedAt}>{new Date(item.publishedAt).toLocaleString(locale)}</time>
        <button type="button" disabled={disabled} onClick={() => onReview(item)}>
          {en ? "Review this question" : "复习这道题"}
        </button>
      </li>)}
    </ol>}
  </section>;
}

export function AcademyAssignmentWorkspace({locale, workspace}: {locale: Locale; workspace: "teacher"|"student"}) {
  const en = locale === "en";
  const wording = (zh: string, english: string) => en ? english : zh;
  const [exerciseDraft, setExerciseDraft] = useState(emptyExercise);
  const [plannedDraft,setPlannedDraft] = useState<{question:string;lessonPlan:ClassroomPlan}>();
  const [exerciseVersions, setExerciseVersions] = useState<{courseId:string; exercises:ExerciseVersion[]}>();
  const [revision, setRevision] = useState<ExerciseVersion>();
  const [exerciseRefresh, setExerciseRefresh] = useState(0);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [studentFeedbackEnabled,setStudentFeedbackEnabled] = useState(false);
  const [studentMistakeReviewEnabled,setStudentMistakeReviewEnabled] = useState(false);
  const [mediaSubmissionEnabled,setMediaSubmissionEnabled] = useState(false);
  const [attachment,setAttachment] = useState<File | null>(null);
  const [recording,setRecording] = useState(false);
  const [mediaRevision,setMediaRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState("");
  const [version, setVersion] = useState("");
  const [versionCourse, setVersionCourse] = useState("");
  const [teacher, setTeacher] = useState<TeacherWorkspace>();
  const [rosterKey, setRosterKey] = useState("");
  const [review, setReview] = useState("");
  const [attempt, setAttempt] = useState<{attemptId:string;versionId:string;answer:{response?:string};rubric?:Rubric;media?:{mediaType:string}}>();
  const [suggestion, setSuggestion] = useState<{source:string;nextPractice?:string|null}>();
  const [pendingIds,setPendingIds] = useState(() => new Map<string,string>());
  const [retryFrom,setRetryFrom] = useState<string>();
  const [hint,setHint] = useState<{level:number;hint:string|null}>();
  const [refreshVersion,setRefreshVersion] = useState(0);
  const [reviewDecision,setReviewDecision] = useState<typeof flags[number]>("CORRECT");
  const answerFieldRef = useRef<HTMLTextAreaElement | null>(null);
  const questionHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const studentRequestRef = useRef<AbortController | null>(null);
  const focusTimerRef = useRef<number | null>(null);
  const rosterTarget = teacher?.roster.find(item => `${item.classId}:${item.enrollmentId}` === rosterKey);
  const courseId = rosterTarget?.courseVersionId;
  useEffect(() => () => {
    studentRequestRef.current?.abort();
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
  }, []);
  useEffect(() => {
    if (workspace !== "teacher" || !courseId) return;
    const controller = new AbortController();
    void academy<{exercises:ExerciseVersion[]}>(`/teacher/exercises?courseVersionId=${encodeURIComponent(courseId)}`,
      undefined,controller.signal)
      .then(output=>{if (!controller.signal.aborted) setExerciseVersions({courseId,...output});})
      .catch(cause=>{
        if (controller.signal.aborted) return;
        setExerciseVersions(undefined);
        setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
      });
    return () => controller.abort();
  },[courseId,exerciseRefresh,refreshVersion,workspace]);
  useEffect(() => {
    if (workspace !== "teacher") return;
    const controller = new AbortController();
    void academy<TeacherWorkspace>("/teacher/workspace", undefined, controller.signal)
      .then(output => {
        if (!controller.signal.aborted) {
          setTeacher(output);
        }
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        setTeacher(undefined);
        setAttempt(undefined);
        setSuggestion(undefined);
        setReview("");
        setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
      });
    return () => controller.abort();
  }, [refreshVersion,workspace]);
  useEffect(() => {
    if (workspace !== "student") return;
    const controller = new AbortController();
    void academy<{assignments: Assignment[]; studentFeedbackEnabled?:true; mediaSubmissionEnabled?:true;
      mistakeReviewEnabled?:boolean}>("/assignments", undefined, controller.signal)
      .then(output => {
        if (controller.signal.aborted) return;
        setAssignments(output.assignments);
        setStudentFeedbackEnabled(output.studentFeedbackEnabled===true);
        setStudentMistakeReviewEnabled(output.mistakeReviewEnabled===true);
        setMediaSubmissionEnabled(output.mediaSubmissionEnabled===true);
        setError("");
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        setAssignments([]);
        setStudentFeedbackEnabled(false);
        setStudentMistakeReviewEnabled(false);
        setMediaSubmissionEnabled(false);
        setAttachment(null);
        setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
      });
    return () => controller.abort();
  }, [refreshVersion,workspace]);

  const cancelStudentRequest = () => {
    studentRequestRef.current?.abort();
    studentRequestRef.current = null;
    setSaving(false);
  };
  const handle = async (event: FormEvent<HTMLFormElement>,
    operation: (form: FormData, request: (key: string, payload: object) => string,
      signal?: AbortSignal) => Promise<void>) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setError("");
      setResult("");
      setSaving(true);
      const controller = workspace === "student" ? new AbortController() : undefined;
      if (controller) {
        studentRequestRef.current?.abort();
        studentRequestRef.current = controller;
      }
      const ledger = new Map(pendingIds);
      const request = (key: string, payload: object) => {
        const fingerprint = key+JSON.stringify(payload);
        let id = ledger.get(fingerprint);
        if (!id) {
          id = academyRequestId();
          if (ledger.size >= 32) ledger.clear();
          ledger.set(fingerprint,id);
        }
        return id;
      };
      try { await operation(form,request,controller?.signal); }
      catch (cause) {
        if (!controller || !controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
        }
      }
      finally {
        if (!controller || studentRequestRef.current === controller) {
          setPendingIds(ledger);
          setSaving(false);
          if (controller) studentRequestRef.current = null;
        }
      }
    };
  const field = (form: FormData, key: string) => String(form.get(key) ?? "");
  const updateDraft = (name:keyof typeof emptyExercise,value:string) => {
    setExerciseDraft(current=>({...current,[name]:value}));
    setVersion("");
  };
  const loadExercise = (item?:ExerciseVersion) => {
    setRevision(item);
    setPlannedDraft(item?.question && item.lessonPlan ? {question:item.question,lessonPlan:item.lessonPlan} : undefined);
    setVersion(item?.versionId ?? "");
    setVersionCourse(item ? courseId ?? "" : "");
    setExerciseDraft(item ? {
      key:item.key,title:item.title,question:item.question ?? "",historical:item.rubric.exercise ?? "",
      expectedValue:String(item.rubric.expectedValue ?? ""),expectedUnit:item.rubric.expectedUnit ?? "",
      retryPrompt:item.rubric.retryPrompt ?? "",maxPoints:String(item.rubric.maxPoints ?? ""),criteria:item.rubric.criteria ?? "",
    } : emptyExercise);
  };
  const task = assignments.find(item => item.id === selected);
  const studentAttempt = task?.latestAttemptId ?? null;
  const messages = localizedErrors[error];
  const teacherMistakeReviewEnabled = teacher?.mistakeReviewEnabled === true;
  const selectStudentAssignment = (assignmentId:string,focusResponse = false) => {
    cancelStudentRequest();
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    setSelected(assignmentId);
    setResult("");
    setError("");
    setRetryFrom(undefined);
    setHint(undefined);
    setAttachment(null);
    if (focusResponse) focusTimerRef.current = window.setTimeout(() => {
      const target = answerFieldRef.current ?? questionHeadingRef.current;
      target?.scrollIntoView({block:"nearest"});
      target?.focus();
      focusTimerRef.current = null;
    },0);
  };

  return <section className={styles.assignments} aria-labelledby="academy-assignments-title">
    <h2 id="academy-assignments-title" tabIndex={-1}>{wording("ASKWISE 作业", "ASKWISE assignments")}</h2>
    {workspace === "student" ? <>
      <label>
        {wording("已发布作业", "Published work")}
        <select value={selected} disabled={saving || recording} onChange={event => {
          selectStudentAssignment(event.target.value);
        }}>
          <option value="">{wording("选择作业", "Choose an assignment")}</option>
          {assignments.map(item => <option key={item.id} value={item.id}>{item.title}
            {assignments.some(other=>other.id!==item.id && other.title===item.title)
              ? wording(` · 第 ${item.version} 版`, ` · Version ${item.version}`) : ""}
          </option>)}
        </select>
      </label>
      <button type="button" disabled={saving || recording} onClick={() => {
        cancelStudentRequest();
        if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
        setAssignments([]);setStudentMistakeReviewEnabled(false);setRefreshVersion(value => value+1);
        setRetryFrom(undefined);setHint(undefined);setAttachment(null);setResult("");
      }}>{wording("刷新作业", "Refresh assignments")}</button>
      {task && <form key={`response:${task.id}:${task.versionId}:${studentAttempt ?? "new"}:${retryFrom ?? "saved"}`}
        onSubmit={event => void handle(event,async (form,request,signal) => {
        if (recording || (studentAttempt !== null && retryFrom !== studentAttempt)) return;
        if (mediaSubmissionEnabled && attachment) {
          if (attachment.size>8*1024*1024) throw new Error("BODY_TOO_LARGE");
          const response = field(form,"answer");
          const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await attachment.arrayBuffer())),
            byte => byte.toString(16).padStart(2,"0")).join("");
          const previousAttemptId = retryFrom ?? "";
          if (signal?.aborted) return;
          const payload = new FormData();
          payload.set("assignmentId",task.id);
          payload.set("versionId",task.versionId);
          payload.set("previousAttemptId",previousAttemptId);
          payload.set("requestId",request("submit-media",{
            assignmentId:task.id,versionId:task.versionId,previousAttemptId,response,digest,
          }));
          payload.set("response",response);
          payload.set("media",attachment);
          const result = await fetch("/api/academy/assignments/submit-media",{
            method:"POST",body:payload,cache:"no-store",credentials:"same-origin",signal,
          });
          const submitted = await result.json();
          if (!result.ok) throw new Error(submitted.error ?? "ACADEMY_MEDIA_UNAVAILABLE");
          if (signal?.aborted) return;
          setAssignments(current => current.map(item => item.id === task.id
            ? {...item,latestAttemptId:submitted.attemptId} : item));
          setAttachment(null);
          setRetryFrom(undefined);
          setHint(undefined);
          setMediaRevision(value => value+1);
          setResult(wording("附件已提交：","Attachment submitted with attempt reference ")+submitted.attemptId);
          return;
        }
        const value = field(form,"finalValue");
        const unit = field(form,"finalUnit").trim();
        const answer = {response:field(form,"answer"), ...(value && unit ? {finalValue:Number(value),finalUnit:unit} : {})};
        if (!!value !== !!unit) throw new Error("ANSWER_FIELDS_REQUIRED");
        const payload = {assignmentId:task.id,versionId:task.versionId,previousAttemptId:retryFrom ?? null,answer};
        const outcome = await academy<{attemptId:string}>("/assignments/submit", {
          ...payload,requestId:request("submit",payload),
        },signal);
        if (signal?.aborted) return;
        setAssignments(current => current.map(item => item.id === task.id
          ? {...item,latestAttemptId:outcome.attemptId} : item));
        setRetryFrom(undefined);
        setHint(undefined);
        setResult(wording("作答已提交：", "Submitted with attempt reference ")+outcome.attemptId);
      })}>
        <h3 ref={questionHeadingRef} tabIndex={-1}>{task.title}</h3>
        {task.lessonPlan ? <AcademyClassroomPlan locale={locale} plan={task.lessonPlan} question={task.question}/>
          : <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{task.question}</p>}
        {(!studentAttempt || retryFrom === studentAttempt) && <>
          <label>{wording("你的独立作答", "Your independent response")}<textarea ref={answerFieldRef} name="answer"
            required={!attachment} maxLength={5000} disabled={saving || recording}/></label>
          {mediaSubmissionEnabled && <AttachmentFields locale={locale} disabled={saving} recording={recording}
            file={attachment} onChange={setAttachment} onActivityChange={setRecording}/>}
          <label>{wording("最终数值（适用时）", "Final number, if applicable")}<input name="finalValue" type="number"
            step="any" disabled={!!attachment || saving || recording}/></label>
          <label>{wording("单位（适用时）", "Unit, if applicable")}<input name="finalUnit" maxLength={50}
            disabled={!!attachment || saving || recording}/></label>
          <button disabled={saving || recording}>{studentAttempt
            ? wording("提交重试", "Submit revision") : wording("提交作答", "Submit response")}</button>
        </>}
      </form>}
      {studentAttempt && <>
        <p>{wording("最近一次作答已保存。", "Your latest response is saved.")}</p>
        <form key={`hint:${task?.id}:${studentAttempt}`} onSubmit={event => void handle(event,async (_form,_request,signal) => {
          const current = await academy<{level:number;hint:string|null}>("/attempts/hint",{attemptId:studentAttempt},signal);
          if (signal?.aborted) return;
          setHint(current);
          if (current.level > 0) setRetryFrom(studentAttempt);
        })}><button disabled={saving || recording}>{wording("请求提示", "Request a hint")}</button></form>
        {retryFrom !== studentAttempt && <button type="button" disabled={saving || recording} onClick={() => {
          setRetryFrom(studentAttempt);setAttachment(null);setResult("");setError("");
        }}>{wording("独立重试", "Try again")}</button>}
      </>}
      {hint && <p role="status">{hint.hint ?? wording("目前无提示，请等待教师复核。", "No hint is available. Wait for teacher review.")}</p>}
      {task && studentFeedbackEnabled &&
        <StudentPublishedFeedback key={`feedback:${task.id}:${task.versionId}`} locale={locale} assignmentId={task.id}/>}
      {task && mediaSubmissionEnabled &&
        <StudentMediaHistory key={`media:${task.id}:${mediaRevision}`} locale={locale} assignmentId={task.id}/>}
      {studentMistakeReviewEnabled && <StudentMistakeReview key={`mistake-review:${refreshVersion}`} locale={locale}
        refreshKey={refreshVersion} disabled={saving || recording} onReview={item => selectStudentAssignment(item.assignmentId,true)}/>}
    </> : <>
      <button type="button" onClick={() => {
        setTeacher(undefined);setAttempt(undefined);setReview("");setSuggestion(undefined);setError("");
        setRefreshVersion(value => value+1);
      }} disabled={saving}>{wording("刷新教师工作区", "Refresh teacher workspace")}</button>
      <label>{wording("授权名册", "Authorized roster")}
        <select value={rosterKey} disabled={saving || !teacher} onChange={event => {
          setRosterKey(event.target.value);
          loadExercise();
        }}>
          <option value="">{wording("选择班级和学生", "Choose a class and student")}</option>
          {teacher?.roster.map(item => {
            const key = `${item.classId}:${item.enrollmentId}`;
            return <option key={key} value={key}>{item.classLabel} · {item.studentName}</option>;
          })}
        </select>
      </label>
      {teacher?.roster.length === 0 && <p>{wording("当前没有可分派的学生。", "No students are available for assignment.")}</p>}
      {rosterTarget && <TeacherLessonGuide key={rosterKey} locale={locale}
        classId={rosterTarget.classId} enrollmentId={rosterTarget.enrollmentId}/>}
      <form onSubmit={event => void handle(event,async (form,request) => {
        if (!rosterTarget) throw new Error("ASSIGNMENT_ACCESS_DENIED");
        const expected = field(form,"expectedValue");
        const expectedUnit = field(form,"expectedUnit").trim();
        const retryPrompt = field(form,"retryPrompt").trim();
        const historical = field(form,"historical");
        const numeric = !!(expected || expectedUnit || retryPrompt);
        if (historical && numeric) throw new Error("RUBRIC_CHOICE_REQUIRED");
        if (numeric && (!expected || !expectedUnit || !retryPrompt || !Number.isFinite(Number(expected)))) {
          throw new Error("RUBRIC_FIELDS_REQUIRED");
        }
        const basis = numeric ? {kind:"reviewed-number",expectedValue:Number(expected),expectedUnit,retryPrompt}
          : historical ? {kind:"historical-topic",exercise:historical}
          : {kind:"teacher-review"};
        const maxPoints = field(form,"maxPoints");
        const criteria = field(form,"criteria").trim();
        const rubric = {...basis,...(maxPoints ? {maxPoints:Number(maxPoints)} : {}),...(criteria ? {criteria} : {})};
        const prompt = field(form,"question");
        const lessonPlan = plannedDraft?.question===prompt ? plannedDraft.lessonPlan : undefined;
        const payload = {courseVersionId:rosterTarget.courseVersionId,key:exerciseDraft.key,
          title:field(form,"title"),prompt,version:revision ? revision.version+1 : 1,rubric,
          ...(lessonPlan ? {lessonPlan} : {})};
        const exerciseId = revision?.exerciseId ?? request("exercise",payload);
        const draft = await academy<{versionId:string;version:number}>("/exercises/create",{
          ...payload,exerciseId,versionId:request("version",{exerciseId,...payload}),
        });
        setRevision({exerciseId,versionId:draft.versionId,version:draft.version,key:payload.key,
          title:payload.title,question:payload.prompt,rubric,lessonPlan});
        setPlannedDraft(lessonPlan ? {question:prompt,lessonPlan} : undefined);
        setVersion(draft.versionId);
        setVersionCourse(rosterTarget.courseVersionId);
        setExerciseRefresh(value=>value+1);
        setResult(wording("题目版本已保存。", "Exercise version saved."));
      })}>
        <h3>{wording("创建题目", "Create an exercise")}</h3>
        <label>{wording("已有题目", "Existing exercise")}
          <select disabled={saving || !rosterTarget} value={revision?.exerciseId ?? ""} onChange={event=>
            loadExercise(exerciseVersions?.exercises.find(item=>item.exerciseId===event.target.value))}>
            <option value="">{wording("创建新题目", "Create a new exercise")}</option>
            {exerciseVersions?.courseId===courseId && exerciseVersions?.exercises.map(item=>
              <option key={`${item.exerciseId}:${item.versionId}`} value={item.exerciseId}>
                {item.title} · {wording(`第 ${item.version} 版`, `Version ${item.version}`)}
              </option>)}
          </select>
        </label>
        <div aria-label={wording("课程练习模板", "Lesson practice templates")}>
          {lesson09.map((preset,index) => <button key={preset.key} type="button" disabled={saving} onClick={() => {
            loadExercise();
            setExerciseDraft({...emptyExercise,...preset});
            setPlannedDraft(preset);
          }}>{index===0 ? wording("第09课课堂练习（60分钟）", "Lesson 09 class template (60 min)") : wording("第09课课后作业（30分钟）", "Lesson 09 homework template (30 min)")}</button>)}
        </div>
        <label>{wording("题目标识", "Exercise key")}<input name="key" value={exerciseDraft.key} onChange={event=>updateDraft("key",event.target.value)} readOnly={!!revision} required maxLength={200}/></label>
        <label>{wording("标题", "Title")}<input name="title" value={exerciseDraft.title} onChange={event=>updateDraft("title",event.target.value)} required maxLength={300}/></label>
        <label>{wording("题目", "Question")}<textarea name="question" value={exerciseDraft.question} onChange={event=>updateDraft("question",event.target.value)} required maxLength={5000}/></label>
        <label>{wording("复用 ASKWISE 题型", "Reuse an ASKWISE topic")}
          <select name="historical" value={exerciseDraft.historical} onChange={event=>updateDraft("historical",event.target.value)}>
            <option value="">{wording("不用已有题型", "None")}</option>
            <option value="ELLIPSE_VIETA">{wording("数学：椭圆与韦达", "Mathematics: ellipse and Vieta")}</option>
            <option value="POLITICS_CONCEPT_COMPARISON">{wording("政治：联系与矛盾概念辨析", "Politics: concept comparison")}</option>
          </select>
        </label>
        <details><summary>{wording("数值题审核标准（可选）", "Numeric rubric (optional)")}</summary>
          <label>{wording("标准数值", "Expected number")}<input name="expectedValue" type="number" step="any" value={exerciseDraft.expectedValue} onChange={event=>updateDraft("expectedValue",event.target.value)}/></label>
          <label>{wording("标准单位", "Expected unit")}<input name="expectedUnit" maxLength={50} value={exerciseDraft.expectedUnit} onChange={event=>updateDraft("expectedUnit",event.target.value)}/></label>
          <label>{wording("复练提示", "Practice prompt")}<input name="retryPrompt" maxLength={400} value={exerciseDraft.retryPrompt} onChange={event=>updateDraft("retryPrompt",event.target.value)}/></label>
        </details>
        <label>{wording("满分（可选）", "Maximum points (optional)")}<input name="maxPoints" type="number" min={1} max={1000}
          step={1} value={exerciseDraft.maxPoints} onChange={event=>updateDraft("maxPoints",event.target.value)}/></label>
        <label>{wording("私有评分标准（可选）", "Private grading criteria (optional)")}<textarea name="criteria" maxLength={2000}
          value={exerciseDraft.criteria} onChange={event=>updateDraft("criteria",event.target.value)}/></label>
        <button disabled={saving || !rosterTarget}>
          {revision ? wording(`保存第 ${revision.version+1} 版`, `Save version ${revision.version+1}`) : wording("保存草稿", "Save draft")}
        </button>
      </form>
      <form onSubmit={event => void handle(event,async (form,request) => {
        if (!rosterTarget || !version || versionCourse !== rosterTarget.courseVersionId) throw new Error("ASSIGNMENT_ACCESS_DENIED");
        const versionId = version;
        const note = field(form,"note");
        await academy("/exercises/review",{versionId,note,requestId:request("check",{versionId,note})});
        const payload = {versionId,classId:rosterTarget.classId,enrollmentId:rosterTarget.enrollmentId};
        const published = await academy<{assignmentId:string}>("/assignments/publish",{
          ...payload,requestId:request("assign",payload),
        });
        setResult(wording("作业已发布：", "Published assignment ")+published.assignmentId);
      })}>
        <h3>{wording("审核并分派", "Review and assign")}</h3>
        <label>{wording("答案审核记录", "Answer review notes")}<textarea name="note" required maxLength={2000}/></label>
        <button disabled={saving || !version || !rosterTarget || versionCourse !== rosterTarget.courseVersionId}>
          {wording("确认审核并发布", "Confirm review and publish")}
        </button>
      </form>
      <form onSubmit={event => void handle(event,async form => {
        setAttempt(undefined);
        setSuggestion(undefined);
        setReview("");
        setReviewDecision("CORRECT");
        const id = field(form,"attemptId");
        setAttempt(await academy(`/attempts/detail?attemptId=${encodeURIComponent(id)}`));
      })}>
        <h3 id="academy-assignment-review" tabIndex={-1}>{wording("读取学生作答", "Read the student's response")}</h3>
        <label>{wording("待反馈作答", "Attempts awaiting feedback")}
          <select name="attemptId" required defaultValue="" disabled={saving || !teacher?.work.length}>
            <option value="">{wording("选择作答", "Choose a response")}</option>
            {teacher?.work.map(item => <option key={item.attemptId} value={item.attemptId}>
              {item.studentName} · {item.exerciseTitle} · {item.courseTitle}
            </option>)}
          </select>
        </label>
        <button disabled={saving || !teacher?.work.length}>{wording("读取作答", "Load response")}</button>
      </form>
      {attempt && <>
        <p>{attempt.answer.response}</p>
        {attempt.media && <MediaAccess locale={locale} attemptId={attempt.attemptId} mediaType={attempt.media.mediaType}/>}
        {attempt.rubric?.criteria && <p style={{whiteSpace:"pre-wrap"}}>
          {wording("私有评分标准", "Private grading criteria")}<br/>{attempt.rubric.criteria}
        </p>}
        {attempt.rubric?.expectedValue !== undefined && <p>{wording("参考答案", "Reference answer")}{" "}
          {attempt.rubric.expectedValue} {attempt.rubric.expectedUnit}</p>}
        <form onSubmit={event => void handle(event,async (_form,request) => {
          const payload = {attemptId:attempt.attemptId};
          const output = await academy<{suggestion:{source:string;nextPractice?:string|null}}>("/attempts/suggest",{
            ...payload,requestId:request("suggest",payload),
          });
          setSuggestion(output.suggestion);
        })}><button disabled={saving}>{wording("生成 ASKWISE 建议", "Generate ASKWISE suggestion")}</button></form>
        {suggestion && <p>{wording("建议供教师复核。", "Suggestion for teacher review.")} {suggestion.nextPractice}</p>}
        <form key={`review:${attempt.attemptId}`} onSubmit={event => void handle(event,async (form,request) => {
          const decision = field(form,"decision") as typeof flags[number];
          const mistakeReason = field(form,"mistakeReason").trim();
          const payload = {attemptId:attempt.attemptId,versionId:attempt.versionId,
          decision,summary:field(form,"summary"),
          ...(attempt.rubric?.maxPoints ? {points:Number(field(form,"points"))} : {}),
          ...(teacherMistakeReviewEnabled && decision !== "CORRECT" && mistakeReason ? {mistakeReason} : {})};
        const reviewed = await academy<{reviewId:string}>("/attempts/review",{...payload,requestId:request("review",payload)});
        setReview(reviewed.reviewId);
        setResult(wording("已保存教师评语。发布后家长才可查看。", "Teacher review saved. Guardian visibility begins after publication."));
      })}>
        <h3>{wording("审核作答", "Review an attempt")}</h3>
        <label>{wording("评阅结果", "Decision")}<select name="decision" value={reviewDecision}
          onChange={event => setReviewDecision(event.target.value as typeof flags[number])}>
          {flags.map((value,index) => <option key={value} value={value}>{en ? ["Correct","Needs revision","Incorrect"][index] : ["正确","需订正","错误"][index]}</option>)}
        </select></label>
        {attempt.rubric?.maxPoints && <label>{wording(`得分（满分 ${attempt.rubric.maxPoints}）`, `Points (out of ${attempt.rubric.maxPoints})`)}
          <input name="points" type="number" min={0} max={attempt.rubric.maxPoints} step={1} required/>
        </label>}
        <label>{wording("正式反馈", "Official feedback")}<textarea name="summary" required maxLength={1200}/></label>
        {teacherMistakeReviewEnabled && <label>{wording("给学生的错因说明（可选）", "Mistake reason for student (optional)")}
          <textarea name="mistakeReason" maxLength={500} disabled={saving || reviewDecision === "CORRECT"}/>
        </label>}
        <button disabled={saving}>{wording("保存教师反馈", "Save teacher review")}</button>
      </form></>}
      {review && <form onSubmit={event => void handle(event,async (_form,request) => {
        await academy("/reviews/publish",{reviewId:review,requestId:request("publish",{review})});
        setAttempt(undefined);
        setReviewDecision("CORRECT");
        setReview("");
        setSuggestion(undefined);
        setRefreshVersion(value => value+1);
        setResult(wording("教师反馈已发布。", "Teacher feedback published."));
      })}><button disabled={saving}>{wording("发布正式反馈", "Publish official feedback")}</button></form>}
    </>}
    {result && <p role="status">{result}</p>}
    {error && <p role="alert">{messages?.[en ? 1 : 0] ?? (error === "RUBRIC_FIELDS_REQUIRED"
      ? wording("请填写标准数值、单位及复练提示。", "Enter the expected number, unit and practice prompt.")
      : error === "RUBRIC_CHOICE_REQUIRED"
      ? wording("请选择已有题型或数值审核标准。", "Choose an existing topic or a numeric rubric.")
      : error === "ANSWER_FIELDS_REQUIRED"
      ? wording("请同时填写数值和单位。", "Enter both the number and unit.")
      : wording("服务暂不可用，请稍后重试。", "The service is unavailable. Try again later."))}</p>}
  </section>;
}
