// /api/admin/course: the admin "Уреди предмет" page.
// GET   ?id=…                                     course detail: files, lectures with К1/К2, topics
// PATCH { id, name?, partials?: { [n]: 1 | 2 }, syllabus?, syllabusFile? }
//   name only renames (no rebuild). partials moves lectures between колоквиуми.
//   A new syllabus re-reads the lecture titles; lectures keep their колоквиум by number,
//   new lecture numbers are split by halves.
import { connection } from "next/server";
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/server";
import { parseSyllabus } from "@/lib/ingest/syllabus";
import { cleanTitle, halfSplit, lectureOf } from "@/lib/logic/partials";
import type { AdminCourseDetail, Lecture } from "@/lib/types";

type Row = Record<string, unknown>;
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

export async function GET(req: Request) {
  await connection();
  try {
    await requireAdmin(req);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) throw new HttpError(400, "Missing id");
    const sb = db();
    const { data: c, error } = await sb.from("courses").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!c) throw new HttpError(404, "Course not found");
    const { data: topics, error: e1 } = await sb.from("topics").select("id, name").eq("course_id", id).order("exam_weight", { ascending: false });
    if (e1) throw e1;
    const chunks = await pages<{ id: string; topic_id: string | null; source: string }>((a, z) => sb.from("chunks").select("id, topic_id, source").eq("course_id", id).order("id").range(a, z));
    const ts = (topics ?? []) as { id: string; name: string }[];
    const qs = ts.length
      ? await pages<{ source_chunk_ids: string[]; file: string | null }>((a, z) => sb.from("questions").select("source_chunk_ids, file").in("topic_id", ts.map((t) => t.id)).is("past_question_id", null).order("id").range(a, z))
      : [];
    const lecOfChunk = new Map(chunks.map((ch) => [ch.id, lectureOf(ch.source)]));
    const perLecture = new Map<number, number>();
    const perFile = new Map<string | null, number>();
    for (const q of qs) {
      const n = lecOfChunk.get(q.source_chunk_ids[0]);
      if (n != null) perLecture.set(n, (perLecture.get(n) ?? 0) + 1);
      perFile.set(q.file ?? null, (perFile.get(q.file ?? null) ?? 0) + 1);
    }
    const names: (string | null)[] = [...((c.files as string[] | null) ?? [])];
    if (perFile.has(null) && !names.includes(null)) names.unshift(null);
    for (const f of perFile.keys()) if (!names.includes(f)) names.push(f);
    const lectures = ((c.lectures ?? []) as Lecture[]).map((l) => ({ ...l, title: cleanTitle(l.title), questions: perLecture.get(l.n) ?? 0 }));
    const syl = c.syllabus ? parseSyllabus(c.syllabus as string) : null;
    const res: AdminCourseDetail = {
      id, name: c.name,
      files: names.map((name) => ({ name, questions: perFile.get(name) ?? 0 })),
      syllabusFile: (c.syllabus_file as string | null) ?? null,
      exercises: syl ? Object.keys(syl.exercises).length : lectures.filter((l) => l.exercise != null).length,
      lectures,
      topics: ts.map((t) => ({
        ...t,
        lectures: [...new Set(chunks.filter((ch) => ch.topic_id === t.id).map((ch) => lectureOf(ch.source)).filter((n): n is number => n != null))].sort((a, b) => a - b),
      })),
    };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ id?: string; name?: string; partials?: Record<string, number>; syllabus?: string; syllabusFile?: string }>(req);
    const id = need(b.id, "id");
    const sb = db();
    const { data: c, error } = await sb.from("courses").select("lectures").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!c) throw new HttpError(404, "Course not found");
    let lectures = (c.lectures ?? []) as Lecture[];
    const patch: Row = {};
    if (b.name !== undefined) patch.name = need(b.name.trim(), "name");
    if (b.syllabus !== undefined) {
      const syl = parseSyllabus(b.syllabus);
      const ns = Object.keys(syl.lectures).map(Number).sort((x, y) => x - y);
      if (!ns.length) throw new HttpError(400, "No numbered lectures found in the course content file");
      const half = halfSplit(ns);
      const old = new Map(lectures.map((l) => [l.n, l]));
      lectures = ns.map((n) => ({
        n, title: syl.lectures[String(n)],
        exercise: old.get(n)?.exercise ?? (syl.exercises[String(n)] ? n : null),
        partial: old.get(n)?.partial ?? half.get(n)!,
      }));
      patch.syllabus = b.syllabus;
      patch.syllabus_file = b.syllabusFile ?? null;
    }
    if (b.partials) lectures = lectures.map((l) => { const p = b.partials![String(l.n)]; return p === 1 || p === 2 ? { ...l, partial: p } : l; });
    if (b.partials || b.syllabus !== undefined) patch.lectures = lectures;
    if (Object.keys(patch).length) {
      const { error: e2 } = await sb.from("courses").update(patch).eq("id", id);
      if (e2) throw e2;
    }
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
