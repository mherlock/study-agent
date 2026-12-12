// POST /api/admin/course/file: question files (.parquet) of an existing course.
//   { courseId, action: "add",     file, rows }          add a file: new questions are appended,
//                                                          the same question text counts once
//   { courseId, action: "replace", target, file, rows }  remove file `target`, then add `file`
//   { courseId, action: "remove",  target }              remove a file's questions and sources
// target null = the course's first import (its rows carry no file name).
// New chunks are stored without embeddings: the page calls /api/admin/embed next.
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { assignLectures, questionKey } from "@/lib/ingest/assign";
import { moodleToTables, type MoodleRow } from "@/lib/ingest/moodle";
import { cleanTitle, lectureOf } from "@/lib/logic/partials";
import { db } from "@/lib/server";
import type { Lecture } from "@/lib/types";

export const maxDuration = 300;

type Body = { courseId?: string; action?: "add" | "replace" | "remove"; file?: string; target?: string | null; rows?: MoodleRow[] };

const sbq = () => db();

async function topicIds(courseId: string): Promise<string[]> {
  const { data, error } = await sbq().from("topics").select("id").eq("course_id", courseId);
  if (error) throw error;
  return (data ?? []).map((t) => t.id as string);
}

async function removeFile(courseId: string, target: string | null) {
  const sb = sbq();
  const ids = await topicIds(courseId);
  const byFile = <Q extends { is: (c: string, v: null) => Q; eq: (c: string, v: string) => Q }>(q: Q) => (target === null ? q.is("file", null) : q.eq("file", target));
  if (ids.length) {
    const { error } = await byFile(sb.from("questions").delete().in("topic_id", ids));
    if (error) throw error;
  }
  for (const table of ["past_questions", "chunks"] as const) {
    const { error } = await byFile(sb.from(table).delete().eq("course_id", courseId));
    if (error) throw error;
  }
}

// Topic weights follow question counts; topics left without questions go.
async function reweigh(courseId: string) {
  const sb = sbq();
  const ids = await topicIds(courseId);
  if (!ids.length) return;
  const counts = new Map(ids.map((id) => [id, 0]));
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("questions").select("topic_id").in("topic_id", ids).is("past_question_id", null).order("id").range(from, from + 999);
    if (error) throw error;
    for (const q of data ?? []) counts.set(q.topic_id, (counts.get(q.topic_id) ?? 0) + 1);
    if ((data ?? []).length < 1000) break;
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
  for (const [id, n] of counts) {
    const { error } = n
      ? await sb.from("topics").update({ exam_weight: Math.round((n / total) * 10000) / 10000 }).eq("id", id)
      : await sb.from("topics").delete().eq("id", id);
    if (error) throw error;
  }
}

