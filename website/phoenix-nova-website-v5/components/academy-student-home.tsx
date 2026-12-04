"use client";

import {useEffect, useState} from "react";
import {ArrowRight, BookOpen, CalendarDays, ChartNoAxesColumnIncreasing, Shapes} from "lucide-react";
import {AcademyAssignmentWorkspace} from "./academy-assignment-workspace";
import {AcademyStudentToday} from "./academy-online-workspace";
import {AoyuWorldArt} from "./aoyu-world-art";
import styles from "./academy-student-home.module.css";

type Locale = "zh" | "en";
type Score = {score: number; total: number};
type StudentPracticeSummary = {
  available: boolean;
  inProgress: {attemptId: string; answered: number; total: number} | null;
  completed: number;
  latest: (Score & {attemptId: string; completedAt: string}) | null;
  previous: Score | null;
  domains: Record<"verbal" | "nonverbal" | "quantitative" | "spatial", {correct: number; total: number}>;
  incorrectCount: number;
};

const copy = {
  zh: {
    heading: "今天，继续你的思考之旅。",
    subheading: "每天一点探索，让思考慢慢成长。",
    companion: "学习伙伴 · 鳌鱼",
    practice: "CAT4 推理训练", classroom: "今日课堂", assignments: "我的作业", growth: "我的成长",
    loading: "正在读取练习记录…", unavailable: "暂时读不到练习记录。", retry: "重新读取",
    notPublished: "老师发布练习后，就可以开始。", start: "开始随机练习", resume: "继续未完成练习",
    result: "查看最近一次结果", assignmentAction: "查看作业与教师反馈",
    finished: "已完成练习", set: "组", history: "查看练习历史", mistakes: "错题复练",
    noResults: "完成第一组练习后，这里会显示你的进步。", last: "最近一次",
    same: "与上一次持平", up: "较上一次提升", down: "较上一次下降", points: "个百分点",
    domains: {verbal: "文字推理", nonverbal: "非文字推理", quantitative: "数量推理", spatial: "空间推理"},
    progress: (answered: number, total: number) => `已保存 ${answered} / ${total} 题`,
  },
  en: {
    heading: "Continue your thinking journey today",
    subheading: "Explore a little each day and let your thinking grow.",
    companion: "Learning companion · Aoyu",
    practice: "CAT4 practice", classroom: "Today's classes", assignments: "Assignments", growth: "My progress",
    loading: "Loading practice records…", unavailable: "Practice records are temporarily unavailable.", retry: "Try again",
    notPublished: "You can start once your teacher publishes the practice.", start: "Start random practice", resume: "Resume unfinished practice",
    result: "See your latest result", assignmentAction: "Open assignments and teacher feedback",
    finished: "Practice sets completed", set: "", history: "View practice history", mistakes: "Review missed questions",
    noResults: "Finish your first practice set to see your progress here.", last: "Latest result",
    same: "Same as last time", up: "Up from last time", down: "Down from last time", points: "percentage points",
    domains: {verbal: "Verbal Reasoning", nonverbal: "Non-Verbal Reasoning", quantitative: "Quantitative Reasoning", spatial: "Spatial Reasoning"},
    progress: (answered: number, total: number) => `${answered} of ${total} answers saved`,
  },
};

const domains = ["verbal", "nonverbal", "quantitative", "spatial"] as const;
const accuracy = (score: Score) => (score.score / score.total) * 100;
const attemptHref = (path: string, id: string) => `${path}?attempt=${encodeURIComponent(id)}`;

