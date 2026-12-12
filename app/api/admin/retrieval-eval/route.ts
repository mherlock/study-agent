// GET /api/admin/retrieval-eval?token=…&courseId=…&n=40: A/B of Gemini vs Qwen retrieval.
// For n bank questions, search with the question text over the whole course and check whether the
// chunk the question came from is the top hit (hit@1) or in the top 3 (hit@3).
import { connection } from "next/server";
import { fail, need } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { embed } from "@/lib/ai/embed";
import { llmEmbed, withLock } from "@/lib/ai/litellm";
import { db } from "@/lib/server";

export const maxDuration = 120;

export async function GET(req: Request) {
  await connection(); // never prerender
  try {
    await requireAdmin(req);
    const url = new URL(req.url);
    const courseId = need(url.searchParams.get("courseId"), "courseId");
    const n = Math.min(60, Number(url.searchParams.get("n") ?? 40));
    const sb = db();
    const { data: topics } = await sb.from("topics").select("id").eq("course_id", courseId);
    const { data: qs, error } = await sb.from("questions").select("id, prompt, source_chunk_ids")
      .in("topic_id", (topics ?? []).map((t) => t.id)).is("past_question_id", null).order("id").limit(400);
    if (error) throw error;
    // Spread the sample over the bank, and strip the gap-fill instruction line.
    const pool = (qs ?? []).filter((q) => q.source_chunk_ids?.length);
    const step = Math.max(1, Math.floor(pool.length / n));
    const sample = pool.filter((_, i) => i % step === 0).slice(0, n)
      .map((q) => ({ ...q, text: String(q.prompt).replace(/^Дополнете ја празнината \(____\):\s*/, "").replace(/____/g, "…") }));

    async function score(rpc: string, vecs: number[][]) {
      let h1 = 0, h3 = 0;
      for (let i = 0; i < sample.length; i++) {
        const { data, error: e } = await sb.rpc(rpc, { query_embedding: JSON.stringify(vecs[i]), p_course_id: courseId, p_topic_id: null, match_count: 3 });
        if (e) throw e;
        const ids = (data ?? []).map((r: { id: string }) => r.id);
        if (ids[0] === sample[i].source_chunk_ids[0]) h1++;
        if (ids.includes(sample[i].source_chunk_ids[0])) h3++;
      }
      return { hit1: +(h1 / sample.length).toFixed(3), hit3: +(h3 / sample.length).toFixed(3) };
    }

    const texts = sample.map((q) => q.text);
    const t0 = Date.now();
    const gem = await embed(texts, "RETRIEVAL_QUERY");
    const gemini = { ...(await score("match_chunks", gem)), ms: Date.now() - t0 };
    const t1 = Date.now();
    const qv: number[][] = [];
    const ok = await withLock("qwen-embed", 110, 20000, async () => {
      for (let i = 0; i < texts.length; i += 16) qv.push(...(await llmEmbed(texts.slice(i, i + 16), "query")));
      return true;
    });
    const qwen = ok ? { ...(await score("match_chunks_qwen", qv)), ms: Date.now() - t1 } : { busy: true };
    return Response.json({ n: sample.length, gemini, qwen });
  } catch (e) {
    if (e instanceof Error && !("status" in e)) return Response.json({ error: e.message }, { status: 502 });
    return fail(e);
  }
}
