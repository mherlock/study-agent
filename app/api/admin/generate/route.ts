import { connection } from "next/server";
// POST /api/admin/generate: grow the question bank.
// { topicId, n } writes n practice questions for a topic from its chunks (styled after past exams);
// { pastQuestionId } writes one mock-exam variant of a past exam question.
import { fail, readBody, HttpError } from "@/lib/api";
import { queryBody, requireAdmin } from "@/lib/admin";
import { writeQuestions, writeVariant } from "@/lib/ai/questions";
import { retrieve } from "@/lib/retrieval/retrieve";
import { db, shuffle } from "@/lib/server";
import type { PastQuestion, Topic } from "@/lib/types";

export const maxDuration = 300;

type Body = { topicId?: string; n?: number; pastQuestionId?: string; debug?: string; answer?: string };

export async function GET(req: Request) {
  await connection(); // never prerender
  return handle(req, () => Promise.resolve(queryBody(req) as unknown as Body));
}

export async function POST(req: Request) {
  return handle(req, () => readBody<Body>(req));
}

async function handle(req: Request, getBody: () => Promise<Body>) {
  try {
    await requireAdmin(req);
    const body = await getBody();
    const sb = db();
    if (body.pastQuestionId) {
      const { data: past } = await sb.from("past_questions").select("*").eq("id", body.pastQuestionId).single();
      if (!past) throw new HttpError(404, "Past question not found");
      const p = past as PastQuestion;
      const chunks = await retrieve(p.text, p.course_id, p.topic_id ?? undefined, 4);
      let topicId = p.topic_id ?? chunks[0]?.topic_id;
      if (!topicId) {
        const { data: t } = await sb.from("topics").select("id").eq("course_id", p.course_id).limit(1).single();
        topicId = t!.id;
      }
      const q = await writeVariant(p, topicId!, chunks);
      if (!q) throw new HttpError(502, "Model returned no usable question");
      const { error } = await sb.from("questions").insert(q);
      if (error) throw error;
      return Response.json({ inserted: 1 });
    }
    if (body.debug === "grade") {
      const { gradeShort } = await import("@/lib/ai/questions");
      const { debug } = await import("@/lib/ai/ollama");
      const { data: q } = await sb.from("questions").select("*").eq("type", "short").limit(1).single();
      const { data: ch } = await sb.from("chunks").select("id, topic_id, content, source, page").eq("topic_id", q!.topic_id).limit(3);
      const g = await gradeShort(q as never, String((body as { answer?: string }).answer ?? "Делумен одговор."), (ch ?? []).map((c) => ({ ...c, similarity: 1 })));
      return Response.json({ grade: g, raw: debug.lastRaw });
    }
    if (body.debug) {
      const { chat } = await import("@/lib/ai/ollama");
      const t0 = Date.now();
      const raw = await chat([{ role: "user", content: String(body.debug) }], body.debug === "json" ? { type: "object", properties: { answer: { type: "string" } }, required: ["answer"] } : undefined).catch((e) => `ERR ${e}`);
      return Response.json({ ms: Date.now() - t0, raw, model: process.env.OLLAMA_MODEL });
    }
    if (!body.topicId) throw new HttpError(400, "Missing topicId or pastQuestionId");
    const { data: topic } = await sb.from("topics").select("*").eq("id", body.topicId).single();
    if (!topic) throw new HttpError(404, "Topic not found");
    const t = topic as Topic;
    const { data: all } = await sb.from("chunks").select("id, topic_id, content, source, page").eq("topic_id", t.id);
    const chunks = shuffle((all ?? []).map((c) => ({ ...c, similarity: 1 }))).slice(0, 6);
    if (!chunks.length) throw new HttpError(400, "Topic has no chunks");
    const { data: style } = await sb.from("past_questions").select("*").eq("course_id", t.course_id).eq("topic_id", t.id).limit(6);
    const qs = await writeQuestions(t, chunks, Math.min(8, body.n ?? 6), (style ?? []) as PastQuestion[]);
    if (qs.length) {
      const { error } = await sb.from("questions").insert(qs);
      if (error) throw error;
    }
    if (!qs.length) {
      const { debug } = await import("@/lib/ai/ollama");
      return Response.json({ inserted: 0, raw: debug.lastRaw.slice(0, 4000) });
    }
    return Response.json({ inserted: qs.length });
  } catch (e) {
    return fail(e);
  }
}
