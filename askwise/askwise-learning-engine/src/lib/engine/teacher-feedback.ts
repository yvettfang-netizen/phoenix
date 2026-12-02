import { diagnose } from "./diagnosis";
import type { HintLevel, Subject } from "./engine-types";
import { nextHintLevel, buildHint } from "./hint-policy";
import { buildProfileFromAttempts, type AttemptRecord } from "./learning";
import { chooseLearningMode } from "./learning-mode";

type HistoricalExercise = {
  kind: "historical-topic";
  exercise: "ELLIPSE_VIETA" | "POLITICS_CONCEPT_COMPARISON";
};

type NumericExercise = {
  kind: "reviewed-number";
  expectedValue: number;
  expectedUnit: string;
  retryPrompt: string;
};

export type ReviewedExercise = HistoricalExercise | NumericExercise | { kind: "teacher-review" };

const historicalTopics = {
  ELLIPSE_VIETA: ["Mathematics", "line-intersects-ellipse-vieta"],
  POLITICS_CONCEPT_COMPARISON: ["Politics", "联系多样性 vs 矛盾特殊性"],
} as const satisfies Record<HistoricalExercise["exercise"], readonly [Subject, string]>;

type Attempt = {
  response: string;
  finalValue?: number;
  finalUnit?: string;
};

/**
 * Prepare a suggestion using the reviewed exercise from the server, after its
 * authorized attempt is accepted. The result has no publication authority.
 */
export function suggestTeacherFeedback(
  exercise: ReviewedExercise,
  attempt: Attempt,
  history: readonly AttemptRecord[] = [],
  previousHint: HintLevel = 0,
) {
  if (!attempt.response.trim()) throw new Error("ASKWISE_ATTEMPT_REQUIRED");

  const review = { status: "TEACHER_REVIEW_REQUIRED" as const, publishable: false as const };
  if (exercise.kind === "teacher-review") {
    return { ...review, source: "TEACHER_ONLY" as const };
  }

  if (exercise.kind === "reviewed-number") {
    if (!Number.isFinite(exercise.expectedValue) || !exercise.expectedUnit.trim() || !exercise.retryPrompt.trim()) {
      throw new Error("ASKWISE_REVIEWED_RUBRIC_REQUIRED");
    }
    const value = attempt.finalValue === undefined ? "MISSING" :
      Number.isFinite(attempt.finalValue) && attempt.finalValue === exercise.expectedValue ? "MATCH" : "CHECK";
    const unit = !attempt.finalUnit?.trim() ? "MISSING" :
      attempt.finalUnit.trim() === exercise.expectedUnit ? "MATCH" : "CHECK";
    return {
      ...review,
      source: "REVIEWED_RUBRIC" as const,
      observations: { value, unit },
      nextPractice: value === "MATCH" && unit === "MATCH" ? null : exercise.retryPrompt,
    };
  }

  const [subject, topic] = historicalTopics[exercise.exercise];
  const result = diagnose(subject, topic, attempt.response);
  const profile = buildProfileFromAttempts(subject, topic, [...history]);
  const { mode } = chooseLearningMode(profile, subject, topic, result);
  // A null taxonomy code only signals recognized reasoning. The teacher
  // still decides whether the full answer is correct.
  const hintLevel = nextHintLevel(previousHint, result.errorType === null);
  return {
    ...review,
    source: "HISTORICAL_RULES" as const,
    diagnosisType: result.errorType,
    learningMode: mode,
    hintLevel,
    nextPractice: buildHint(subject, topic, hintLevel, mode) || null,
  };
}
