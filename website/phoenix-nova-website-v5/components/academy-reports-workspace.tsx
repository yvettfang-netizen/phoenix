"use client";

import {useCallback, useEffect, useRef, useState, type FormEvent} from "react";
import {academyRequestId} from "../lib/academy-request-id";
import styles from "./academy-online-workspace.module.css";

type Locale = "zh" | "en";
type ReportKind = "AFTER_CLASS" | "STAGE";
type ReportStatus = "DRAFT" | "SUBMITTED" | "PUBLISHED" | "RETRACTED";
type TransitionAction = "SUBMIT" | "PUBLISH" | "RETRACT";

type CompletedLesson = {slotId: string; startsAt: string};
type AcademyClass = {
  enrollmentId: string;
  classId: string;
  studentName: string;
  courseTitle: string;
  completedLessons: CompletedLesson[];
};
type ReportRecord = {
  id: string;
  kind: ReportKind;
  studentName: string;
  courseTitle: string;
  label: string;
  summary: string;
  status: ReportStatus;
  canSubmit: boolean;
  canPublish: boolean;
  canRetract: boolean;
};
type ReportsWorkspacePayload = {
  reviewer: boolean;
  classes: AcademyClass[];
  records: ReportRecord[];
};

const AFTER_CLASS_SUMMARY_LIMIT = 2000;
const STAGE_SUMMARY_LIMIT = 4000;
const PERIOD_LIMIT = 60;

const statusLabels: Record<ReportStatus, [string, string]> = {
  DRAFT: ["草稿", "Draft"],
  SUBMITTED: ["待审核", "Submitted"],
  PUBLISHED: ["已发布", "Published"],
  RETRACTED: ["已撤回", "Retracted"],
};

function academyErrorCode(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("error" in payload)) return "ACADEMY_UNAVAILABLE";
  const error = (payload as {error?: unknown}).error;
  return typeof error === "string" ? error : "ACADEMY_UNAVAILABLE";
}

