import {familyP1Auth, familyP1Enabled, readCustomerSession, type AuthConfig} from './family-p1-session';

export function handleFamilyLearningPilot(request: Request, settings: Record<string, unknown>, mode?: string) {
  if (!familyP1Enabled(settings, mode)) {
    return new Response(null, {status: 404, headers: {'Cache-Control': 'private, no-store'}});
  }
  return readFamilyLearning(request, familyP1Auth(settings), settings.FAMILY_LEARNING_PROVIDER as FamilyLearningProvider | undefined);
}

export type PublishedTeacherArrangement = {
  teacherName: string;
  meeting: string | null;
  delivery: 'ONLINE' | 'IN_PERSON' | null;
};
export type PublishedStudyPlan = {period: string; goals: string[]};
export type LearningCourse = {
  title: string;
  teacherArrangement: PublishedTeacherArrangement | null;
  practiceTitle: string | null;
  status: 'ASSIGNED' | 'SUBMITTED' | 'REVIEWED';
  feedback?: {summary: string; nextPractice: string | null};
};
export type LearningAcademyLesson = {
  startsAt: string;
  endsAt: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
  attendance: 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | null;
  summary?: string;
};
export type LearningAcademyProgress = {assigned: number; submitted: number; reviewed: number};
export type LearningAcademyReport = {period: string; summary: string};
export type LearningAcademyCourse = {
  title: string;
  lessons: LearningAcademyLesson[];
  progress: LearningAcademyProgress;
  reports?: LearningAcademyReport[];
};
export type LearningSubject = {
  ref: string;
  name: string;
  plan: PublishedStudyPlan | null;
  courses: LearningCourse[];
  academyCourses?: LearningAcademyCourse[];
};
export type FamilyLearning = {role: 'STUDENT' | 'PARENT'; students: LearningSubject[]};

/** A server-owned adapter must bind the session to an authorized Canonical Principal,
 * intersect live family/student scope with assignments and Consent, and recheck it
 * before delivery. No identity or subject selector is accepted from the browser. */
export interface FamilyLearningProvider {
  resolve(identity: {customerId: string; sessionHash: string}): Promise<{
    readAssignedProgress(): Promise<unknown>;
    assertCurrent(): Promise<void | boolean>;
  } | null>;
}

const headers = {'Cache-Control': 'private, no-store', 'Vary': 'Cookie'};
const failure = (status: number) => Response.json({error: 'FAMILY_LEARNING_UNAVAILABLE'}, {status, headers});
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const label = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 180;
const MAX_ACADEMY_COURSES = 20;
const MAX_ACADEMY_LESSONS = 20;
const MAX_ACADEMY_REPORTS = 8;

const boundedText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function isoDateTime(value: unknown): value is string {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
      !Number.isFinite(Date.parse(value))) return false;
  const date = value.slice(0,10);
  const midnight = new Date(date+'T00:00:00Z');
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().slice(0,10) === date;
}

const progressCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

function academyProgress(raw: unknown): LearningAcademyProgress | null {
  if (!record(raw) || !progressCount(raw.assigned) || !progressCount(raw.submitted) ||
      !progressCount(raw.reviewed) || raw.assigned < raw.submitted || raw.submitted < raw.reviewed) return null;
  return {assigned: raw.assigned, submitted: raw.submitted, reviewed: raw.reviewed};
}

function publishedLessonSummary(raw: Record<string, unknown>): string | undefined {
  if (raw.summaryPublication !== 'PUBLISHED' || !boundedText(raw.summary, 2000)) return undefined;
  return raw.summary;
}

function academyLesson(raw: unknown): LearningAcademyLesson | null {
  if (!record(raw) || !isoDateTime(raw.startsAt) || !isoDateTime(raw.endsAt) ||
      Date.parse(raw.endsAt) <= Date.parse(raw.startsAt) ||
      (raw.status !== 'SCHEDULED' && raw.status !== 'COMPLETED' && raw.status !== 'CANCELLED') ||
      (raw.attendance !== null && raw.attendance !== 'PRESENT' && raw.attendance !== 'ABSENT' &&
        raw.attendance !== 'LATE' && raw.attendance !== 'LEAVE')) return null;
  const summary = publishedLessonSummary(raw);
  return {startsAt: raw.startsAt, endsAt: raw.endsAt, status: raw.status,
    attendance: raw.attendance, ...(summary ? {summary} : {})};
}

function academyReports(raw: unknown): LearningAcademyReport[] | undefined | null {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length > MAX_ACADEMY_REPORTS) return null;
  const reports: LearningAcademyReport[] = [];
  for (const item of raw) {
    if (!record(item) || item.publication !== 'PUBLISHED' || !boundedText(item.period, 60) ||
        !boundedText(item.summary, 4000)) continue;
    reports.push({period: item.period, summary: item.summary});
  }
  return reports;
}

