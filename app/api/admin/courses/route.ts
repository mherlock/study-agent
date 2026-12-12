// /api/admin/courses: course management for the /admin page.
// GET                      every course with topics and library counts
// POST   { name, exam_date, topics: [{ name, weight }] }                 create a course
// PATCH  { id, name?, exam_date?, topics?: [{ id?, name, weight }] }     update; topics without id are added
// DELETE ?id=…             delete a course and its whole library (cascade)
import { connection } from "next/server";
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/server";
import type { AdminCourse, Course, Topic } from "@/lib/types";

// PostgREST returns at most 1000 rows per request: read in pages.
async function pages<R>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<R[]> {
  const out: R[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    const rows = (data ?? []) as R[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

type TopicIn = { id?: string; name: string; weight: number };

export async function GET(req: Request) {
  await connection();
  try {
    await requireAdmin(req);
    const sb = db();
    const { data: courses, error } = await sb.from("courses").select("*").order("name");
    if (error) throw error;
    const out: AdminCourse[] = await Promise.all((courses as Course[]).map(async (c) => {
      const [{ data: topics }, chunks, { count: unembedded }, { data: past }] = await Promise.all([
        sb.from("topics").select("*").eq("course_id", c.id).order("exam_weight", { ascending: false }),
        pages<{ topic_id: string | null; source: string }>((a, z) => sb.from("chunks").select("topic_id, source").eq("course_id", c.id).order("id").range(a, z)),
        sb.from("chunks").select("id", { count: "exact", head: true }).eq("course_id", c.id).is("embedding", null),
        sb.from("past_questions").select("id").eq("course_id", c.id).limit(5000),
      ]);
      const ts = (topics ?? []) as Topic[];
      const qs = ts.length
        ? await pages<{ topic_id: string; past_question_id: string | null }>((a, z) => sb.from("questions").select("topic_id, past_question_id").in("topic_id", ts.map((t) => t.id)).order("id").range(a, z))
        : [];
      const withVariant = new Set(qs.map((q) => q.past_question_id).filter(Boolean));
      const bySource = new Map<string, number>();
      for (const ch of chunks) bySource.set(ch.source, (bySource.get(ch.source) ?? 0) + 1);
      return {
        ...c,
        topics: ts.map((t) => ({
          ...t,
          chunks: chunks.filter((ch) => ch.topic_id === t.id).length,
          questions: qs.filter((q) => q.topic_id === t.id && !q.past_question_id).length,
        })),
        chunks: chunks.length,
        unembedded: unembedded ?? 0,
        pastQuestions: past?.length ?? 0,
        pastWithoutVariant: (past ?? []).map((p) => p.id as string).filter((id) => !withVariant.has(id)),
        sources: [...bySource.entries()].map(([source, n]) => ({ source, chunks: n })).sort((a, b) => a.source.localeCompare(b.source)),
      };
    }));
    return Response.json({ courses: out });
  } catch (e) {
    return fail(e);
  }
}

function cleanTopics(topics: TopicIn[] | undefined): TopicIn[] {
  return (topics ?? []).map((t) => ({ ...t, name: String(t.name ?? "").trim(), weight: Number(t.weight) || 0 })).filter((t) => t.name);
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ name?: string; exam_date?: string | null; topics?: TopicIn[] }>(req);
    const name = need(b.name?.trim(), "name");
    const sb = db();
    const { data: course, error } = await sb.from("courses").insert({ name, exam_date: b.exam_date || null }).select("*").single();
    if (error) throw error;
    const topics = cleanTopics(b.topics);
    if (topics.length) {
      const { error: e2 } = await sb.from("topics").insert(topics.map((t) => ({ course_id: course.id, name: t.name, exam_weight: t.weight })));
      if (e2) throw e2;
    }
    return Response.json({ course });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ id?: string; name?: string; exam_date?: string | null; topics?: TopicIn[] }>(req);
    const id = need(b.id, "id");
    const sb = db();
    const patch: Record<string, unknown> = {};
    if (b.name !== undefined) patch.name = need(b.name.trim(), "name");
    if (b.exam_date !== undefined) patch.exam_date = b.exam_date || null;
    if (Object.keys(patch).length) {
      const { error } = await sb.from("courses").update(patch).eq("id", id);
      if (error) throw error;
    }
    for (const t of cleanTopics(b.topics)) {
      const { error } = t.id
        ? await sb.from("topics").update({ name: t.name, exam_weight: t.weight }).eq("id", t.id).eq("course_id", id)
        : await sb.from("topics").insert({ course_id: id, name: t.name, exam_weight: t.weight });
      if (error) throw error;
    }
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  try {
    await requireAdmin(req);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) throw new HttpError(400, "Missing id");
    const { error } = await db().from("courses").delete().eq("id", id);
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
