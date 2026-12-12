// POST /api/admin/past-questions { courseId, items: [{ text, points?, year?, topicId?, topic? }] }:
// add past exam questions (topic by id or by name). Mock-exam variants are written by /api/admin/generate.
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/server";

type Item = { text?: string; points?: number; year?: number | null; topicId?: string | null; topic?: string | null };

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ courseId?: string; items?: Item[] }>(req);
    const courseId = need(b.courseId, "courseId");
    const items = (b.items ?? []).filter((i) => i.text?.trim());
    if (!items.length) throw new HttpError(400, "No questions");
    const sb = db();
    const { data: topics } = await sb.from("topics").select("id, name").eq("course_id", courseId);
    const byName = new Map((topics ?? []).map((t) => [t.name.toLowerCase(), t.id as string]));
    const ids = new Set((topics ?? []).map((t) => t.id as string));
    const rows = items.map((i) => ({
      course_id: courseId,
      topic_id: i.topicId && ids.has(i.topicId) ? i.topicId : (i.topic ? byName.get(i.topic.toLowerCase()) ?? null : null),
      text: i.text!.trim(),
      points: Number(i.points) > 0 ? Number(i.points) : 10,
      year: i.year ? Number(i.year) : null,
    }));
    const { error } = await sb.from("past_questions").insert(rows);
    if (error) throw error;
    return Response.json({ inserted: rows.length });
  } catch (e) {
    return fail(e);
  }
}