function academyCourse(raw: unknown): LearningAcademyCourse | null {
  if (!record(raw) || !label(raw.title) || !Array.isArray(raw.lessons) || raw.lessons.length > MAX_ACADEMY_LESSONS) return null;
  const lessons: LearningAcademyLesson[] = [];
  for (const lesson of raw.lessons) {
    const projected = academyLesson(lesson);
    if (!projected) return null;
    lessons.push(projected);
  }
  const progress = academyProgress(raw.progress);
  if (!progress) return null;
  const reports = academyReports(raw.reports);
  if (reports === null) return null;
  return {title: raw.title, lessons, progress, ...(reports !== undefined ? {reports} : {})};
}

function academyCourses(raw: unknown): LearningAcademyCourse[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ACADEMY_COURSES) return null;
  const courses: LearningAcademyCourse[] = [];
  for (const course of raw) {
    const projected = academyCourse(course);
    if (!projected) return null;
    courses.push(projected);
  }
  return courses;
}

function publishedPlan(raw: unknown): PublishedStudyPlan | null {
  if (!record(raw) || raw.publication !== 'PUBLISHED' || !label(raw.period) ||
      !Array.isArray(raw.goals) || raw.goals.length > 8 || !raw.goals.every(label)) return null;
  return {period: raw.period, goals: raw.goals};
}

function publishedTeacher(raw: unknown): PublishedTeacherArrangement | null {
  if (!record(raw) || raw.publication !== 'PUBLISHED' || !label(raw.teacherName) ||
      !(raw.meeting === null || label(raw.meeting)) ||
      (raw.delivery !== null && raw.delivery !== 'ONLINE' && raw.delivery !== 'IN_PERSON')) return null;
  return {teacherName: raw.teacherName, meeting: raw.meeting, delivery: raw.delivery};
}

function publishedFeedback(raw: unknown): LearningCourse['feedback'] {
  const copy = (value: unknown): value is string =>
    typeof value === 'string' && value.trim().length > 0 && value.length <= 1200;
  if (!record(raw) || raw.publication !== 'PUBLISHED' || !copy(raw.summary) ||
      !(raw.nextPractice === null || copy(raw.nextPractice))) return undefined;
  return {summary: raw.summary, nextPractice: raw.nextPractice};
}

export function projectFamilyLearning(raw: unknown): FamilyLearning | null {
  if (!record(raw) || (raw.role !== 'STUDENT' && raw.role !== 'PARENT') || !Array.isArray(raw.students) ||
      raw.students.length > 20 || (raw.role === 'STUDENT' && raw.students.length > 1)) return null;
  const students: LearningSubject[] = [];
  for (const student of raw.students) {
    if (!record(student) || typeof student.ref !== 'string' || !/^stu_[a-f0-9]{32}$/.test(student.ref) ||
        students.some(item => item.ref === student.ref) || !label(student.name) ||
        !Array.isArray(student.courses) || student.courses.length > 20) return null;
    const courses: LearningCourse[] = [];
    for (const course of student.courses) {
      if (!record(course) || !label(course.title) || !(course.practiceTitle === null || label(course.practiceTitle)) ||
          (course.status !== 'ASSIGNED' && course.status !== 'SUBMITTED' && course.status !== 'REVIEWED')) return null;
      const feedback = course.status === 'REVIEWED' ? publishedFeedback(course.feedback) : undefined;
      courses.push({title: course.title, teacherArrangement: publishedTeacher(course.teacherArrangement),
        practiceTitle: course.practiceTitle, status: course.status, ...(feedback ? {feedback} : {})});
    }
    const projectedAcademyCourses = raw.role === 'PARENT' && student.academyCourses !== undefined
      ? academyCourses(student.academyCourses)
      : undefined;
    if (projectedAcademyCourses === null) return null;
    students.push({ref: student.ref, name: student.name, plan: publishedPlan(student.plan), courses,
      ...(projectedAcademyCourses !== undefined ? {academyCourses: projectedAcademyCourses} : {})});
  }
  return {role: raw.role, students};
}

export async function readFamilyLearning(request: Request, auth: AuthConfig | null, provider?: FamilyLearningProvider) {
  const url = new URL(request.url);
  if (request.method !== 'GET') return failure(405);
  if (url.search || request.headers.has('authorization') || request.headers.has('x-project-id') ||
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      (request.headers.has('origin') && request.headers.get('origin') !== url.origin)) return failure(403);
  if (!auth) return failure(503);
  try {
    const session = await readCustomerSession(request, auth, {touch: false});
    if (!session) return failure(401);
    if (!provider) return failure(503);
    const scope = await provider.resolve({customerId: session.id, sessionHash: session.token_hash});
    if (!scope) return failure(403);
    if (await scope.assertCurrent() === false) return failure(403);
    const result = projectFamilyLearning(await scope.readAssignedProgress());
    if (!result) return failure(503);
    const current = await readCustomerSession(request, auth, {touch: false});
    if (!current || current.id !== session.id || current.token_hash !== session.token_hash) return failure(401);
    if (await scope.assertCurrent() === false) return failure(403);
    if (current.valid_until <= Date.now()) return failure(401);
    return Response.json(result, {headers});
  } catch {
    return failure(503);
  }
}