async function addFile(courseId: string, courseName: string, lectures: Lecture[], file: string, input: MoodleRow[]) {
  const sb = sbq();
  if (!lectures.length) throw new HttpError(400, "The course has no lectures: replace its syllabus first");
  // Skip questions the course already has (same text), and repeats inside the file.
  const ids = await topicIds(courseId);
  const seen = new Set<string>();
  for (let from = 0; ids.length; from += 1000) {
    const { data, error } = await sb.from("questions").select("prompt").in("topic_id", ids).order("id").range(from, from + 999);
    if (error) throw error;
    for (const q of data ?? []) seen.add(questionKey(q.prompt));
    if ((data ?? []).length < 1000) break;
  }
  const rows = input.filter((r) => r?.id && r.type && r.question_text).filter((r) => {
    const k = questionKey(r.question_text);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map((r) => ({ ...r, id: `${file}:${r.id}` })); // row ids are unique per file only
  if (!rows.length) return { added: 0, skipped: input.length };

  const lecOf = await assignLectures(rows, lectures.map((l) => ({ n: l.n, title: cleanTitle(l.title) })));
  // Lecture → topic: the topic most of that lecture's sources already sit in.
  const { data: chunks, error } = await sb.from("chunks").select("topic_id, source").eq("course_id", courseId).limit(5000);
  if (error) throw error;
  const { data: topics, error: e1 } = await sb.from("topics").select("id, name").eq("course_id", courseId);
  if (e1) throw e1;
  const votes = new Map<number, Map<string, number>>();
  for (const ch of chunks ?? []) {
    const n = lectureOf(ch.source);
    if (n == null || !ch.topic_id) continue;
    const v = votes.get(n) ?? new Map<string, number>();
    v.set(ch.topic_id, (v.get(ch.topic_id) ?? 0) + 1);
    votes.set(n, v);
  }
  const nameOf = new Map((topics ?? []).map((t) => [t.id as string, t.name as string]));
  const topicName = new Map<number, string>();
  for (const l of lectures) {
    const v = votes.get(l.n);
    const best = v ? [...v.entries()].sort((a, b) => b[1] - a[1])[0][0] : null;
    const title = cleanTitle(l.title);
    topicName.set(l.n, best ? nameOf.get(best)! : title.length > 60 ? `Предавање ${l.n}` : title);
  }
  const groups = new Map<string, string[]>();
  for (const r of rows) {
    const name = topicName.get(lecOf.get(r.id)!)!;
    groups.set(name, [...(groups.get(name) ?? []), r.id]);
  }
  const lecture = new Map(lectures.map((l) => [l.n, l]));
  const sourceOf = (id: string) => {
    const l = lecture.get(lecOf.get(id)!)!;
    return `Предавање ${l.n}: ${cleanTitle(l.title)}` + (l.exercise != null ? `\nВежби ${l.exercise}` : "");
  };
  const { tables } = moodleToTables(rows, { course: courseName, source: courseName, topics: [...groups].map(([name, questionIds]) => ({ name, questionIds })), sourceOf });

  // Map the generated ids onto the existing course and topics; create topics that are new.
  const existing = new Map((topics ?? []).map((t) => [t.name as string, t.id as string]));
  const topicId = new Map<unknown, string>();
  const fresh = [];
  for (const t of tables.topics) {
    const have = existing.get(t.name as string);
    topicId.set(t.id, have ?? (t.id as string));
    if (!have) fresh.push({ id: t.id, course_id: courseId, name: t.name, exam_weight: 0 });
  }
  const fix = (r: Record<string, unknown>) => ({ ...r, ...(r.course_id ? { course_id: courseId } : {}), ...(r.topic_id ? { topic_id: topicId.get(r.topic_id) } : {}), file });
  const insert = async (table: string, rs: Record<string, unknown>[]) => {
    for (let i = 0; i < rs.length; i += 100) {
      const { error: e } = await sb.from(table).insert(rs.slice(i, i + 100));
      if (e) throw new Error(`${table}: ${e.message}`);
    }
  };
  await insert("topics", fresh);
  await insert("chunks", tables.chunks.map(fix));
  await insert("past_questions", tables.past_questions.map(fix));
  await insert("questions", tables.questions.map(fix));
  return { added: rows.length, skipped: input.length - rows.length, chunks: tables.chunks.length };
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<Body>(req);
    const courseId = need(b.courseId, "courseId");
    const sb = sbq();
    const { data: c, error } = await sb.from("courses").select("name, lectures, files").eq("id", courseId).maybeSingle();
    if (error) throw error;
    if (!c) throw new HttpError(404, "Course not found");
    let files = ((c.files ?? []) as (string | null)[]);
    let out: Record<string, unknown> = {};
    if (b.action === "remove" || b.action === "replace") {
      const target = b.target ?? null;
      await removeFile(courseId, target);
      files = files.filter((f) => f !== target);
    }
    if (b.action === "add" || b.action === "replace") {
      let file = need(b.file?.trim(), "file");
      while (files.includes(file)) file = `${file} (2)`;
      out = await addFile(courseId, c.name, (c.lectures ?? []) as Lecture[], file, b.rows ?? []);
      files = [...files, file];
    } else if (b.action !== "remove") throw new HttpError(400, "Unknown action");
    await reweigh(courseId);
    const { error: e2 } = await sb.from("courses").update({ files: files.filter((f) => f !== null) }).eq("id", courseId);
    if (e2) throw e2;
    return Response.json({ ok: true, ...out });
  } catch (e) {
    return fail(e);
  }
}
