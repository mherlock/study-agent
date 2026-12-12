"use client";
// Browser side: Supabase Auth session (or the guest device id) and typed API calls.
import type { SupabaseClient } from "@supabase/supabase-js";
import { browser } from "@/lib/supabase";
import type * as T from "@/lib/types";

export function deviceId(): string {
  let id = localStorage.getItem("deviceId");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("deviceId", id);
  }
  return id;
}

let sb: SupabaseClient | null = null;
export function auth() {
  sb ??= browser();
  return sb.auth;
}

async function token(): Promise<string | null> {
  const { data } = await auth().getSession();
  return data.session?.access_token ?? null;
}

async function call<Res>(path: string, body?: unknown, method?: string): Promise<Res> {
  const t = await token();
  const res = await fetch(path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json", "x-device-id": deviceId(), ...(t ? { authorization: `Bearer ${t}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as Res;
}

export const api = {
  courses: () => call<{ courses: T.CourseSummary[] }>("/api/courses"),
  course: (courseId?: string) => call<T.CourseResponse>(courseId ? `/api/course?courseId=${encodeURIComponent(courseId)}` : "/api/course"),
  me: () => call<{ user: T.AuthUserInfo | null }>("/api/auth/me"),
  signup: (email: string, password: string) => call<{ ok: true }>("/api/auth/signup", { email, password }),
  diagnostic: (b: T.DiagnosticRequest) => call<T.DiagnosticResponse>("/api/diagnostic", b),
  answer: (b: T.AnswerRequest) => call<T.AnswerResponse>("/api/answer", b),
  plan: (b: T.PlanRequest) => call<T.PlanResponse>("/api/plan", b),
  practice: (b: T.PracticeRequest) => call<T.PracticeResponse>("/api/practice", b),
  mock: (b: T.MockRequest) => call<T.MockResponse>("/api/mock", b),
  result: (b: T.ResultRequest) => call<T.ResultResponse>("/api/result", b),
  lessonPlan: (b: T.LessonPlanRequest) => call<T.LessonPlanResponse>("/api/lesson-plan", b),
};

type TopicIn = { id?: string; name: string; weight: number };
export const adminApi = {
  courses: () => call<{ courses: T.AdminCourse[] }>("/api/admin/courses"),
  createCourse: (b: { name: string; exam_date: string | null; topics: TopicIn[] }) => call<{ course: T.Course }>("/api/admin/courses", b),
  updateCourse: (b: { id: string; name?: string; exam_date?: string | null; topics?: TopicIn[] }) => call<{ ok: true }>("/api/admin/courses", b, "PATCH"),
  deleteCourse: (id: string) => call<{ ok: true }>(`/api/admin/courses?id=${encodeURIComponent(id)}`, undefined, "DELETE"),
  addMaterial: (b: { courseId: string; topicId: string | null; source: string; text: string; replace: boolean }) => call<{ chunks: number }>("/api/admin/materials", b),
  deleteMaterial: (courseId: string, source: string) =>
    call<{ ok: true }>(`/api/admin/materials?courseId=${encodeURIComponent(courseId)}&source=${encodeURIComponent(source)}`, undefined, "DELETE"),
  addPast: (b: { courseId: string; items: { text: string; points?: number; year?: number | null; topicId?: string | null; topic?: string | null }[] }) =>
    call<{ inserted: number }>("/api/admin/past-questions", b),
  embed: (courseId: string) => call<{ embedded: number; remaining: number }>("/api/admin/embed", { courseId }),
  generate: (b: { topicId?: string; n?: number; pastQuestionId?: string }) => call<{ inserted: number }>("/api/admin/generate", b),
};
