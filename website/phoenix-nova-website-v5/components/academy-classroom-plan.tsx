"use client";

import {useId, useState} from "react";
import type {ClassroomPlan} from "../lib/academy-lesson-templates";

type Locale = "zh" | "en";

type AcademyClassroomPlanProps = {
  locale: Locale;
  plan: ClassroomPlan;
  question?: string;
};

const wording = {
  zh: {
    title: "课堂学习计划",
    learningGoals: "学习目标",
    fullWorksheet: "完整练习单",
    start: "开始分步课程",
    previous: "上一步",
    next: "下一步",
    showFull: "显示完整练习单",
    minutes: "分钟",
    step: (current: number, total: number) => `第 ${current} 步，共 ${total} 步`,
    navigation: "课堂步骤导航",
  },
  en: {
    title: "Classroom lesson plan",
    learningGoals: "Learning goals",
    fullWorksheet: "Full worksheet",
    start: "Start step-by-step lesson",
    previous: "Previous",
    next: "Next",
    showFull: "Show full worksheet",
    minutes: "minutes",
    step: (current: number, total: number) => `Step ${current} of ${total}`,
    navigation: "Lesson step navigation",
  },
} as const;

const preWrapStyle = {whiteSpace: "pre-wrap" as const, overflowWrap: "anywhere" as const};

export function AcademyClassroomPlan({
  locale,
  plan,
  question = "",
}: AcademyClassroomPlanProps) {
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const ids = useId();
  const labels = wording[locale];
  const currentSection = stepIndex === null ? undefined : plan.sections[stepIndex];
  return (
    <section
      aria-labelledby={`${ids}-title`}
      style={{display: "grid", gap: "1rem", minWidth: 0, maxWidth: "100%"}}
    >
      <h4 id={`${ids}-title`}>{labels.title}</h4>

      <section aria-labelledby={`${ids}-goals`} style={{minWidth: 0}}>
        <h5 id={`${ids}-goals`}>{labels.learningGoals}</h5>
        <ul>
          {plan.goals.map((goal, index) => <li key={`${index}-${goal}`}>{goal}</li>)}
        </ul>
      </section>

      <button type="button" disabled={plan.sections.length === 0}
        aria-controls={`${ids}-work`} onClick={() => setStepIndex(stepIndex === null ? 0 : null)}>
        {stepIndex === null ? labels.start : labels.showFull}
      </button>

      <div id={`${ids}-work`}>
        {stepIndex === null || !currentSection ? (
          <>
            <h5>{labels.fullWorksheet}</h5>
            <p style={preWrapStyle}>{question}</p>
          </>
        ) : (
          <>
            <div aria-live="polite">
              <p>{labels.step(stepIndex + 1, plan.sections.length)}</p>
              <h5>{currentSection.title}</h5>
              <p>{currentSection.minutes} {labels.minutes}</p>
              <p style={preWrapStyle}>{currentSection.body}</p>
            </div>

            <nav aria-label={labels.navigation} style={{display: "flex", flexWrap: "wrap", gap: "0.75rem"}}>
              <button type="button" disabled={stepIndex === 0} onClick={() => setStepIndex(stepIndex - 1)}>
                {labels.previous}
              </button>
              <button type="button" disabled={stepIndex === plan.sections.length - 1} onClick={() => setStepIndex(stepIndex + 1)}>
                {labels.next}
              </button>
            </nav>
          </>
        )}
      </div>
    </section>
  );
}
