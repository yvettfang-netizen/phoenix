"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AoyuWorldArt } from "@/components/aoyu-world-art";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  ExternalLink,
  GraduationCap,
  Link2,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import styles from "./academy-online-workspace.module.css";

export type AcademyWorkspace = "teacher" | "student";
type Locale = "zh" | "en";
type Attendance = "PRESENT" | "ABSENT" | "LATE" | "LEAVE";

type Lesson = {
  id: string;
  startsAt: string;
  endsAt: string;
  timezone?: string;
  classId?: string;
  courseTitle?: string;
};

type CalendarPayload = { lessons?: Lesson[] };
type SchedulingRosterEntry = {
  classId: string;
  classLabel: string;
  studentName: string;
  schedulingCandidate: boolean;
};
type JoinPayload = { lesson?: Lesson; joinUrl?: string };
type CreatePayload = { id?: string };

type RequestError = Error & { status?: number; code?: string };

type Props = {
  locale: Locale;
  workspace: AcademyWorkspace;
  approvedAoyuArt?: boolean;
  embeddedPilot?: boolean;
};

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const text = {
  zh: {
    candidate: "私有非生产候选",
    title: "启明堂线上课堂",
    lead: "在现有凤启家序的授权边界内，连接教师排课和学生进入课堂。",
    teacher: "教师工作区",
    student: "学生工作区",
    teacherTitle: "启明堂｜教师工作区",
    studentTitle: "启明堂｜学生工作区",
    teacherLead: "只显示由服务端授权的班级和课堂；本页面不会创建本地演示记录。",
    studentLead: "先读取当前授权范围内的课堂；如果 scoped 列表不可用，可输入已授权课堂编号。",
    back: "返回教育中心",
    switchToTeacher: "教师入口",
    switchToStudent: "学生入口",
    privateNote: "此页面仍是非生产候选，直到身份、Core、Consent 和 provider binding 完成接线。",
    dateRange: "日期范围",
    from: "开始日期",
    until: "结束日期",
    loadCalendar: "读取排课",
    setAvailability: "设置可用时间",
    settingAvailability: "正在保存可用时间…",
    availabilitySaved: "可用时间已被服务端接受。",
    refresh: "重新读取",
    calendar: "线上课堂日历",
    noLessons: "该范围没有返回已授权课堂。",
    noCalendarYet: "选择日期范围后读取服务端排课。",
    classReference: "已授权学生与班级",
    classReferenceHint: "从名册选择一对一班级和学生。",
    chooseClass: "选择学生与班级",
    noClasses: "当前没有可排课的一对一班级。",
    readClasses: "重新读取名册",
    startTime: "开始时间",
    meetingUrl: "腾讯会议链接",
    meetingHint: "仅接受服务端允许的 meeting.tencent.com 链接。",
    create: "创建课堂",
    creating: "正在提交创建…",
    fixedDuration: "选择 60 或 90 分钟；结束时间由服务端计算。",
    duration: "课堂时长",
    studentCalendar: "学生课堂日历",
    studentCalendarHint: "仅显示当前身份授权范围内的课堂；选择课堂后，页面才会请求进入授权。",
    loadStudentCalendar: "读取我的课堂",
    loadingStudentCalendar: "正在读取我的课堂…",
    noStudentLessons: "该范围没有返回当前身份可见的课堂。",
    todaysLessons: "今日课程",
    loadingTodaysLessons: "正在读取今日课程…",
    noTodaysLessons: "今天没有已授权的课程。",
    unavailableTodaysLessons: "暂时无法读取今日课程，请重新读取我的课堂。",
    selectLesson: "选择课堂",
    lessonReference: "课堂编号",
    lessonReferenceHint: "输入服务端提供的 lesson reference；不会猜测或生成课堂。",
    join: "检查并进入课堂",
    joining: "正在检查授权…",
    joinReady: "已获准进入",
    joinUnavailable: "当前课堂尚未允许进入，或当前身份无权访问。",
    missingListTitle: "Scoped 课堂列表不可用",
    missingListBody: "如果当前 gated API 暂时不能提供学生 scoped list，请从已授权通知或教师提供的课堂编号进入。",
    reschedule: "改期",
    saveReschedule: "保存新时间",
    cancelReschedule: "取消改期",
    cancel: "取消课堂",
    cancelConfirm: "确定取消这节线上课堂吗？此操作会提交到受控服务端。",
    attendance: "出席记录",
    attendancePlaceholder: "选择出席状态",
    saveAttendance: "记录出席",
    present: "出席",
    absent: "缺席",
    late: "迟到",
    leave: "请假",
    authorizedClass: "授权班级",
    timezone: "时区",
    lessonCreated: "创建请求已被服务端接受，课堂编号：",
    lessonRescheduled: "改期请求已被服务端接受。",
    lessonCancelled: "取消请求已被服务端接受。",
    attendanceSaved: "出席记录已被服务端接受。",
    joinLinkReady: "服务端返回了可用的课堂链接。",
    apiNotConnected: "启明堂排课暂不可用，请稍后重试。",
    authRequired: "需要有效的授权会话；当前身份未获准访问此工作区。",
    accessDenied: "当前身份或请求来源没有访问权限。",
    changeRejected: "服务端拒绝了这次变更，可能是冲突、过期或课堂状态不允许。",
    unavailable: "排课服务暂时不可用，请稍后重试。",
    invalidRange: "日期范围必须先于结束日期，且不能超过 31 天。",
    invalidClass: "请选择可排课的学生与班级。",
    invalidLesson: "请输入有效的 lesson reference。",
    invalidMeeting: "请输入 https://meeting.tencent.com/ 下的会议链接。",
    invalidStart: "请选择有效的开始时间。",
    required: "此项为必填。",
    endpointCode: "服务端返回代码：",
  },
  en: {
    candidate: "PRIVATE NONPRODUCTION CANDIDATE",
    title: "Nova Hall online classroom",
    lead: "Connect teacher scheduling and student entry within the existing Family OS authorisation boundary.",
    teacher: "Teacher workspace",
    student: "Student workspace",
    teacherTitle: "Nova Hall | Teacher Workspace",
    studentTitle: "Nova Hall | Student Workspace",
    teacherLead: "Only server-authorised classes and lessons are shown; this page never creates local demo records.",
    studentLead: "Read lessons in the current authorisation scope first; use an authorised lesson reference if the scoped list is unavailable.",
    back: "Back to education",
    switchToTeacher: "Teacher entry",
    switchToStudent: "Student entry",
    privateNote: "This remains a nonproduction candidate until identity, Core, Consent, and provider binding are connected.",
    dateRange: "Date range",
    from: "Start date",
    until: "End date",
    loadCalendar: "Read schedule",
    setAvailability: "Set availability",
    settingAvailability: "Saving availability…",
    availabilitySaved: "The server accepted the availability window.",
    refresh: "Refresh",
    calendar: "Online lesson calendar",
    noLessons: "No authorised lessons were returned for this range.",
    noCalendarYet: "Choose a date range, then read the server schedule.",
    classReference: "Authorised student and class",
    classReferenceHint: "Choose a one-to-one class and student from the roster.",
    chooseClass: "Choose a student and class",
    noClasses: "No one-to-one classes are available for scheduling.",
    readClasses: "Reload roster",
    startTime: "Start time",
    meetingUrl: "Tencent Meeting URL",
    meetingHint: "Only meeting.tencent.com links accepted by the server can be used.",
    create: "Create lesson",
    creating: "Submitting creation…",
    fixedDuration: "Choose 60 or 90 minutes; the server computes the end time.",
    duration: "Lesson duration",
    studentCalendar: "Student lesson calendar",
    studentCalendarHint: "Only lessons in the current authorisation scope are shown; selecting a lesson requests join authorisation.",
    loadStudentCalendar: "Read my lessons",
    loadingStudentCalendar: "Reading my lessons…",
    noStudentLessons: "No lessons visible to this identity were returned for this range.",
    todaysLessons: "Today's lessons",
    loadingTodaysLessons: "Loading today's lessons…",
    noTodaysLessons: "No authorised lessons are scheduled for today.",
    unavailableTodaysLessons: "Today's lessons could not be read; reload my lessons to try again.",
    selectLesson: "Select lesson",
    lessonReference: "Lesson reference",
    lessonReferenceHint: "Enter a lesson reference supplied by the server; none is guessed or generated here.",
    join: "Check authorisation and join",
    joining: "Checking authorisation…",
    joinReady: "Entry authorised",
    joinUnavailable: "This lesson is not currently joinable, or this identity is not authorised.",
    missingListTitle: "Scoped lesson list unavailable",
    missingListBody: "If the current gated API cannot provide the student scoped list, use an authorised notice or a teacher-provided lesson reference.",
    reschedule: "Reschedule",
    saveReschedule: "Save new time",
    cancelReschedule: "Cancel reschedule",
    cancel: "Cancel lesson",
    cancelConfirm: "Cancel this online lesson? The request will be submitted to the controlled server.",
    attendance: "Attendance",
    attendancePlaceholder: "Choose attendance",
    saveAttendance: "Record attendance",
    present: "Present",
    absent: "Absent",
    late: "Late",
    leave: "Leave",
    authorizedClass: "Authorised class",
    timezone: "Timezone",
    lessonCreated: "The server accepted the creation request. Lesson reference: ",
    lessonRescheduled: "The server accepted the reschedule request.",
    lessonCancelled: "The server accepted the cancellation request.",
    attendanceSaved: "The server accepted the attendance record.",
    joinLinkReady: "The server returned an available classroom link.",
    apiNotConnected: "Nova Hall scheduling is unavailable. Try again later.",
    authRequired: "A valid authorised session is required; this identity cannot access the workspace.",
    accessDenied: "This identity or request origin is not allowed.",
    changeRejected: "The server rejected this change, possibly because of a conflict, expiry, or lesson state.",
    unavailable: "The scheduling service is temporarily unavailable. Please try again later.",
    invalidRange: "The date range must end after it starts and cannot exceed 31 days.",
    invalidClass: "Choose an available student and class.",
    invalidLesson: "Enter a valid lesson reference.",
    invalidMeeting: "Enter a meeting link under https://meeting.tencent.com/.",
    invalidStart: "Choose a valid start time.",
    required: "This field is required.",
    endpointCode: "Server response code: ",
  },
} as const;

