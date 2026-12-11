// PLACEHOLDER course used by every stub route until real materials are seeded.
// Replace with the real course in supabase/seed.sql; keep the shapes.
import type { Citation, Course, MockExam, Plan, PlanItem, PublicQuestion, Topic } from "@/lib/types";

export const DEMO_USER_ID = "00000000-0000-0000-0000-0000000000aa";

export const course: Course = {
  id: "00000000-0000-0000-0000-000000000c01",
  name: "Бази на податоци (пример)",
  exam_date: "2027-01-25",
};

const t = (n: number) => `00000000-0000-0000-0000-0000000001${String(n).padStart(2, "0")}`;

export const topics: Topic[] = [
  { id: t(1), course_id: course.id, name: "ER модел", exam_weight: 0.2 },
  { id: t(2), course_id: course.id, name: "Релациона алгебра", exam_weight: 0.15 },
  { id: t(3), course_id: course.id, name: "SQL прашалници", exam_weight: 0.3 },
  { id: t(4), course_id: course.id, name: "Нормализација", exam_weight: 0.25 },
  { id: t(5), course_id: course.id, name: "Трансакции", exam_weight: 0.1 },
];

export const masteryAfterDiagnostic: Record<string, number> = {
  [t(1)]: 0.8,
  [t(2)]: 0.55,
  [t(3)]: 0.6,
  [t(4)]: 0.25,
  [t(5)]: 0.4,
};

const q = (n: number) => `00000000-0000-0000-0000-000000000${n}`;

export const questions: PublicQuestion[] = [
  {
    id: q(101), topic_id: t(4), type: "mcq",
    prompt: "Која нормална форма бара да нема транзитивни функционални зависности?",
    options: ["1НФ", "2НФ", "3НФ", "BCNF"],
    source_chunk_ids: ["chunk-norm-12"],
  },
  {
    id: q(102), topic_id: t(3), type: "mcq",
    prompt: "Која клаузула се користи за филтрирање на групи по GROUP BY?",
    options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"],
    source_chunk_ids: ["chunk-sql-07"],
  },
  {
    id: q(103), topic_id: t(4), type: "short",
    prompt: "Објасни ја разликата помеѓу 3НФ и BCNF со пример.",
    options: null,
    source_chunk_ids: ["chunk-norm-14"],
  },
  {
    id: q(104), topic_id: t(1), type: "mcq",
    prompt: "Како се претставува врска многу-кон-многу во релационен модел?",
    options: ["Со надворешен клуч", "Со посебна табела", "Со композитен атрибут", "Не може да се претстави"],
    source_chunk_ids: ["chunk-er-03"],
  },
  {
    id: q(105), topic_id: t(5), type: "short",
    prompt: "Што значи изолација (I) кај ACID својствата?",
    options: null,
    source_chunk_ids: [],
  },
];

export const citation: Citation = {
  chunk_id: "chunk-norm-14",
  source: "predavanje-07-normalizacija.pdf",
  page: 12,
  quote: "Релацијата е во BCNF ако за секоја нетривијална зависност X → Y, X е суперклуч.",
};

function addDays(iso: string, d: number) {
  const date = new Date(iso);
  date.setDate(date.getDate() + d);
  return date.toISOString().slice(0, 10);
}

export function samplePlan(kind: "initial" | "retake", start: string): Plan {
  const order = [t(4), t(3), t(2), t(5), t(1)];
  const items: PlanItem[] = order.map((id, i) => {
    const topic = topics.find((x) => x.id === id)!;
    const priority = topic.exam_weight * (1 - masteryAfterDiagnostic[id]);
    return {
      date: addDays(start, i),
      topic_id: id,
      topic_name: topic.name,
      minutes: Math.round(30 + priority * 300),
      activity: i === 3 ? "mock" : "practice",
      priority: Math.round(priority * 1000) / 1000,
    };
  });
  return { id: `plan-${kind}`, user_id: DEMO_USER_ID, course_id: course.id, kind, items };
}

export const mockExam: MockExam = {
  course_id: course.id,
  duration_minutes: 90,
  total_points: 100,
  questions: [
    { ...questions[3], points: 20, based_on_year: 2025 },
    { ...questions[1], points: 30, based_on_year: 2024 },
    { ...questions[2], points: 30, based_on_year: 2025 },
    { ...questions[4], points: 20, based_on_year: 2023 },
  ],
};
