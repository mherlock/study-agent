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
  progress: (b: T.ProgressRequest) => call<T.ProgressResponse>("/api/progress", b),
};

export const adminApi = {
  courses: () => call<{ courses: T.AdminCourse[] }>("/api/admin/courses"),
  deleteCourse: (id: string) => call<{ ok: true }>(`/api/admin/courses?id=${encodeURIComponent(id)}`, undefined, "DELETE"),
  importCourse: (b: { name: string; syllabus: string; rows: unknown[] }) => call<T.ImportResponse>("/api/admin/import", b),
  embed: (courseId: string) => call<{ embedded: number; remaining: number }>("/api/admin/embed", { courseId }),
  image: (b: { name: string; data: string; type: string }) => call<{ url: string }>("/api/admin/image", b),
};