function t(locale: Locale, key: keyof typeof text.en): string {
  return text[locale][key];
}

function localDateValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function initialRange() {
  const from = new Date();
  const until = new Date(from);
  until.setDate(until.getDate() + 14);
  return { from: localDateValue(from), until: localDateValue(until) };
}

function dateStamp(value: string, end = false): string {
  return new Date(`${value}T${end ? "23:59:59" : "00:00:00"}`).toISOString();
}

function localDateTimeStamp(value: string): string {
  return new Date(value).toISOString();
}

function dateRangeDays(from: string, until: string): number {
  return Math.round((Date.parse(`${until}T00:00:00`) - Date.parse(`${from}T00:00:00`)) / 86_400_000);
}

function formatDateTime(value: string, locale: Locale, timezone?: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      ...(timezone ? { timeZone: timezone } : {}),
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
  }
}

function formatDay(value: string, locale: Locale, timezone?: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-GB", {
      weekday: "long",
      month: "short",
      day: "numeric",
      ...(timezone ? { timeZone: timezone } : {}),
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-GB", { weekday: "long", month: "short", day: "numeric" }).format(date);
  }
}

function dateKeyInTimezone(value: string | Date, timezone?: string): string | null {
  const date = typeof value === "string" ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...(timezone ? { timeZone: timezone } : {}),
    }).formatToParts(date);
    const year = parts.find(part => part.type === "year")?.value;
    const month = parts.find(part => part.type === "month")?.value;
    const day = parts.find(part => part.type === "day")?.value;
    return year && month && day ? `${year}-${month}-${day}` : null;
  } catch {
    return localDateValue(date);
  }
}

