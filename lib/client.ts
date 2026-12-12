"use client";
// Browser side: device id (no accounts during the hackathon) and typed API calls.
import type * as T from "@/lib/types";

export function deviceId(): string {
  let id = localStorage.getItem("deviceId");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("deviceId", id);
  }
  return id;
}

async function call<Res>(path: string, body?: unknown): Promise<Res> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", "x-device-id": deviceId() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as Res;
}

export const api = {
  course: () => call<T.CourseResponse>("/api/course"),
  diagnostic: (b: T.DiagnosticRequest) => call<T.DiagnosticResponse>("/api/diagnostic", b),
  answer: (b: T.AnswerRequest) => call<T.AnswerResponse>("/api/answer", b),
  plan: (b: T.PlanRequest) => call<T.PlanResponse>("/api/plan", b),
  practice: (b: T.PracticeRequest) => call<T.PracticeResponse>("/api/practice", b),
  mock: (b: T.MockRequest) => call<T.MockResponse>("/api/mock", b),
  result: (b: T.ResultRequest) => call<T.ResultResponse>("/api/result", b),
  lessonPlan: (b: T.LessonPlanRequest) => call<T.LessonPlanResponse>("/api/lesson-plan", b),
};
