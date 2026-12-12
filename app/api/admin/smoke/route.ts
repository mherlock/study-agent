import { connection } from "next/server";
// GET /api/admin/smoke?token=…: runs the whole demo path against this deployment's own API
// (course → diagnostic → answers → plan → practice → mock → failed result → retake plan) and reports.
import { fail } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import type * as T from "@/lib/types";

export const maxDuration = 300;

export async function GET(req: Request) {
  await connection(); // never prerender
  try {
    await requireAdmin(req);
    const origin = new URL(req.url).origin;
    const device = crypto.randomUUID();
    const steps: Record<string, unknown> = {};
    const call = async <R,>(path: string, body?: unknown): Promise<R> => {
      const t0 = Date.now();
      const res = await fetch(origin + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { "content-type": "application/json", "x-device-id": device, "x-admin-token": process.env.ADMIN_TOKEN ?? "", cookie: req.headers.get("cookie") ?? "" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json();
      steps[`${path} #${Object.keys(steps).length}`] = { status: res.status, ms: Date.now() - t0, ...(res.ok ? {} : data) };
      if (!res.ok) throw new Error(`${path} ${res.status} ${JSON.stringify(data)}`);
      return data as R;
    };
    const out: Record<string, unknown> = { steps };
    try {
      const { course, topics } = await call<T.CourseResponse>("/api/course");
      const diag = await call<T.DiagnosticResponse>("/api/diagnostic", { courseId: course.id });
      out.diagnostic = diag.questions.map((q) => `${q.type}: ${q.prompt}`);
      // Answer the whole diagnostic with "Не знам": every topic must end at 0% mastery.
      const seen: Record<string, number> = {};
      for (const q of diag.questions) {
        const k = seen[q.topic_id] ?? 0;
        const a = await call<T.AnswerResponse>("/api/answer", { questionId: q.id, answer: "Не знам", diagnosticIndex: k });
        seen[q.topic_id] = k + 1;
        out[`answer ${q.type}`] = { score: a.score, mastery: a.mastery, citations: a.citations.length };
      }
      out.topicsInDiagnostic = `${Object.keys(seen).length}/${topics.length}`;
      const exam = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
      const plan = await call<T.PlanResponse>("/api/plan", { courseId: course.id, examDate: exam });
      out.allDontKnowIsZero = plan.mastery.every((m) => m.score === 0);
      out.plan = { items: plan.plan.items.length, first: plan.plan.items.slice(0, 4), mastery: plan.mastery.map((m) => `${m.topic_name} ${Math.round(m.score * 100)}%`) };
      const pr = await call<T.PracticeResponse>("/api/practice", { topicId: topics[0].id, n: 5 });
      const short = pr.questions.find((q) => q.type === "short");
      if (short) {
        const g = await call<T.AnswerResponse>("/api/answer", { questionId: short.id, answer: "Делумен одговор со една точна идеја." });
        out.shortGrade = { prompt: short.prompt, score: g.score, feedback: g.feedback, rubric: g.rubric, citations: g.citations };
      }
      const mock = await call<T.MockResponse>("/api/mock", { courseId: course.id });
      out.mock = { n: mock.exam.questions.length, points: mock.exam.questions.map((q) => q.points), first: mock.exam.questions[0]?.prompt };
      const day = new Date().toISOString().slice(0, 10);
      const prog = await call<T.ProgressResponse>("/api/progress", { courseId: course.id, done: { day, questions: 8, answered: 8, gain: 0.1 } });
      out.progress = prog.days;
      const r = await call<T.ResultResponse>("/api/result", { courseId: course.id, score: 38, passed: false });
      out.retake = { items: r.plan.items.length, first: r.plan.items.slice(0, 3) };
      out.ok = true;
    } catch (e) {
      out.ok = false;
      out.error = String(e);
    }
    return Response.json(out);
  } catch (e) {
    return fail(e);
  }
}