function lessonIsToday(lesson: Lesson, now = new Date()): boolean {
  const today = dateKeyInTimezone(now, lesson.timezone);
  if (!today) return false;
  return dateKeyInTimezone(lesson.startsAt, lesson.timezone) === today || dateKeyInTimezone(lesson.endsAt, lesson.timezone) === today;
}

function lessonsForToday(lessons: Lesson[], now = new Date()): Lesson[] {
  return lessons.filter(lesson => lessonIsToday(lesson, now)).sort(lessonSort);
}

function lessonTitle(lesson: Lesson, locale: Locale): string {
  const title = lesson.courseTitle?.trim();
  return title || formatDateTime(lesson.startsAt, locale, lesson.timezone);
}

function apiError(locale: Locale, status: number, code?: string): string {
  if (status === 404 || code === "NOT_FOUND") return t(locale, "apiNotConnected");
  if (status === 401 || code === "AUTH_REQUIRED") return t(locale, "authRequired");
  if (status === 403 || code === "ACCESS_DENIED" || code === "LESSON_ACCESS_DENIED") return t(locale, "accessDenied");
  if (status === 409 || code === "LESSON_CHANGE_REJECTED") return t(locale, "changeRejected");
  return t(locale, "unavailable");
}

async function requestJson<T>(locale: Locale, url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
    });
  } catch {
    throw Object.assign(new Error(t(locale, "unavailable")), { status: 503, code: "NETWORK_ERROR" }) as RequestError;
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const code = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string" ? payload.error : undefined;
    throw Object.assign(new Error(apiError(locale, response.status, code)), { status: response.status, code }) as RequestError;
  }
  return payload as T;
}

function friendlyActionError(locale: Locale, error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return t(locale, "unavailable");
}

function lessonSort(a: Lesson, b: Lesson): number {
  return Date.parse(a.startsAt) - Date.parse(b.startsAt);
}

function validLesson(value: unknown): value is Lesson {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.startsAt === "string" && typeof row.endsAt === "string";
}

function validMeetingUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.origin === "https://meeting.tencent.com" && !url.username && !url.password && !url.hash && /^\/[A-Za-z0-9]/.test(url.pathname);
  } catch {
    return false;
  }
}

function ActionState({ locale, busy, error, notice }: { locale: Locale; busy: boolean; error: string | null; notice: string | null }) {
  return (
    <div className={styles.feedback} aria-live="polite">
      {busy && <p className={styles.busy}><LoaderCircle size={16} aria-hidden="true" className={styles.spin} />{locale === "zh" ? "正在读取受控服务…" : "Reading the controlled service…"}</p>}
      {error && <p className={styles.error} role="alert"><X size={16} aria-hidden="true" />{error}</p>}
      {notice && <p className={styles.success} role="status"><Check size={16} aria-hidden="true" />{notice}</p>}
    </div>
  );
}

export function AcademyOnlineWorkspace({ locale, workspace, approvedAoyuArt = false, embeddedPilot = false }: Props) {
  const isTeacher = workspace === "teacher";
  const heading = isTeacher ? t(locale, "teacherTitle") : t(locale, "studentTitle");
  const roleLead = isTeacher ? t(locale, "teacherLead") : t(locale, "studentLead");
  const workspaceClass = embeddedPilot ? `${styles.workspace} ${styles.embeddedWorkspace}` : styles.workspace;

  return (
    <section className={workspaceClass} aria-labelledby="academy-workspace-title">
      <div className={styles.shell}>
        {!embeddedPilot && <div className={styles.topbar}>
          <Link href={`/${locale}/education`} className={styles.workspaceMark} aria-label={locale === "zh" ? "返回凤启教育" : "Back to Phoenix Education"}>
            <span>PHOENIX NOVA™</span>
            <small>{locale === "zh" ? "启明堂 · 在线课堂" : "Nova Hall · Online learning"}</small>
          </Link>
          <div className={styles.topbarActions}>
            <Link href={`/${locale}/education`} className={styles.textLink} aria-label={t(locale, "back")}><ArrowLeft size={16} aria-hidden="true" /><span>{t(locale, "back")}</span></Link>
            <Link href={`/${locale === "zh" ? "en" : "zh"}/academy/${workspace}`} className={styles.localeLink}>{locale === "zh" ? "EN" : "中文"}</Link>
          </div>
        </div>}

        <header className={styles.hero}>
          <div>
            {!embeddedPilot && <>
              <p className={styles.eyebrow}>{t(locale, "candidate")}</p>
              <p className={styles.kicker}>PHOENIX NOVA™ · {locale === "zh" ? "启明堂" : "NOVA HALL"}</p>
            </>}
            <h1 id="academy-workspace-title">{embeddedPilot ? heading : t(locale, "title")}</h1>
            <p className={styles.lead}>{embeddedPilot ? roleLead : t(locale, "lead")}</p>
          </div>
          {!embeddedPilot && <div className={styles.heroCard} aria-label={heading}>
            <GraduationCap size={30} aria-hidden="true" />
            <strong>{heading}</strong>
            <span>{roleLead}</span>
          </div>}
        </header>

        {!embeddedPilot && <nav className={styles.workspaceNav} aria-label={locale === "zh" ? "工作区切换" : "Workspace switcher"}>
          <Link href={`/${locale}/academy/teacher`} className={isTeacher ? styles.activeNav : undefined} aria-current={isTeacher ? "page" : undefined}>{t(locale, "switchToTeacher")}</Link>
          <Link href={`/${locale}/academy/student`} className={!isTeacher ? styles.activeNav : undefined} aria-current={!isTeacher ? "page" : undefined}>{t(locale, "switchToStudent")}</Link>
        </nav>}

        <nav className={styles.taskNav} aria-label={locale === "zh" ? "常用操作" : "Workspace actions"}>
          {isTeacher ? <>
            <a href="#teacher-create-title">{t(locale, "create")}</a>
            <a href="#academy-assignments-title">{locale === "zh" ? "布置作业" : "Assign work"}</a>
            <a href="#academy-assignment-review">{locale === "zh" ? "评阅作答" : "Review responses"}</a>
            {embeddedPilot && <a href="#nova-reports">{locale === "zh" ? "教学报告" : "Teaching reports"}</a>}
          </> : <>
            <a href="#student-todays-lessons-title">{t(locale, "todaysLessons")}</a>
            <a href="#academy-assignments-title">{locale === "zh" ? "已发布作业" : "Published work"}</a>
          </>}
        </nav>

        {!isTeacher && approvedAoyuArt ? <aside className={styles.aoyuCompanion} data-testid="askwise-aoyu-companion">
          <AoyuWorldArt enabled={approvedAoyuArt} locale={locale} variant="companion" />
          <div><p>{locale === "zh" ? "ASKWISE · 学习伙伴" : "ASKWISE · LEARNING COMPANION"}</p><strong>{locale === "zh" ? "鳌鱼 · 问思洲" : "Aoyu · ASKWISE"}</strong></div>
        </aside> : null}

        {isTeacher ? <TeacherWorkspace locale={locale} /> : <StudentWorkspace locale={locale} />}

        {!embeddedPilot && <aside className={styles.privateNote} role="note">
          <LockKeyhole size={17} aria-hidden="true" />
          <span>{t(locale, "privateNote")}</span>
        </aside>}
      </div>
    </section>
  );
}

