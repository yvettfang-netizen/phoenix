import { describe, expect, it } from "vitest";
import { suggestTeacherFeedback } from "./teacher-feedback";

describe("teacher feedback suggestions", () => {
  it("requires the student's independent attempt before suggesting feedback", () => {
    expect(() => suggestTeacherFeedback({ kind: "historical-topic", exercise: "ELLIPSE_VIETA" }, {
      response: "   ",
    })).toThrow("ASKWISE_ATTEMPT_REQUIRED");
  });

  it("uses the existing historical engine and hint progression without making a final judgement", () => {
    const exercise = { kind: "historical-topic", exercise: "POLITICS_CONCEPT_COMPARISON" } as const;
    const attempt = { response: "我不知道这两个概念怎么讲" };
    expect(suggestTeacherFeedback(exercise, attempt)).toMatchObject({
      source: "HISTORICAL_RULES", diagnosisType: "P2", hintLevel: 1,
      status: "TEACHER_REVIEW_REQUIRED", publishable: false,
    });
    expect(suggestTeacherFeedback(exercise, attempt, [], 5)).toMatchObject({ hintLevel: 5 });
    expect(suggestTeacherFeedback(exercise, { response: "联系多样性与矛盾特殊性" })).toMatchObject({
      diagnosisType: null, hintLevel: 0, publishable: false,
    });
  });

  it("checks an original Year 8 ratio exercise against its reviewed numeric rubric", () => {
    const exercise = {
      kind: "reviewed-number", expectedValue: 750, expectedUnit: "mL",
      retryPrompt: "Check the unit in your final answer.",
    } as const;
    const result = suggestTeacherFeedback(exercise, {
      response: "250 × 3 = 750 litres", finalValue: 750, finalUnit: "L",
    });
    expect(result).toMatchObject({
      source: "REVIEWED_RUBRIC", observations: { value: "MATCH", unit: "CHECK" },
      nextPractice: exercise.retryPrompt, publishable: false,
    });
    expect(JSON.stringify(result)).not.toContain("750");
    expect(suggestTeacherFeedback(exercise, {
      response: "250 × 3 = 750 mL", finalValue: 750, finalUnit: "mL",
    })).toMatchObject({ observations: { value: "MATCH", unit: "MATCH" }, nextPractice: null });
  });

  it("does not apply Math or Politics taxonomy to an unsupported exercise", () => {
    expect(suggestTeacherFeedback({ kind: "teacher-review" }, { response: "Synthetic reading response." }))
      .toEqual({ status: "TEACHER_REVIEW_REQUIRED", publishable: false, source: "TEACHER_ONLY" });
  });
});
