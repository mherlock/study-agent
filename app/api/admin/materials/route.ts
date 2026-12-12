// POST /api/admin/materials { courseId, topicId?, source, text, replace? }: add a material file's text
// to the course library as chunks (no embeddings yet; the /admin page calls /api/admin/embed next).
// replace=true first removes the chunks already stored under the same source name.
// DELETE ?courseId=…&source=…: remove one material file's chunks.
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { chunkText } from "@/lib/ingest/chunk";
import { db } from "@/lib/server";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ courseId?: string; topicId?: string | null; source?: string; text?: string; replace?: boolean }>(req);
    const courseId = need(b.courseId, "courseId");
    const source = need(b.source?.trim(), "source");
    const chunks = chunkText(need(b.text, "text"));
    if (!chunks.length) throw new HttpError(400, "No usable text in this file");
    const sb = db();
    if (b.topicId) {
      const { data: t } = await sb.from("topics").select("id").eq("id", b.topicId).eq("course_id", courseId).maybeSingle();
      if (!t) throw new HttpError(400, "Topic is not in this course");
    }
    if (b.replace) await sb.from("chunks").delete().eq("course_id", courseId).eq("source", source);
    for (let i = 0; i < chunks.length; i += 200) {
      const { error } = await sb.from("chunks").insert(chunks.slice(i, i + 200).map((c) => ({
        course_id: courseId, topic_id: b.topicId || null, content: c.content, source, page: c.page,
      })));
      if (error) throw error;
    }
    return Response.json({ chunks: chunks.length });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  try {
    await requireAdmin(req);
    const url = new URL(req.url);
    const courseId = need(url.searchParams.get("courseId"), "courseId");
    const source = need(url.searchParams.get("source"), "source");
    const { error } = await db().from("chunks").delete().eq("course_id", courseId).eq("source", source);
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
