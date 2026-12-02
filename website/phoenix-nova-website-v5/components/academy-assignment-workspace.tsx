"use client";

import {useEffect, useState, type FormEvent} from "react";
import styles from "./academy-online-workspace.module.css";

type Assignment = {id: string; versionId: string; version: number; title: string; question?: string};
type RosterEntry = {classId: string; classLabel: string; courseVersionId: string; enrollmentId: string; studentName: string};
type PendingWork = {attemptId: string; exerciseTitle: string; courseTitle: string; studentName: string; submittedAt: string};
type TeacherWorkspace = {roster: RosterEntry[]; work: PendingWork[]};
type Locale = "zh" | "en";
const uuid7 = () => {
  const time = Date.now().toString(16).padStart(12, "0");
  const salt = crypto.randomUUID();
  return `${time.slice(0,8)}-${time.slice(8)}-7${salt.slice(15,18)}-${salt.slice(19)}`;
};
const flags = ["CORRECT", "NEEDS_REVISION", "INCORRECT"] as const;
// Reusable public-facing prompts only; no student data or teacher answer keys.
const lesson09 = [
  {
    "key": "year8-entry-09-class-v1",
    "title": "Lesson 09 | Class practice (60 min)",
    "question": "Warm-up (5 min): Say how you feel and describe one thing at school.\n\nA. Interview (17 min)\nTell me about something you found difficult to learn. How did you improve? Give a reason and an example. What would you do differently next time?\nIf you disagreed with a classmate during a group project, what would you do? Explain how you would listen and find a solution.\n\nB. Maths (15 min) — show your working.\n1. Find 1/2 of 18.\n2. Find 1/4 of 28.\n3. Find 3/4 of 20.\n4. Find 25% of 40.\n5. Find 50% of 26.\n6. A book costs £20. It has a 10% discount. How much is the discount?\n\nC. Verbal reasoning (15 min) — explain your rule.\n1. Hot : cold :: early : ___\n2. Book : read :: music : ___\n3. Which word is closest to careful: careless, cautious, noisy, hurried?\n4. Seed : plant :: egg : ___\n5. Continue C, F, I, L, ___.\n\nReview (5 min): retry one question with your teacher.\nExit ticket (3 min): What did you learn? What will you practise next?"
  },
  {
    "key": "year8-entry-09-homework-v1",
    "title": "Lesson 09 | Homework (30 min)",
    "question": "A. Speaking (10 min)\nPrepare a 30–45 second answer: Tell me about something you found difficult to learn. How did you improve? Then answer: What would you do differently next time? Write brief notes here; share any recording only through your teacher's approved channel.\n\nB. Maths (10 min) — show your working.\n1. Find 1/2 of 32.\n2. Find 1/4 of 36.\n3. Find 25% of 60.\n\nC. Verbal reasoning (10 min) — explain your rule.\n1. Big : small :: tall : ___\n2. Which does not belong: violin, piano, guitar, carrot?\n3. Continue 5, 10, 15, 20, ___.\n\nReflection: Which question was hardest? What would you like your teacher to explain?"
  }
];
const localizedErrors: Record<string, [string,string]> = {
  ASSIGNMENT_ACCESS_DENIED: ["当前会话无权执行此操作。", "This session cannot perform this action."],
  AUTH_REQUIRED: ["请重新登录后继续。", "Sign in again to continue."],
  ASSIGNMENT_VERSION_CONFLICT: ["作业版本已变化，请刷新后核对。", "Refresh to check the current assignment version."],
  ASSIGNMENT_CHANGE_CONFLICT: ["记录与本次请求冲突，请核对后重试。", "This request conflicts with a saved record. Check it before retrying."],
  ASSIGNMENT_HINT_UNAVAILABLE: ["本题请等教师复核。", "This assignment uses teacher review."],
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

export function AcademyAssignmentWorkspace({locale, workspace}: {locale: Locale; workspace: "teacher"|"student"}) {
  const en = locale === "en";
  const wording = (zh: string, english: string) => en ? english : zh;
  const [exerciseDraft, setExerciseDraft] = useState({key:"",title:"",question:""});
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState("");
  const [version, setVersion] = useState("");
  const [versionCourse, setVersionCourse] = useState("");
  const [teacher, setTeacher] = useState<TeacherWorkspace>();
  const [rosterKey, setRosterKey] = useState("");
  const [review, setReview] = useState("");
  const [attempt, setAttempt] = useState<{attemptId:string;versionId:string;answer:{response?:string}}>();
  const [suggestion, setSuggestion] = useState<{source:string;nextPractice?:string|null}>();
  const [pendingIds,setPendingIds] = useState(() => new Map<string,string>());
  const [studentAttempt,setStudentAttempt] = useState("");
  const [submissionLane,setSubmissionLane] = useState("initial");
  const [hint,setHint] = useState<{level:number;hint:string|null}>();
  const [refreshVersion,setRefreshVersion] = useState(0);
  const rosterTarget = teacher?.roster.find(item => `${item.classId}:${item.enrollmentId}` === rosterKey);
  useEffect(() => {
    if (workspace !== "teacher") return;
    const controller = new AbortController();
    void academy<TeacherWorkspace>("/teacher/workspace", undefined, controller.signal)
      .then(output => {
        if (!controller.signal.aborted) setTeacher(output);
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
    void academy<{assignments: Assignment[]}>("/assignments", undefined, controller.signal)
      .then(output => {
        if (controller.signal.aborted) return;
        setAssignments(output.assignments);
        setError("");
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        setAssignments([]);
        setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
      });
    return () => controller.abort();
  }, [refreshVersion,workspace]);

  const handle = (operation: (form: FormData, request: (key: string, payload: object) => string) => Promise<void>) =>
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setError("");
      setResult("");
      setSaving(true);
      const ledger = new Map(pendingIds);
      const request = (key: string, payload: object) => {
        const fingerprint = key+JSON.stringify(payload);
        let id = ledger.get(fingerprint);
        if (!id) {
          id = uuid7();
          if (ledger.size >= 32) ledger.clear();
          ledger.set(fingerprint,id);
        }
        return id;
      };
      try { await operation(form,request); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE"); }
      finally {setPendingIds(ledger);setSaving(false);}
    };
  const field = (form: FormData, key: string) => String(form.get(key) ?? "");
  const task = assignments.find(item => item.id === selected);
  const messages = localizedErrors[error];

  return <section className={styles.assignments} aria-label={wording("ASKWISE 作业", "ASKWISE assignments")}>
    <h2>{wording("ASKWISE 作业", "ASKWISE assignments")}</h2>
    {workspace === "student" ? <>
      <button type="button" disabled={saving} onClick={() => {setAssignments([]);setRefreshVersion(value => value+1);}}>{wording("刷新作业", "Refresh assignments")}</button>
      <label>
        {wording("已发布作业", "Published work")}
        <select value={selected} disabled={saving} onChange={event => {
          setSelected(event.target.value);setResult("");setStudentAttempt("");setSubmissionLane("initial");setHint(undefined);
        }}>
          <option value="">{wording("选择作业", "Choose an assignment")}</option>
          {assignments.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      {task && <form key={task.id} onSubmit={handle(async (form,request) => {
        const value = field(form,"finalValue");
        const unit = field(form,"finalUnit").trim();
        const answer = {response:field(form,"answer"), ...(value && unit ? {finalValue:Number(value),finalUnit:unit} : {})};
        if (!!value !== !!unit) throw new Error("ANSWER_FIELDS_REQUIRED");
        const payload = {assignmentId:task.id,versionId:task.versionId,answer};
        const outcome = await academy<{attemptId:string}>("/assignments/submit", {
          ...payload,requestId:request("submit:"+submissionLane,payload),
        });
        setStudentAttempt(outcome.attemptId);
        setHint(undefined);
        setResult(wording("作答已提交：", "Submitted with attempt reference ")+outcome.attemptId);
      })}>
        <h3>{task.title}</h3>
        <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{task.question}</p>
        <label>{wording("你的独立作答", "Your independent response")}<textarea name="answer" required maxLength={5000}/></label>
        <label>{wording("最终数值（适用时）", "Final number, if applicable")}<input name="finalValue" type="number" step="any"/></label>
        <label>{wording("单位（适用时）", "Unit, if applicable")}<input name="finalUnit" maxLength={50}/></label>
        <button disabled={saving}>{submissionLane === "initial"
          ? wording("提交作答", "Submit response") : wording("提交重试", "Submit revision")}</button>
      </form>}
      {task && studentAttempt && <form onSubmit={handle(async () => {
        const current = await academy<{level:number;hint:string|null}>("/attempts/hint",{attemptId:studentAttempt});
        setHint(current);
        if (current.level > 0) setSubmissionLane(studentAttempt);
      })}><button disabled={saving}>{wording("请求提示", "Request a hint")}</button></form>}
      {hint && <p role="status">{hint.hint ?? wording("目前无提示，请等待教师复核。", "No hint is available. Wait for teacher review.")}</p>}
    </> : <>
      <button type="button" onClick={() => {
        setTeacher(undefined);setAttempt(undefined);setReview("");setSuggestion(undefined);setError("");
        setRefreshVersion(value => value+1);
      }} disabled={saving}>{wording("刷新教师工作区", "Refresh teacher workspace")}</button>
      <label>{wording("授权名册", "Authorized roster")}
        <select value={rosterKey} disabled={saving || !teacher} onChange={event => setRosterKey(event.target.value)}>
          <option value="">{wording("选择班级和学生", "Choose a class and student")}</option>
          {teacher?.roster.map(item => {
            const key = `${item.classId}:${item.enrollmentId}`;
            return <option key={key} value={key}>{item.classLabel} · {item.studentName}</option>;
          })}
        </select>
      </label>
      {teacher?.roster.length === 0 && <p>{wording("当前没有可分派的学生。", "No students are available for assignment.")}</p>}
      <form onSubmit={handle(async (form,request) => {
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
        const rubric = numeric ? {kind:"reviewed-number",expectedValue:Number(expected),expectedUnit,retryPrompt}
          : historical ? {kind:"historical-topic",exercise:historical}
          : {kind:"teacher-review"};
        const payload = {courseVersionId:rosterTarget.courseVersionId,key:field(form,"key"),
          title:field(form,"title"),prompt:field(form,"question"),version:1,rubric};
        const draft = await academy<{versionId:string}>("/exercises/create",{
          ...payload,exerciseId:request("exercise",payload),versionId:request("version",payload),
        });
        setVersion(draft.versionId);
        setVersionCourse(rosterTarget.courseVersionId);
        setResult(wording("题目版本已保存。", "Exercise version saved."));
      })}>
        <h3>{wording("创建题目", "Create an exercise")}</h3>
        <div aria-label={wording("课程练习模板", "Lesson practice templates")}>
          {lesson09.map((preset,index) => <button key={preset.key} type="button" disabled={saving} onClick={() => {setExerciseDraft({...preset});setVersion("");setVersionCourse("");}}>{index===0 ? wording("第09课课堂练习（60分钟）", "Lesson 09 class template (60 min)") : wording("第09课课后作业（30分钟）", "Lesson 09 homework template (30 min)")}</button>)}
        </div>
        <label>{wording("题目标识", "Exercise key")}<input name="key" value={exerciseDraft.key} onChange={event=>setExerciseDraft(current=>({...current,key:event.target.value}))} required maxLength={200}/></label>
        <label>{wording("标题", "Title")}<input name="title" value={exerciseDraft.title} onChange={event=>setExerciseDraft(current=>({...current,title:event.target.value}))} required maxLength={300}/></label>
        <label>{wording("题目", "Question")}<textarea name="question" value={exerciseDraft.question} onChange={event=>setExerciseDraft(current=>({...current,question:event.target.value}))} required maxLength={5000}/></label>
        <label>{wording("复用 ASKWISE 题型", "Reuse an ASKWISE topic")}
          <select name="historical">
            <option value="">{wording("不用已有题型", "None")}</option>
            <option value="ELLIPSE_VIETA">{wording("数学：椭圆与韦达", "Mathematics: ellipse and Vieta")}</option>
            <option value="POLITICS_CONCEPT_COMPARISON">{wording("政治：联系与矛盾概念辨析", "Politics: concept comparison")}</option>
          </select>
        </label>
        <details><summary>{wording("数值题审核标准（可选）", "Numeric rubric (optional)")}</summary>
          <label>{wording("标准数值", "Expected number")}<input name="expectedValue" type="number" step="any"/></label>
          <label>{wording("标准单位", "Expected unit")}<input name="expectedUnit" maxLength={50}/></label>
          <label>{wording("复练提示", "Practice prompt")}<input name="retryPrompt" maxLength={400}/></label>
        </details>
        <button disabled={saving || !rosterTarget}>{wording("保存草稿", "Save draft")}</button>
      </form>
      <form onSubmit={handle(async (form,request) => {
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
      <form onSubmit={handle(async form => {
        setAttempt(undefined);
        setSuggestion(undefined);
        setReview("");
        const id = field(form,"attemptId");
        setAttempt(await academy(`/attempts/detail?attemptId=${encodeURIComponent(id)}`));
      })}>
        <h3>{wording("读取学生作答", "Read the student's response")}</h3>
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
        <form onSubmit={handle(async (_form,request) => {
          const payload = {attemptId:attempt.attemptId};
          const output = await academy<{suggestion:{source:string;nextPractice?:string|null}}>("/attempts/suggest",{
            ...payload,requestId:request("suggest",payload),
          });
          setSuggestion(output.suggestion);
        })}><button disabled={saving}>{wording("生成 ASKWISE 建议", "Generate ASKWISE suggestion")}</button></form>
        {suggestion && <p>{wording("建议供教师复核。", "Suggestion for teacher review.")} {suggestion.nextPractice}</p>}
      <form onSubmit={handle(async (form,request) => {
        const payload = {attemptId:attempt.attemptId,versionId:attempt.versionId,
          decision:field(form,"decision"),summary:field(form,"summary")};
        const reviewed = await academy<{reviewId:string}>("/attempts/review",{...payload,requestId:request("review",payload)});
        setReview(reviewed.reviewId);
        setResult(wording("已保存教师评语。发布后家长才可查看。", "Teacher review saved. Guardian visibility begins after publication."));
      })}>
        <h3>{wording("审核作答", "Review an attempt")}</h3>
        <label>{wording("评阅结果", "Decision")}<select name="decision">
          {flags.map((value,index) => <option key={value} value={value}>{en ? ["Correct","Needs revision","Incorrect"][index] : ["正确","需订正","错误"][index]}</option>)}
        </select></label>
        <label>{wording("正式反馈", "Official feedback")}<textarea name="summary" required maxLength={1200}/></label>
        <button disabled={saving}>{wording("保存教师反馈", "Save teacher review")}</button>
      </form></>}
      {review && <form onSubmit={handle(async (_form,request) => {
        await academy("/reviews/publish",{reviewId:review,requestId:request("publish",{review})});
        setAttempt(undefined);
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
