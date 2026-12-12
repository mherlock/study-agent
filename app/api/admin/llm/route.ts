// GET /api/admin/llm?token=…&op=models|chat|embed|lesson (lesson: &examDate=, zero mastery on every topic): checks the LiteLLM connection from the server
// (the dev sandbox cannot reach the proxy). chat/embed send one tiny request, under the lock.
import { after, connection } from "next/server";
import { fail } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { chatModel, embedModel, listModels, llmChat, llmEmbed, withLock } from "@/lib/ai/litellm";
import { lessonPlan } from "@/lib/ai/lessonPlan";
import { db, getCourse } from "@/lib/server";

export const maxDuration = 300;

export async function GET(req: Request) {
  await connection(); // never prerender
  try {
    await requireAdmin(req);
    const op = new URL(req.url).searchParams.get("op") ?? "models";
    const t0 = Date.now();
    if (op === "models") return Response.json({ chatModel: chatModel(), embedModel: embedModel(), models: await listModels() });
    if (op === "lesson") {
      const { course, topics } = await getCourse();
      const examDate = new URL(req.url).searchParams.get("examDate") ?? new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
      const mastery = topics.map((t) => ({ user_id: "", topic_id: t.id, score: 0 }));
      if (new URL(req.url).searchParams.get("async") === "1") {
        // Runs after the response (fetch tools time out at 60s); the outcome lands in lesson_plans
        // under key "debug:last" (model column = source + reason + ms).
        after(async () => {
          const r = await lessonPlan(course.id, course.name, examDate, topics, mastery, { timeoutMs: 240000, lockWaitMs: 0 });
          await db().from("lesson_plans").upsert({ key: "debug:last", course_id: course.id, days: r.days,
            model: `${r.source} ${r.model ?? ""} ${r.reason ?? ""} ${Date.now() - t0}ms`.slice(0, 300) });
        });
        return Response.json({ started: true });
      }
      const r = await lessonPlan(course.id, course.name, examDate, topics, mastery);
      return Response.json({ ...r, ms: Date.now() - t0 });
    }
    if (op === "chat") {
      const text = await withLock("qwen", 100, 20000, () => llmChat([{ role: "user", content: "Одговори со еден збор: колку е 2+2?" }], 85000));
      return Response.json({ text, ms: Date.now() - t0 });
    }
    const v = await withLock("qwen-embed", 60, 20000, () => llmEmbed(["Што е проточност?"], "query"));
    return Response.json({ dims: v?.[0]?.length, head: v?.[0]?.slice(0, 4), ms: Date.now() - t0 });
  } catch (e) {
    if (e instanceof Error && !("status" in e)) return Response.json({ error: e.message }, { status: 502 });
    return fail(e);
  }
}