export function AcademyStudentHome({locale, approvedAoyuArt = false}: {locale: Locale; approvedAoyuArt?: boolean}) {
  const wording = copy[locale];
  const path = `/__pilot/${locale}/cat4`;
  const [refreshCount, setRefreshCount] = useState(0);
  const [summary, setSummary] = useState<StudentPracticeSummary>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setSummary(undefined);
      setFailed(false);
      setRefreshCount(value => value + 1);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function readSummary() {
      try {
        const response = await fetch(path + "?view=summary", {
          credentials: "same-origin", cache: "no-store", signal: controller.signal,
        });
        if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
          throw new Error("Practice summary unavailable");
        }
        const data: StudentPracticeSummary = await response.json();
        if (!controller.signal.aborted) setSummary(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void readSummary();
    return () => controller.abort();
  }, [refreshCount, path]);

  const latestScore = summary?.latest ? accuracy(summary.latest) : null;
  const difference = latestScore !== null && summary?.previous
    ? Math.round((latestScore - accuracy(summary.previous)) * 10) / 10 : null;
  const active = summary?.inProgress;

  return <div className={styles.home} data-nova-student-home>
    <header className={styles.hero}>
      <div>
        <h1>{wording.heading}</h1>
        <p>{wording.subheading}</p>
      </div>
      <aside className={styles.companion} data-testid="askwise-student-home-aoyu" data-art-enabled={approvedAoyuArt ? "true" : "false"}>
        <AoyuWorldArt enabled={approvedAoyuArt} locale={locale} variant="companion" src="/__pilot/assets/askwise-world.webp" />
        <span>{wording.companion}</span>
      </aside>
    </header>
    <div className={styles.grid}>
      <section className={`${styles.card} ${styles.practice}`} aria-labelledby="student-home-practice">
        <h2 id="student-home-practice"><Shapes aria-hidden="true" />{wording.practice}</h2>
        {!summary && !failed && <p role="status">{wording.loading}</p>}
        {failed && <><p role="alert">{wording.unavailable}</p><button className={styles.secondary} type="button" onClick={() => {
          setFailed(false);
          setRefreshCount(value => value + 1);
        }}>{wording.retry}</button></>}
        {active && <p>{wording.progress(active.answered, active.total)}</p>}
        {summary?.available === false && !active && <p>{wording.notPublished}</p>}
        <div className={styles.actions}>
          {active ? <a className={styles.primary} href={attemptHref(path, active.attemptId)}>
            {wording.resume}<ArrowRight aria-hidden="true" />
          </a> : summary?.available && <form method="post" action={path} className={styles.start}>
            <input type="hidden" name="action" value="start" />
            <button className={styles.primary} type="submit">{wording.start}<ArrowRight aria-hidden="true" /></button>
          </form>}
          {summary?.latest && <a className={styles.secondary} href={attemptHref(path, summary.latest.attemptId)}>{wording.result}</a>}
        </div>
      </section>
      <section className={styles.card} aria-labelledby="student-home-classroom">
        <h2 id="student-home-classroom"><CalendarDays aria-hidden="true" />{wording.classroom}</h2>
        <AcademyStudentToday locale={locale} />
      </section>
      <section className={styles.card} aria-labelledby="student-home-assignments">
        <h2 id="student-home-assignments"><BookOpen aria-hidden="true" />{wording.assignments}</h2>
        <details className={styles.assignmentDetails}>
          <summary className={styles.secondary}>{wording.assignmentAction}</summary>
          <AcademyAssignmentWorkspace locale={locale} workspace="student" />
        </details>
      </section>
      <section className={styles.card} aria-labelledby="student-home-growth">
        <h2 id="student-home-growth"><ChartNoAxesColumnIncreasing aria-hidden="true" />{wording.growth}</h2>
        {!!summary && <>
          <p><strong>{summary.completed}{wording.set}</strong> · {wording.finished}</p>
          {latestScore === null ? <p>{wording.noResults}</p> : <p>{wording.last} {Math.round(latestScore)}%{
            difference === null ? "" : difference === 0 ? ` · ${wording.same}` :
              ` · ${difference > 0 ? wording.up : wording.down} ${Math.abs(difference)} ${wording.points}`
          }</p>}
          <dl className={styles.domains}>
            {domains.map(domain => {
              const stat = summary.domains[domain];
              return <div key={domain}><dt>{wording.domains[domain]}</dt>
                <dd>{stat?.total ? `${Math.round(100 * stat.correct / stat.total)}%` : "—"}</dd></div>;
            })}
          </dl>
          <div className={styles.actions}>
            {summary.completed > 0 && <a className={styles.secondary} href={path + "?view=history"}>{wording.history}</a>}
            {summary.incorrectCount > 0 && <a className={styles.secondary} href={path + "?view=mistakes"}>{wording.mistakes}</a>}
          </div>
        </>}
      </section>
    </div>
  </div>;
}
