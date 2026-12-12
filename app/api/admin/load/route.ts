// POST /api/admin/load: replace the course library from a JSON bundle made by scripts/ingest/bundle.mjs.
// Chunks are stored without embeddings; call /api/admin/embed next, then /api/admin/generate.
import { fail, readBody, need } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/server";

interface Bundle {
  course: { name: string; exam_date: string | null };
  topics: { name: string; weight: number }[];
  chunks: { source: string; page: number | null; topic: string | null; content: string }[];
  pastQuestions: { year: number | null; points: number; topic: string | null; text: string }[];
}

export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<Bundle>(req);
    need(b.course?.name, "course.name");
    const sb = db();
    await sb.from("courses").delete().eq("name", b.course.name); // cascades to the old library
    const { data: course, error } = await sb.from("courses").insert(b.course).select("id").single();
    if (error) throw error;
    const { data: topics, error: e2 } = await sb.from("topics")
      .insert(b.topics.map((t) => ({ course_id: course.id, name: t.name, exam_weight: t.weight }))).select("id, name");
    if (e2) throw e2;
    const tid = (name: string | null) => topics.find((t) => t.name === name)?.id ?? null;
    for (let i = 0; i < b.chunks.length; i += 200) {
      const { error: e3 } = await sb.from("chunks").insert(b.chunks.slice(i, i + 200).map((c) => ({
        course_id: course.id, topic_id: tid(c.topic), content: c.content, source: c.source, page: c.page,
      })));
      if (e3) throw e3;
    }
    const { error: e4 } = await sb.from("past_questions").insert(b.pastQuestions.map((p) => ({
      course_id: course.id, topic_id: tid(p.topic), text: p.text, points: p.points, year: p.year,
    })));
    if (e4) throw e4;
    return Response.json({ courseId: course.id, topics: topics.length, chunks: b.chunks.length, pastQuestions: b.pastQuestions.length });
  } catch (e) {
    return fail(e);
  }
}