function TeacherWorkspace({ locale }: { locale: Locale }) {
  const [range, setRange] = useState({ from: "", until: "" });
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [availabilityNotice, setAvailabilityNotice] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({ classId: "", startsAt: "", meetingUrl: "", durationMinutes: 60 });
  const [roster, setRoster] = useState<SchedulingRosterEntry[]>();
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [rosterReload, setRosterReload] = useState(0);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState("");
  const [attendance, setAttendance] = useState<Record<string, Attendance | "">>({});
  const initialLoad = useRef(false);

  const loadCalendar = useCallback(async (nextRange = range) => {
    setLoadState("loading");
    setLoadError(null);
    try {
      const query = new URLSearchParams({ from: dateStamp(nextRange.from), until: dateStamp(nextRange.until, true) });
      const payload = await requestJson<CalendarPayload>(locale, `/api/academy/lessons/calendar?${query.toString()}`);
      setLessons(Array.isArray(payload.lessons) ? payload.lessons.filter(validLesson).sort(lessonSort) : []);
      setLoadState("ready");
    } catch (error) {
      setLessons([]);
      setLoadState("error");
      setLoadError(friendlyActionError(locale, error));
    }
  }, [locale, range]);

  useEffect(() => {
    if (initialLoad.current) return;
    initialLoad.current = true;
    const nextRange = initialRange();
    setRange(nextRange);
    void loadCalendar(nextRange);
  }, [loadCalendar]);

  useEffect(() => {
    const controller = new AbortController();
    void requestJson<{roster: SchedulingRosterEntry[]}>(locale, "/api/academy/teacher/workspace", {signal: controller.signal})
      .then(payload => {
        if (!controller.signal.aborted) setRoster(payload.roster.filter(row => row.schedulingCandidate));
      })
      .catch(error => {
        if (!controller.signal.aborted) setRosterError(friendlyActionError(locale, error));
      });
    return () => controller.abort();
  }, [locale, rosterReload]);

  const groupedLessons = useMemo(() => {
    const groups = new Map<string, Lesson[]>();
    lessons.forEach(lesson => {
      const key = new Date(lesson.startsAt).toISOString().slice(0, 10);
      groups.set(key, [...(groups.get(key) ?? []), lesson]);
    });
    return [...groups.entries()];
  }, [lessons]);

  const runAction = async (key: string, work: () => Promise<void>) => {
    setAction(key);
    setActionError(null);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      setActionError(friendlyActionError(locale, error));
    } finally {
      setAction(null);
    }
  };

  const submitRange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!range.from || !range.until || dateRangeDays(range.from, range.until) < 0 || dateRangeDays(range.from, range.until) > 31) {
      setLoadError(t(locale, "invalidRange"));
      return;
    }
    void loadCalendar(range);
  };

  const setAvailability = () => {
    if (!range.from || !range.until || dateRangeDays(range.from, range.until) < 0 || dateRangeDays(range.from, range.until) > 31) {
      setAvailabilityError(t(locale, "invalidRange"));
      setAvailabilityNotice(null);
      return;
    }
    setAction("availability");
    setAvailabilityError(null);
    setAvailabilityNotice(null);
    void requestJson<{ ok: true }>(locale, "/api/academy/lessons/availability", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: dateStamp(range.from), until: dateStamp(range.until, true) }),
    })
      .then(() => setAvailabilityNotice(t(locale, "availabilitySaved")))
      .catch(error => setAvailabilityError(friendlyActionError(locale, error)))
      .finally(() => setAction(null));
  };

  const submitCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!roster?.some(row => row.classId === createForm.classId)) {
      setActionError(t(locale, "invalidClass"));
      return;
    }
    if (!createForm.startsAt) {
      setActionError(t(locale, "invalidStart"));
      return;
    }
    if (!validMeetingUrl(createForm.meetingUrl.trim())) {
      setActionError(t(locale, "invalidMeeting"));
      return;
    }
    void runAction("create", async () => {
      const payload = await requestJson<CreatePayload>(locale, "/api/academy/lessons/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          classId: createForm.classId,
          startsAt: localDateTimeStamp(createForm.startsAt),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Hong_Kong",
          meetingUrl: createForm.meetingUrl.trim(),
          durationMinutes: createForm.durationMinutes,
        }),
      });
      if (!payload.id) throw new Error(t(locale, "unavailable"));
      setNotice(`${t(locale, "lessonCreated")}${payload.id}`);
      setCreateForm({ classId: "", startsAt: "", meetingUrl: "", durationMinutes: 60 });
      await loadCalendar();
    });
  };

  const submitReschedule = (lesson: Lesson) => {
    if (!rescheduleValue) {
      setActionError(t(locale, "invalidStart"));
      return;
    }
    void runAction(`reschedule:${lesson.id}`, async () => {
      await requestJson<{ ok: true }>(locale, "/api/academy/lessons/reschedule", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: lesson.id, startsAt: localDateTimeStamp(rescheduleValue) }),
      });
      setNotice(t(locale, "lessonRescheduled"));
      setRescheduleId(null);
      setRescheduleValue("");
      await loadCalendar();
    });
  };

  const cancelLesson = (lesson: Lesson) => {
    if (!window.confirm(t(locale, "cancelConfirm"))) return;
    void runAction(`cancel:${lesson.id}`, async () => {
      await requestJson<{ ok: true }>(locale, "/api/academy/lessons/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: lesson.id }),
      });
      setNotice(t(locale, "lessonCancelled"));
      await loadCalendar();
    });
  };

  const saveAttendance = (lesson: Lesson) => {
    const value = attendance[lesson.id];
    if (!value) {
      setActionError(t(locale, "required"));
      return;
    }
    void runAction(`attendance:${lesson.id}`, async () => {
      await requestJson<{ ok: true }>(locale, "/api/academy/lessons/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: lesson.id, attendance: value }),
      });
      setNotice(t(locale, "attendanceSaved"));
      await loadCalendar();
    });
  };

  const busy = loadState === "loading" || action !== null;

  return (
    <div className={styles.content} aria-busy={busy}>
      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="teacher-calendar-title">
          <div className={styles.panelHeading}>
            <div><p className={styles.eyebrow}>{t(locale, "calendar")}</p><h2 id="teacher-calendar-title">{t(locale, "calendar")}</h2></div>
            <CalendarDays size={26} aria-hidden="true" />
          </div>
          <form className={styles.rangeForm} onSubmit={submitRange}>
            <label className={styles.field}><span>{t(locale, "from")}</span><input type="date" value={range.from} onChange={event => setRange(current => ({ ...current, from: event.target.value }))} required aria-label={t(locale, "from")} /></label>
            <label className={styles.field}><span>{t(locale, "until")}</span><input type="date" value={range.until} onChange={event => setRange(current => ({ ...current, until: event.target.value }))} required aria-label={t(locale, "until")} /></label>
            <div className={styles.rangeActions}>
              <button className={styles.primaryButton} type="submit" disabled={busy} aria-busy={loadState === "loading"}><RefreshCw size={16} aria-hidden="true" />{loadState === "loading" ? t(locale, "refresh") : t(locale, "loadCalendar")}</button>
              <button className={styles.secondaryButton} type="button" onClick={setAvailability} disabled={busy} aria-busy={action === "availability"}>{action === "availability" ? <><LoaderCircle size={16} aria-hidden="true" className={styles.spin} />{t(locale, "settingAvailability")}</> : t(locale, "setAvailability")}</button>
            </div>
          </form>
          <ActionState locale={locale} busy={action === "availability"} error={availabilityError} notice={availabilityNotice} />
          {loadError && <p className={styles.error} role="alert"><X size={16} aria-hidden="true" />{loadError}</p>}
          {loadState === "idle" && <p className={styles.empty}>{t(locale, "noCalendarYet")}</p>}
          {loadState === "ready" && groupedLessons.length === 0 && <p className={styles.empty}>{t(locale, "noLessons")}</p>}
          {groupedLessons.length > 0 && <div className={styles.calendarList} aria-live="polite">{groupedLessons.map(([day, dayLessons]) => <section key={day} className={styles.dayGroup} aria-labelledby={`day-${day}`}><h3 id={`day-${day}`}>{formatDay(dayLessons[0].startsAt, locale, dayLessons[0].timezone)}</h3>{dayLessons.map(lesson => <LessonCard key={lesson.id} locale={locale} lesson={lesson} action={action} attendance={attendance[lesson.id] ?? ""} onAttendance={value => setAttendance(current => ({ ...current, [lesson.id]: value }))} onSaveAttendance={() => saveAttendance(lesson)} onCancel={() => cancelLesson(lesson)} onStartReschedule={() => { setRescheduleId(lesson.id); setRescheduleValue(lesson.startsAt.slice(0, 16)); }} onSubmitReschedule={() => submitReschedule(lesson)} onCancelReschedule={() => { setRescheduleId(null); setRescheduleValue(""); }} rescheduleOpen={rescheduleId === lesson.id} rescheduleValue={rescheduleValue} onRescheduleValue={setRescheduleValue} />)}</section>)}</div>}
        </section>

        <section className={styles.panel} aria-labelledby="teacher-create-title">
          <div className={styles.panelHeading}><div><p className={styles.eyebrow}>{t(locale, "teacher")}</p><h2 id="teacher-create-title" tabIndex={-1}>{t(locale, "create")}</h2></div><Video size={26} aria-hidden="true" /></div>
          <p className={styles.panelIntro}>{t(locale, "fixedDuration")}</p>
          <form className={styles.form} onSubmit={submitCreate}>
            <label className={styles.field}>
              <span>{t(locale, "classReference")}</span>
              <select value={createForm.classId} onChange={event => setCreateForm(current => ({ ...current, classId: event.target.value }))}
                disabled={busy || !roster?.length} required aria-describedby="academy-class-reference-hint">
                <option value="">{t(locale, "chooseClass")}</option>
                {roster?.map(row => <option key={row.classId} value={row.classId}>{row.classLabel} · {row.studentName}</option>)}
              </select>
              <small id="academy-class-reference-hint">{t(locale, "classReferenceHint")}</small>
            </label>
            {roster?.length === 0 && <p className={styles.empty}>{t(locale, "noClasses")}</p>}
            {rosterError && <p className={styles.error} role="alert">{rosterError}</p>}
            <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => {
              setRoster(undefined);
              setRosterError(null);
              setCreateForm(current => ({ ...current, classId: "" }));
              setRosterReload(value => value + 1);
            }}>{t(locale, "readClasses")}</button>
            <label className={styles.field}><span>{t(locale, "startTime")}</span><input type="datetime-local" value={createForm.startsAt} onChange={event => setCreateForm(current => ({ ...current, startsAt: event.target.value }))} required /></label>
            <label className={styles.field}><span>{t(locale, "duration")}</span><select value={createForm.durationMinutes} onChange={event => setCreateForm(current => ({ ...current, durationMinutes: Number(event.target.value) }))}><option value={60}>60 {locale === "zh" ? "分钟" : "minutes"}</option><option value={90}>90 {locale === "zh" ? "分钟" : "minutes"}</option></select></label>
            <label className={styles.field}><span>{t(locale, "meetingUrl")}</span><input type="url" value={createForm.meetingUrl} onChange={event => setCreateForm(current => ({ ...current, meetingUrl: event.target.value }))} placeholder="https://meeting.tencent.com/…" autoComplete="url" required aria-describedby="academy-meeting-hint" /><small id="academy-meeting-hint">{t(locale, "meetingHint")}</small></label>
            <button className={styles.primaryButton} type="submit" disabled={busy || !roster?.length} aria-busy={action === "create"}>{action === "create" ? <><LoaderCircle size={16} aria-hidden="true" className={styles.spin} />{t(locale, "creating")}</> : <><ArrowRight size={16} aria-hidden="true" />{t(locale, "create")}</>}</button>
          </form>
          <ActionState locale={locale} busy={action === "create"} error={actionError} notice={notice} />
        </section>
      </div>
    </div>
  );
}

