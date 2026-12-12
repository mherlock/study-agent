import { connection } from "next/server";
// POST /api/admin/embed: embed chunks that have no embedding yet (100 per call; call until remaining = 0).
// Chunks without a topic are assigned to the topic whose name embedding is closest.
import { fail, readBody, need } from "@/lib/api";
import { queryBody, requireAdmin } from "@/lib/admin";
import { embed } from "@/lib/ai/embed";
import { db } from "@/lib/server";

export const maxDuration = 120;

const cos = (a: number[], b: number[]) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / Math.sqrt(na * nb);
};

type Body = { courseId: string };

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
    const { courseId } = await getBody();
    need(courseId, "courseId");
    const sb = db();
    const { data: rows, error } = await sb.from("chunks").select("id, content, topic_id").eq("course_id", courseId).is("embedding", null).limit(100);
    if (error) throw error;
    if (rows.length) {
      const vecs = await embed(rows.map((r) => r.content), "RETRIEVAL_DOCUMENT");
      const { data: topics } = await sb.from("topics").select("id, name").eq("course_id", courseId);
      const tv = topics?.length ? await embed(topics.map((t) => t.name), "RETRIEVAL_QUERY") : [];
      await Promise.all(rows.map((r, i) => {
        let topic_id = r.topic_id;
        if (!topic_id && topics?.length) {
          const sims = tv.map((v) => cos(v, vecs[i]));
          topic_id = topics[sims.indexOf(Math.max(...sims))].id;
        }
        return sb.from("chunks").update({ embedding: JSON.stringify(vecs[i]), topic_id }).eq("id", r.id);
      }));
    }
    const { count } = await sb.from("chunks").select("id", { count: "exact", head: true }).eq("course_id", courseId).is("embedding", null);
    return Response.json({ embedded: rows.length, remaining: count ?? 0 });
  } catch (e) {
    return fail(e);
  }
}
