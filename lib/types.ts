// Single source of truth for data shapes. Only person 3 changes this file.
// DB rows use snake_case to match Postgres columns exactly.
// Mastery and scores are stored 0..1; the UI shows them as percentages.

export type UUID = string;

// ---------- Database rows (mirror supabase/migrations/0001_init.sql) ----------

export interface Course {
  id: UUID;
  name: string;
  exam_date: string | null; // ISO date, e.g. "2027-01-20"
  lectures?: Lecture[]; // syllabus lectures with their колоквиум (migration 0005)
}

// Колоквиум 1 or 2; 0 = the whole exam (испит).
export type Kolok = 0 | 1 | 2;
export interface Lecture { n: number; title: string; exercise: number | null; partial: 1 | 2 }

export interface Topic {
  id: UUID;
  course_id: UUID;
  name: string;
  exam_weight: number; // share of exam points, 0..1, sums to ~1 per course
}

export interface Chunk {
  id: UUID;
  course_id: UUID;
  topic_id: UUID | null;
  content: string;
  source: string; // file name, e.g. "predavanje-03.pdf"
  page: number | null;
  // embedding is only read inside SQL (match_chunks), never sent to the client
}

export interface PastQuestion {
  id: UUID;
  course_id: UUID;
  topic_id: UUID | null;
  text: string;
  points: number;
  year: number | null;
}

export type QuestionType = "mcq" | "short";

export interface RubricItem {
  criterion: string; // what a correct answer must contain
  points: number;
}

export interface Question {
  id: UUID;
  topic_id: UUID;
  type: QuestionType;
  prompt: string;
  options: string[] | null; // mcq only
  answer: string; // mcq: the correct option text; short: model answer
  rubric: RubricItem[] | null; // short only
  source_chunk_ids: UUID[]; // empty = unverified AI content
  past_question_id?: UUID | null; // set for mock-exam variants of a past exam question
  points?: number | null; // mock-exam points
}

export interface Attempt {
  id: UUID;
  user_id: UUID;
  question_id: UUID;
  answer: string;
  score: number; // 0..1
  feedback: string | null;
}

export interface Mastery {
  user_id: UUID;
  topic_id: UUID;
  score: number; // 0..1
}

export type PlanKind = "initial" | "retake";

export interface PlanItem {
  date: string; // ISO date
  topic_id: UUID;
  topic_name: string;
  minutes: number;
  activity: "practice" | "mock" | "review";
  priority: number; // exam_weight * (1 - mastery)
}

export interface Plan {
  id: UUID;
  user_id: UUID;
  course_id: UUID;
  kind: PlanKind;
  items: PlanItem[];
}

export interface ExamResult {
  id: UUID;
  user_id: UUID;
  course_id: UUID;
  score: number; // points as reported by the student, 0..100
  passed: boolean;
}

// ---------- API contracts (one pair per route in app/api) ----------

// Questions sent to the client never include the answer or rubric.
// How the student answers; shown as a tag on the question.
export type AnswerFormat = "single" | "multi" | "gap" | "numeric" | "essay" | "short";
export type PublicQuestion = Omit<Question, "answer" | "rubric" | "past_question_id" | "points"> & { format: AnswerFormat };

export interface Citation {
  chunk_id: UUID;
  source: string;
  page: number | null;
  quote: string;
  full?: string; // the whole source passage, shown when the student opens the source
}

// POST /api/diagnostic
export interface DiagnosticRequest { courseId: UUID; partial?: Kolok }
export interface DiagnosticResponse { questions: PublicQuestion[] }

// POST /api/answer
export interface AnswerRequest {
  questionId: UUID;
  answer: string;
  diagnosticIndex?: number; // diagnostic only: answers already given on this topic in this diagnostic
}
export interface AnswerResponse {
  score: number; // 0..1
  feedback: string;
  correctAnswer: string;
  rubric: { criterion: string; points: number; earned: number }[] | null;
  citations: Citation[];
  mastery: { topic_id: UUID; before: number; after: number };
}

// POST /api/plan
export interface PlanRequest { courseId: UUID; examDate: string; partial?: Kolok }
export interface PlanResponse { plan: Plan; mastery: (Mastery & { topic_name: string })[] }

// POST /api/practice
export interface PracticeRequest { topicId: UUID; n: number; partial?: Kolok }
export interface PracticeResponse { questions: PublicQuestion[] }

// POST /api/mock
export interface MockRequest { courseId: UUID; partial?: Kolok }
export interface MockExam {
  course_id: UUID;
  duration_minutes: number;
  total_points: number;
  questions: (PublicQuestion & { points: number; based_on_year: number | null })[];
}
export interface MockResponse { exam: MockExam }

// POST /api/result
export interface ResultRequest {
  courseId: UUID;
  score: number;
  passed: boolean;
  examText?: string; // optional pasted text of the real exam
  retakeDate?: string; // ISO date of the retake; default today + 14 days
}

// POST /api/lesson-plan: one lesson per day for the next two weeks (Qwen writes it; code decides
// topics, minutes and mock days; source "code" = the model was unavailable and code wrote it).
export interface LessonDay {
  date: string;
  topic_ids: UUID[];
  title: string;
  lectures: string[]; // "Предавање N: …"
  exercises: string[]; // "Вежби N: …"
  tasks: string[];
  minutes: number;
  mock: boolean;
}
export interface LessonPlanRequest { courseId: UUID; examDate: string }
export interface LessonPlanResponse { days: LessonDay[]; source: "ai" | "code"; model?: string; cached?: boolean; pending?: boolean; reason?: string }

// GET /api/course: the demo course with its topics
export interface CourseResponse { course: Course; topics: Topic[]; pastExams: number; pastYears: number[]; pastQuestions: number }
export interface ResultResponse { result: ExamResult; plan: Plan; mastery: PlanResponse["mastery"] }

// GET /api/courses: the course picker
export interface CourseSummary { id: UUID; name: string; exam_date: string | null; topics: number; pastQuestions: number }

// GET /api/auth/me
export interface AuthUserInfo { id: UUID; email: string; role: "admin" | "student" }

// GET /api/admin/courses: what the admin page shows per course
export interface AdminTopic extends Topic { chunks: number; questions: number }
export interface AdminCourse extends Course {
  topics: AdminTopic[];
  chunks: number;
  unembedded: number;
  pastQuestions: number;
  pastWithoutVariant: string[]; // past question ids that have no mock-exam variant yet
  sources: { source: string; chunks: number }[];
}

// POST /api/admin/import: what the admin sees after "Готово"
export interface ImportResponse {
  courseId: UUID;
  topics: { name: string; questions: number }[];
  lectures: { n: string; title: string; questions: number; exercise: string | null }[];
  exercises: number;
  chunks: number;
  questions: number;
  pastQuestions: number;
  stats: Record<string, number>;
}

// POST /api/progress: finished plan days (gain = mastery change on the session's topic, 0..1)
export interface DayProgress { day: string; questions: number; answered: number; gain: number }
export interface ProgressRequest { courseId: UUID; done?: DayProgress }
export interface ProgressResponse { days: DayProgress[] }

// GET /api/admin/course?id=…: the admin "Уреди предмет" page.
export interface AdminCourseDetail {
  id: UUID;
  name: string;
  files: { name: string | null; questions: number }[]; // null = the course's first import (name unknown)
  syllabusFile: string | null;
  exercises: number;
  lectures: (Lecture & { questions: number })[];
  topics: { id: UUID; name: string; lectures: number[] }[];
}
