// GET /api/admin/embed-qwen?token=…&courseId=…: fill chunks.embedding_qwen (512 dims) one request
// at a time, 8 chunks per request. Call again until remaining = 0. Gemini's column is untouched.
import { connection } from "next/server";
import { fail, need } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { llmEmbed, withLock } from "@/lib/ai/litellm";
import { db } from "@/lib/server";

export const maxDuration = 120;

export async function GET(req: Request) {
  await connection(); // never prerender
  try {
    await requireAdmin(req);
    const courseId = need(new URL(req.url).searchParams.get("courseId"), "courseId");
    const sb = db();
    const started = Date.now();
    let done = 0;
    const res = await withLock("qwen-embed", 110, 20000, async () => {
      while (Date.now() - started < 80000) {
        const { data: rows, error } = await sb.from("chunks").select("id, content").eq("course_id", courseId).is("embedding_qwen", null).limit(8);
        if (error) throw error;
        if (!rows?.length) break;
        const vecs = await llmEmbed(rows.map((r) => r.content), "document");
        for (let i = 0; i < rows.length; i++) {
          const { error: e2 } = await sb.from("chunks").update({ embedding_qwen: JSON.stringify(vecs[i]) }).eq("id", rows[i].id);
          if (e2) throw e2;
        }
        done += rows.length;
      }
      return true;
    });
    const { count } = await sb.from("chunks").select("id", { count: "exact", head: true }).eq("course_id", courseId).is("embedding_qwen", null);
    return Response.json({ embedded: done, remaining: count ?? null, busy: res === null });
  } catch (e) {
    if (e instanceof Error && !("status" in e)) return Response.json({ error: e.message }, { status: 502 });
    return fail(e);
  }
}