async function academy<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/academy${path}`, {
    cache: "no-store",
    credentials: "same-origin",
    signal,
    ...(body
      ? {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify(body),
        }
      : {}),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }
  if (!response.ok) throw new Error(academyErrorCode(payload));
  return payload as T;
}

function parseWorkspace(payload: unknown): ReportsWorkspacePayload {
  if (!payload || typeof payload !== "object") throw new Error("ACADEMY_UNAVAILABLE");
  const value = payload as Partial<ReportsWorkspacePayload>;
  if (!Array.isArray(value.classes) || !Array.isArray(value.records)) {
    throw new Error("ACADEMY_UNAVAILABLE");
  }
  return {
    reviewer: value.reviewer === true,
    classes: value.classes as AcademyClass[],
    records: value.records as ReportRecord[],
  };
}

function displayDate(value: string, locale: Locale) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(locale === "zh" ? "zh-CN" : "en-US");
}

function failureText(locale: Locale, code: string, refreshing: boolean) {
  if (code === "AUTH_REQUIRED") {
    return locale === "zh" ? "请重新登录后继续。" : "Sign in again to continue.";
  }
  if (code === "ACADEMY_REPORT_ACCESS_DENIED") {
    return locale === "zh" ? "当前会话无权访问该记录。" : "This session cannot access the record.";
  }
  if (code === "ACADEMY_REPORT_CONFLICT") {
    return locale === "zh" ? "已有草稿或记录状态已变化，请刷新后核对。"
      : "A draft already exists or the record has changed. Refresh to check it.";
  }
  if (refreshing) {
    return locale === "zh" ? "报告工作区刷新失败，请稍后重试。" : "The reports workspace could not be refreshed. Try again shortly.";
  }
  return locale === "zh"
    ? "教学记录暂不可用。" : "Teaching records are temporarily unavailable.";
}

export function AcademyReportsWorkspace({locale}: {locale: Locale}) {
  const en = locale === "en";
  const wording = (zh: string, english: string) => (en ? english : zh);
  const [workspace, setWorkspace] = useState<ReportsWorkspacePayload>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [summaries, setSummaries] = useState<Record<string, string>>({});
  const [periods, setPeriods] = useState<Record<string, string>>({});
  const [selectedClass,setSelectedClass] = useState("");
  const [selectedLesson,setSelectedLesson] = useState("");
  const pendingRead = useRef<AbortController|null>(null);
  const draftIds = useRef(new Map<string, string>());
  const transitionRequestIds = useRef(new Map<string, string>());

  const loadWorkspace = useCallback(async () => {
    pendingRead.current?.abort();
    setWorkspace(undefined);
    if (document.visibilityState!=="visible") return;
    const controller = new AbortController();
    pendingRead.current = controller;
    const {signal} = controller;
    setLoading(true);
    try {
      const payload = await academy<unknown>("/reports/workspace", undefined, signal);
      if (signal?.aborted) return;
      setWorkspace(parseWorkspace(payload));
      setLoadError("");
    } catch (cause) {
      if (signal?.aborted) return;
      setLoadError(cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const refresh = () => {void loadWorkspace();};
    const clear = () => {pendingRead.current?.abort();setWorkspace(undefined);};
    const initialLoad = setTimeout(refresh,0);
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("pagehide",clear);
    window.addEventListener("pageshow",refresh);
    const timer = setInterval(refresh,30000);
    return () => {
      pendingRead.current?.abort();
      clearTimeout(initialLoad);
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("pagehide",clear);
      window.removeEventListener("pageshow",refresh);
    };
  }, [loadWorkspace]);

  const stableDraftId = (key: string) => {
    const existing = draftIds.current.get(key);
    if (existing) return existing;
    const id = academyRequestId();
    if (draftIds.current.size>=32) draftIds.current.clear();
    draftIds.current.set(key, id);
    return id;
  };

  const stableTransitionRequestId = (key: string) => {
    const existing = transitionRequestIds.current.get(key);
    if (existing) return existing;
    const requestId = academyRequestId();
    if (transitionRequestIds.current.size>=64) transitionRequestIds.current.clear();
    transitionRequestIds.current.set(key, requestId);
    return requestId;
  };

  const updateSummary = (key: string, value: string, limit: number) => {
    setSummaries(current => ({...current, [key]: value.slice(0, limit)}));
  };

  const updatePeriod = (key: string, value: string) => {
    setPeriods(current => ({...current, [key]: value.slice(0, PERIOD_LIMIT)}));
  };

  const showActionError = (cause:unknown) => {
    const code = cause instanceof Error ? cause.message : "ACADEMY_UNAVAILABLE";
    if (code==="AUTH_REQUIRED" || code==="ACADEMY_REPORT_ACCESS_DENIED") {
      pendingRead.current?.abort();
      setWorkspace(undefined);
      setLoading(false);
    }
    setActionError(code);
  };

  const saveAfterClass = async (
    event: FormEvent<HTMLFormElement>,
    item: AcademyClass,
    lesson: CompletedLesson,
    key: string,
  ) => {
    event.preventDefault();
    if (busyKey) return;
    const input = {
      kind: "AFTER_CLASS" as const,
      enrollmentId: item.enrollmentId,
      summary: (summaries[key] ?? "").trim(),
      slotId: lesson.slotId,
    };
    const payload = {...input,id:stableDraftId(JSON.stringify(input))};
    setBusyKey(`save:${key}`);
    setActionError("");
    setStatusMessage("");
    try {
      await academy<unknown>("/reports/save", payload);
      setSummaries(current=>({...current,[key]:""}));
      setStatusMessage(wording("课后卡草稿已保存。", "After-class card draft saved."));
      await loadWorkspace();
    } catch (cause) {
      showActionError(cause);
    } finally {
      setBusyKey("");
    }
  };

  const saveStage = async (event: FormEvent<HTMLFormElement>, item: AcademyClass, key: string) => {
    event.preventDefault();
    if (busyKey) return;
    const input = {
      kind: "STAGE" as const,
      enrollmentId: item.enrollmentId,
      summary: (summaries[key] ?? "").trim(),
      period: (periods[key] ?? "").trim(),
    };
    const payload = {...input,id:stableDraftId(JSON.stringify(input))};
    setBusyKey(`save:${key}`);
    setActionError("");
    setStatusMessage("");
    try {
      await academy<unknown>("/reports/save", payload);
      setSummaries(current=>({...current,[key]:""}));
      setPeriods(current=>({...current,[key]:""}));
      setStatusMessage(wording("阶段报告草稿已保存。", "Stage report draft saved."));
      await loadWorkspace();
    } catch (cause) {
      showActionError(cause);
    } finally {
      setBusyKey("");
    }
  };

  const transition = async (record: ReportRecord, action: TransitionAction) => {
    if (busyKey) return;
    const key = `transition:${record.kind}:${record.id}:${action}`;
    const payload = {
      id: record.id,
      kind: record.kind,
      action,
      requestId: stableTransitionRequestId(key),
    };
    setBusyKey(key);
    setActionError("");
    setStatusMessage("");
    try {
      const output = await academy<{id: string; status: ReportStatus; replayed: boolean}>("/reports/transition", payload);
      setStatusMessage(output.replayed
        ? wording("已确认此前的相同操作。", "The same transition was already accepted.")
        : wording("报告状态已更新。", "Report status updated."));
      await loadWorkspace();
    } catch (cause) {
      showActionError(cause);
    } finally {
      setBusyKey("");
    }
  };

  const classes = workspace?.classes ?? [];
  const records = workspace?.records ?? [];
  const selected = classes.filter(item=>`${item.classId}:${item.enrollmentId}`===selectedClass);
  const completedCards = selected.flatMap(item => item.completedLessons.filter(lesson=>lesson.slotId===selectedLesson).map(lesson => ({
    item,
    lesson,
    key: `AFTER_CLASS:${item.enrollmentId}:${lesson.slotId}`,
  })));
  const reportError = loadError || actionError;
  const reportErrorText = loadError
    ? failureText(locale, loadError, !!workspace)
    : failureText(locale, actionError, true);
  if (!workspace && loadError==="NOT_FOUND") return null;

  return (
    <section className={styles.assignments} aria-label={wording("教学记录与报告", "Teaching records and reports")}>
      <h2>{wording("教学记录与报告", "Teaching records and reports")}</h2>

      <div className={styles.inlineActions}>
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={loading || !!busyKey}
          onClick={() => {
            setStatusMessage("");
            setActionError("");
            void loadWorkspace();
          }}
        >
          {wording("刷新报告工作区", "Refresh reports workspace")}
        </button>
      </div>

      {loading && <p className={styles.feedback} role="status">{wording("正在读取教学记录……", "Loading teaching records…")}</p>}
      {!loading && !workspace && loadError && <p className={styles.error} role="alert">{reportErrorText}</p>}
      {workspace && (
        <>
          {classes.length > 0 && <label className={styles.field}>{wording("学生与课程","Student and course")}
            <select value={selectedClass} disabled={!!busyKey} onChange={event=>{setSelectedClass(event.target.value);setSelectedLesson("");}}>
              <option value="">{wording("请选择","Select")}</option>
              {classes.map(item=><option key={`${item.classId}:${item.enrollmentId}`} value={`${item.classId}:${item.enrollmentId}`}>
                {item.studentName} · {item.courseTitle}
              </option>)}
            </select>
          </label>}

          {selected.length > 0 && <>
              <section className={styles.assignmentSection} aria-label={wording("课后卡", "After-class card")}>
                <h3>{wording("课后卡", "After-class card")}</h3>
                {!selected[0].completedLessons.length ? (
                  <p className={styles.empty}>{wording("暂无已完成课节可记录。", "There are no completed lessons available for a card yet.")}</p>
                ) : <label className={styles.field}>{wording("已完成课节","Completed lesson")}
                  <select value={selectedLesson} disabled={!!busyKey} onChange={event=>setSelectedLesson(event.target.value)}>
                    <option value="">{wording("请选择","Select")}</option>
                    {selected[0].completedLessons.map(lesson=><option key={lesson.slotId} value={lesson.slotId}>
                      {displayDate(lesson.startsAt,locale)}
                    </option>)}
                  </select>
                </label>}
                {completedCards.map(({item, lesson, key}) => {
                  const summary = summaries[key] ?? "";
                  return (
                    <form
                      key={key}
                      className={styles.lesson}
                      aria-label={`${wording("课后卡", "After-class card")} · ${item.studentName}`}
                      onSubmit={event => { void saveAfterClass(event, item, lesson, key); }}
                    >
                      <h4>{wording("课后卡", "After-class card")}</h4>
                      <dl className={styles.lessonMeta}>
                        <div><dt>{wording("学生", "Student")}</dt><dd>{item.studentName}</dd></div>
                        <div><dt>{wording("课程", "Course")}</dt><dd>{item.courseTitle}</dd></div>
                        <div><dt>{wording("已完成课节", "Completed lesson")}</dt><dd><time dateTime={lesson.startsAt}>{displayDate(lesson.startsAt, locale)}</time></dd></div>
                      </dl>
                      <label className={styles.field}>
                        <span>{wording("课后摘要", "After-class summary")}</span>
                        <textarea
                          name={`after-class-summary-${key}`}
                          value={summary}
                          maxLength={AFTER_CLASS_SUMMARY_LIMIT}
                          required
                          onChange={event => updateSummary(key, event.target.value, AFTER_CLASS_SUMMARY_LIMIT)}
                        />
                        <small>{summary.length}/{AFTER_CLASS_SUMMARY_LIMIT}</small>
                      </label>
                      <button type="submit" className={styles.primaryButton} disabled={!!busyKey}>
                        {wording("保存草稿", "Save draft")}
                      </button>
                    </form>
                  );
                })}
              </section>

              <section className={styles.assignmentSection} aria-label={wording("阶段报告", "Stage report")}>
                <h3>{wording("阶段报告", "Stage report")}</h3>
                {selected.map(item => {
                  const key = `STAGE:${item.enrollmentId}`;
                  const period = periods[key] ?? "";
                  const summary = summaries[key] ?? "";
                  return (
                    <form
                      key={key}
                      className={styles.lesson}
                      aria-label={`${wording("阶段报告", "Stage report")} · ${item.studentName}`}
                      onSubmit={event => { void saveStage(event, item, key); }}
                    >
                      <h4>{wording("阶段报告", "Stage report")}</h4>
                      <dl className={styles.lessonMeta}>
                        <div><dt>{wording("学生", "Student")}</dt><dd>{item.studentName}</dd></div>
                        <div><dt>{wording("课程", "Course")}</dt><dd>{item.courseTitle}</dd></div>
                      </dl>
                      <label className={styles.field}>
                        <span>{wording("报告周期", "Reporting period")}</span>
                        <input
                          name={`stage-period-${key}`}
                          value={period}
                          maxLength={PERIOD_LIMIT}
                          required
                          onChange={event => updatePeriod(key, event.target.value)}
                        />
                        <small>{period.length}/{PERIOD_LIMIT}</small>
                      </label>
                      <label className={styles.field}>
                        <span>{wording("阶段摘要", "Stage summary")}</span>
                        <textarea
                          name={`stage-summary-${key}`}
                          value={summary}
                          maxLength={STAGE_SUMMARY_LIMIT}
                          required
                          onChange={event => updateSummary(key, event.target.value, STAGE_SUMMARY_LIMIT)}
                        />
                        <small>{summary.length}/{STAGE_SUMMARY_LIMIT}</small>
                      </label>
                      <button type="submit" className={styles.primaryButton} disabled={!!busyKey}>
                        {wording("保存草稿", "Save draft")}
                      </button>
                    </form>
                  );
                })}
              </section>
            </>}

          <section className={styles.assignmentSection} aria-label={wording("已保存报告", "Saved reports")}>
            <h3>{wording("已保存报告", "Saved reports")}</h3>
            {records.length === 0 && <p className={styles.empty}>{wording("暂无已保存报告。", "No saved reports yet.")}</p>}
            {records.map(record => {
              const status = statusLabels[record.status] ?? statusLabels.DRAFT;
              return (
                <article key={`${record.kind}:${record.id}`} className={styles.lesson} aria-label={record.label} data-report-id={record.id}>
                  <h4>{record.label}</h4>
                  <dl className={styles.lessonMeta}>
                    <div><dt>{wording("学生", "Student")}</dt><dd>{record.studentName}</dd></div>
                    <div><dt>{wording("课程", "Course")}</dt><dd>{record.courseTitle}</dd></div>
                    <div><dt>{wording("状态", "Status")}</dt><dd>{en ? status[1] : status[0]}</dd></div>
                  </dl>
                  <p style={{whiteSpace: "pre-wrap", overflowWrap: "anywhere"}}>{record.summary || wording("暂无摘要。", "No summary yet.")}</p>
                  <div className={styles.inlineActions}>
                    {record.canSubmit && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        aria-label={wording("提交审核", "Submit for review")}
                        disabled={!!busyKey}
                        onClick={() => { void transition(record, "SUBMIT"); }}
                      >
                        {wording("提交审核", "Submit for review")}
                      </button>
                    )}
                    {workspace.reviewer && record.canPublish && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        aria-label={wording("发布", "Publish")}
                        disabled={!!busyKey}
                        onClick={() => { void transition(record, "PUBLISH"); }}
                      >
                        {wording("发布", "Publish")}
                      </button>
                    )}
                    {workspace.reviewer && record.canRetract && (
                      <button
                        type="button"
                        className={styles.dangerButton}
                        aria-label={wording("撤回", "Retract")}
                        disabled={!!busyKey}
                        onClick={() => { void transition(record, "RETRACT"); }}
                      >
                        {wording("撤回", "Retract")}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}

      {reportError && !loading && (!loadError || !!workspace) && <p className={styles.error} role="alert">{reportErrorText}</p>}
      {statusMessage && <p className={styles.success} role="status">{statusMessage}</p>}
    </section>
  );
}