function LessonCard({ locale, lesson, action, attendance, onAttendance, onSaveAttendance, onCancel, onStartReschedule, onSubmitReschedule, onCancelReschedule, rescheduleOpen, rescheduleValue, onRescheduleValue }: { locale: Locale; lesson: Lesson; action: string | null; attendance: Attendance | ""; onAttendance: (value: Attendance | "") => void; onSaveAttendance: () => void; onCancel: () => void; onStartReschedule: () => void; onSubmitReschedule: () => void; onCancelReschedule: () => void; rescheduleOpen: boolean; rescheduleValue: string; onRescheduleValue: (value: string) => void }) {
  const lessonBusy = action?.endsWith(lesson.id) ?? false;
  return (
    <article className={styles.lesson}>
      <div className={styles.lessonTime}><Clock3 size={16} aria-hidden="true" /><strong>{formatDateTime(lesson.startsAt, locale, lesson.timezone)}</strong><span>{formatDateTime(lesson.endsAt, locale, lesson.timezone)}</span></div>
      <dl className={styles.lessonMeta}><div><dt>{t(locale, "lessonReference")}</dt><dd>{lesson.id}</dd></div>{lesson.classId && <div><dt>{t(locale, "authorizedClass")}</dt><dd>{lesson.classId}</dd></div>}{lesson.timezone && <div><dt>{t(locale, "timezone")}</dt><dd>{lesson.timezone}</dd></div>}</dl>
      {rescheduleOpen && <div className={styles.inlineForm}><label className={styles.field}><span>{t(locale, "startTime")}</span><input type="datetime-local" value={rescheduleValue} onChange={event => onRescheduleValue(event.target.value)} required /></label><div className={styles.inlineActions}><button className={styles.primaryButton} type="button" onClick={onSubmitReschedule} disabled={lessonBusy}>{action === `reschedule:${lesson.id}` ? t(locale, "refresh") : t(locale, "saveReschedule")}</button><button className={styles.secondaryButton} type="button" onClick={onCancelReschedule} disabled={lessonBusy}>{t(locale, "cancelReschedule")}</button></div></div>}
      <div className={styles.lessonActions}><button className={styles.secondaryButton} type="button" onClick={onStartReschedule} disabled={lessonBusy || action !== null}>{t(locale, "reschedule")}</button><button className={styles.dangerButton} type="button" onClick={onCancel} disabled={lessonBusy || action !== null}>{action === `cancel:${lesson.id}` ? t(locale, "refresh") : t(locale, "cancel")}</button></div>
      <div className={styles.attendance}><label className={styles.field}><span>{t(locale, "attendance")}</span><select value={attendance} onChange={event => onAttendance(event.target.value as Attendance | "")} aria-label={`${t(locale, "attendance")} ${lesson.id}`}><option value="">{t(locale, "attendancePlaceholder")}</option><option value="PRESENT">{t(locale, "present")}</option><option value="ABSENT">{t(locale, "absent")}</option><option value="LATE">{t(locale, "late")}</option><option value="LEAVE">{t(locale, "leave")}</option></select></label><button className={styles.secondaryButton} type="button" onClick={onSaveAttendance} disabled={lessonBusy || !attendance}>{action === `attendance:${lesson.id}` ? t(locale, "refresh") : t(locale, "saveAttendance")}</button></div>
    </article>
  );
}

function StudentLessonCard({ locale, lesson, selected, joinState, selectedError, selectedResult, onJoin, compact = false }: { locale: Locale; lesson: Lesson; selected: boolean; joinState: "idle" | "loading" | "ready" | "error"; selectedError: string | null; selectedResult: JoinPayload | null; onJoin: () => void; compact?: boolean }) {
  const courseTitle = lesson.courseTitle?.trim();
  return (
    <article className={`${styles.lesson} ${selected ? styles.studentLessonSelected : ""}`}>
      <div className={styles.lessonTime}><Clock3 size={16} aria-hidden="true" /><strong>{lessonTitle(lesson, locale)}</strong><span>{courseTitle ? `${formatDateTime(lesson.startsAt, locale, lesson.timezone)} – ${formatDateTime(lesson.endsAt, locale, lesson.timezone)}` : formatDateTime(lesson.endsAt, locale, lesson.timezone)}</span></div>
      <button className={styles.studentLessonButton} type="button" onClick={onJoin} disabled={joinState === "loading"} aria-pressed={selected}>{joinState === "loading" && selected ? <><LoaderCircle size={16} aria-hidden="true" className={styles.spin} />{t(locale, "joining")}</> : selectedResult ? <><Check size={16} aria-hidden="true" />{t(locale, "joinReady")}</> : <><ArrowRight size={16} aria-hidden="true" />{t(locale, "selectLesson")}</>}</button>
      {selectedError && <p className={styles.error} role="alert"><X size={16} aria-hidden="true" />{selectedError}</p>}
      {selectedResult?.lesson && <p className={styles.lessonSummary} role="status"><Clock3 size={16} aria-hidden="true" />{formatDateTime(selectedResult.lesson.startsAt, locale, selectedResult.lesson.timezone)} · {t(locale, "joinLinkReady")}</p>}
      {selectedResult?.joinUrl && <a className={styles.primaryButton} href={selectedResult.joinUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{t(locale, "joinReady")}</a>}
      {!compact && <dl className={styles.lessonMeta}><div><dt>{t(locale, "lessonReference")}</dt><dd>{lesson.id}</dd></div>{lesson.timezone && <div><dt>{t(locale, "timezone")}</dt><dd>{lesson.timezone}</dd></div>}</dl>}
    </article>
  );
}

export function AcademyStudentToday({ locale }: { locale: Locale }) {
  return <StudentWorkspace locale={locale} todayOnly />;
}

function StudentWorkspace({ locale, todayOnly = false }: { locale: Locale; todayOnly?: boolean }) {
  const [range, setRange] = useState({ from: "", until: "" });
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [calendarState, setCalendarState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [todayLessons, setTodayLessons] = useState<Lesson[]>([]);
  const [todayState, setTodayState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [todayError, setTodayError] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [lessonReference, setLessonReference] = useState("");
  const [joinSource, setJoinSource] = useState<"calendar" | "reference" | null>(null);
  const [joinState, setJoinState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinResult, setJoinResult] = useState<JoinPayload | null>(null);
  const initialLoad = useRef(false);

  const loadStudentCalendar = useCallback(async (nextRange = range) => {
    setRange(nextRange);
    setCalendarState("loading");
    setCalendarError(null);
    setLessons([]);
    setSelectedLessonId(null);
    setJoinSource(null);
    setJoinError(null);
    setJoinResult(null);
    setJoinState("idle");
    try {
      const query = new URLSearchParams({ from: dateStamp(nextRange.from), until: dateStamp(nextRange.until, true) });
      const payload = await requestJson<CalendarPayload>(locale, `/api/academy/lessons/student-calendar?${query.toString()}`);
      setLessons(Array.isArray(payload.lessons) ? payload.lessons.filter(validLesson).sort(lessonSort) : []);
      setCalendarState("ready");
    } catch (error) {
      setCalendarState("error");
      setCalendarError(friendlyActionError(locale, error));
    }
  }, [locale, range]);

  const loadTodaysLessons = useCallback(async () => {
    setTodayState("loading");
    setTodayError(null);
    setTodayLessons([]);
    try {
      const now = Date.now();
      const windowMs = 2 * 86_400_000;
      const query = new URLSearchParams({
        from: new Date(now - windowMs).toISOString(),
        until: new Date(now + windowMs).toISOString(),
      });
      const payload = await requestJson<CalendarPayload>(locale, `/api/academy/lessons/student-calendar?${query.toString()}`);
      const nextLessons = Array.isArray(payload.lessons) ? payload.lessons.filter(validLesson).sort(lessonSort) : [];
      setTodayLessons(lessonsForToday(nextLessons));
      setTodayState("ready");
    } catch (error) {
      setTodayLessons([]);
      setTodayState("error");
      setTodayError(friendlyActionError(locale, error));
    }
  }, [locale]);

  useEffect(() => {
    const load = window.setTimeout(() => {
      if (initialLoad.current) return;
      initialLoad.current = true;
      if (!todayOnly) void loadStudentCalendar(initialRange());
      void loadTodaysLessons();
    }, 0);
    return () => window.clearTimeout(load);
  }, [loadStudentCalendar, loadTodaysLessons, todayOnly]);

  const submitStudentRange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!range.from || !range.until || dateRangeDays(range.from, range.until) < 0 || dateRangeDays(range.from, range.until) > 31) {
      setCalendarError(t(locale, "invalidRange"));
      setCalendarState("idle");
      return;
    }
    void loadStudentCalendar(range);
    void loadTodaysLessons();
  };

  const joinLesson = (id: string, source: "calendar" | "reference") => {
    if (!UUID_V7.test(id)) {
      setJoinSource(source);
      setJoinError(t(locale, "invalidLesson"));
      setJoinResult(null);
      setJoinState("error");
      return;
    }
    setJoinSource(source);
    setSelectedLessonId(source === "calendar" ? id : null);
    setJoinState("loading");
    setJoinError(null);
    setJoinResult(null);
    void requestJson<JoinPayload>(locale, `/api/academy/lessons/join?id=${encodeURIComponent(id)}`)
      .then(payload => {
        if (!payload.joinUrl || !validMeetingUrl(payload.joinUrl)) throw new Error(t(locale, "joinUnavailable"));
        setJoinResult(payload);
        setJoinState("ready");
      })
      .catch(error => {
        setJoinError(friendlyActionError(locale, error));
        setJoinState("error");
      });
  };

  const submitJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = lessonReference.trim();
    joinLesson(id, "reference");
  };

  const renderLesson = (lesson: Lesson, compact = false) => {
    const selected = selectedLessonId === lesson.id;
    const selectedError = selected && joinSource === "calendar" ? joinError : null;
    const selectedResult = selected && joinSource === "calendar" && joinState === "ready" ? joinResult : null;
    return <StudentLessonCard key={lesson.id} locale={locale} lesson={lesson} selected={selected} joinState={joinState}
      selectedError={selectedError} selectedResult={selectedResult} compact={compact} onJoin={() => joinLesson(lesson.id, "calendar")} />;
  };
  const todayContent = <>
    {todayState === "loading" && <p className={styles.busy} role="status"><LoaderCircle size={16} aria-hidden="true" className={styles.spin} />{t(locale, "loadingTodaysLessons")}</p>}
    {todayState === "error" && <p className={styles.error} role="alert"><X size={16} aria-hidden="true" />{todayError || t(locale, "unavailableTodaysLessons")}</p>}
    {todayState === "idle" && !todayOnly && <p className={styles.empty}>{t(locale, "noCalendarYet")}</p>}
    {todayState === "ready" && todayLessons.length === 0 && <p className={styles.empty}>{t(locale, "noTodaysLessons")}</p>}
    {todayLessons.length > 0 && <div className={styles.calendarList} aria-live="polite">
      {todayLessons.map(lesson => renderLesson(lesson, todayOnly))}
    </div>}
  </>;
  if (todayOnly) return <div className={styles.todayCompact}
    aria-busy={todayState === "loading" || joinState === "loading"}>
    {todayContent}
    {todayState === "error" && <button className={styles.secondaryButton} type="button" onClick={() => { void loadTodaysLessons(); }}>
      {locale === "zh" ? "重新读取今日课程" : "Reload today's lessons"}
    </button>}
  </div>;

  return (
    <div className={styles.content} aria-busy={calendarState === "loading" || todayState === "loading" || joinState === "loading"}>
      <div className={styles.studentGrid}>
        <section className={styles.panel} aria-labelledby="student-calendar-title">
          <div className={styles.panelHeading}><div><p className={styles.eyebrow}>{t(locale, "student")}</p><h2 id="student-calendar-title">{t(locale, "studentCalendar")}</h2></div><CalendarDays size={26} aria-hidden="true" /></div>
          <section className={styles.todayLessons} aria-labelledby="student-todays-lessons-title">
            <div className={styles.panelHeading}><h3 id="student-todays-lessons-title" tabIndex={-1}>{t(locale, "todaysLessons")}</h3><Clock3 size={22} aria-hidden="true" /></div>
            {todayContent}
          </section>
          <p className={styles.panelIntro}>{t(locale, "studentCalendarHint")}</p>
          <form className={styles.rangeForm} onSubmit={submitStudentRange}>
            <label className={styles.field}><span>{t(locale, "from")}</span><input type="date" value={range.from} onChange={event => setRange(current => ({ ...current, from: event.target.value }))} required aria-label={t(locale, "from")} /></label>
            <label className={styles.field}><span>{t(locale, "until")}</span><input type="date" value={range.until} onChange={event => setRange(current => ({ ...current, until: event.target.value }))} required aria-label={t(locale, "until")} /></label>
            <button className={styles.primaryButton} type="submit" disabled={calendarState === "loading" || todayState === "loading" || joinState === "loading"} aria-busy={calendarState === "loading" || todayState === "loading"}><RefreshCw size={16} aria-hidden="true" />{calendarState === "loading" || todayState === "loading" ? t(locale, "loadingStudentCalendar") : t(locale, "loadStudentCalendar")}</button>
          </form>
          {calendarState === "loading" && <p className={styles.busy} role="status"><LoaderCircle size={16} aria-hidden="true" className={styles.spin} />{t(locale, "loadingStudentCalendar")}</p>}
          {calendarError && <p className={styles.error} role="alert"><X size={16} aria-hidden="true" />{calendarError}</p>}
          {calendarState === "ready" && lessons.length === 0 && <p className={styles.empty}>{t(locale, "noStudentLessons")}</p>}
          {calendarState === "error" && <div className={styles.scopedNotice}><ShieldCheck size={21} aria-hidden="true" /><div><strong>{t(locale, "missingListTitle")}</strong><p>{t(locale, "missingListBody")}</p></div></div>}
          {lessons.length > 0 && <div className={styles.calendarList} aria-live="polite">{lessons.map(lesson => renderLesson(lesson))}</div>}
        </section>

        <section className={styles.panel} aria-labelledby="student-join-title">
          <div className={styles.panelHeading}><div><p className={styles.eyebrow}>{t(locale, "student")}</p><h2 id="student-join-title">{t(locale, "join")}</h2></div><Link2 size={26} aria-hidden="true" /></div>
          <form className={styles.form} onSubmit={submitJoin}>
            <label className={styles.field}><span>{t(locale, "lessonReference")}</span><input value={lessonReference} onChange={event => setLessonReference(event.target.value)} placeholder="019…" autoComplete="off" required aria-describedby="academy-lesson-reference-hint" /><small id="academy-lesson-reference-hint">{t(locale, "lessonReferenceHint")}</small></label>
            <button className={styles.primaryButton} type="submit" disabled={joinState === "loading"} aria-busy={joinState === "loading"}>{joinState === "loading" ? <><LoaderCircle size={16} aria-hidden="true" className={styles.spin} />{t(locale, "joining")}</> : <><ArrowRight size={16} aria-hidden="true" />{t(locale, "join")}</>}</button>
          </form>
          {joinSource === "reference" && joinError && <p className={styles.error} role="alert"><X size={16} aria-hidden="true" />{joinError}</p>}
          {joinSource === "reference" && joinResult?.lesson && <p className={styles.lessonSummary} role="status"><Clock3 size={16} aria-hidden="true" />{formatDateTime(joinResult.lesson.startsAt, locale, joinResult.lesson.timezone)} · {t(locale, "joinLinkReady")}</p>}
          {joinSource === "reference" && joinResult?.joinUrl && <a className={styles.primaryButton} href={joinResult.joinUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{t(locale, "joinReady")}</a>}
        </section>
      </div>
    </div>
  );
}
