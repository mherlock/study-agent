// POST /api/admin/import { name, syllabus, rows }: build a whole course from
//   rows     = the course's exam questions (Moodle parquet rows, parsed in the browser),
//   syllabus = "Содржина на предметната програма" text (numbered lecture and exercise titles).
// Each question goes to its closest lecture (Gemini embeddings); the LLM groups lectures into
// topics (fallback: one topic per lecture); each lecture's exercise is the closest exercise title.
// Replaces a course with the same name. Chunks are stored without embeddings: the /admin page
// calls /api/admin/embed next.
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { embed } from "@/lib/ai/embed";
import { chatJson } from "@/lib/ai/ollama";
import { moodleToTables, noteOf, type MoodleRow } from "@/lib/ingest/moodle";
import { parseSyllabus } from "@/lib/ingest/syllabus";
import { db } from "@/lib/server";
import { halfSplit } from "@/lib/logic/partials";

export const maxDuration = 300;

const cos = (a: number[], b: number[]) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / Math.sqrt(na * nb);
};
const argmax = (xs: number[]) => xs.indexOf(Math.max(...xs));
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000);

async function embedAll(texts: string[], task: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) out.push(...(await embed(texts.slice(i, i + 100), task)));
  return out;
}

type Group = { name: string; lectures: number[] };

// Ask the LLM to group consecutive lectures into 4-7 exam topics. Any invalid answer → null.
async function groupLectures(course: string, lectures: [string, string][]): Promise<Group[] | null> {
  const list = lectures.map(([n, t]) => `${n}. ${t}`).join("\n");
  const schema = { type: "object", properties: { topics: { type: "array", items: { type: "object", properties: { name: { type: "string" }, lectures: { type: "array", items: { type: "integer" } } }, required: ["name", "lectures"] } } }, required: ["topics"] };
  const ask = chatJson<{ topics: Group[] }>([
    { role: "system", content: "Ти си асистент на факултет. Одговараш само со JSON." },
    { role: "user", content: `Предмет: ${course}\nПредавања:\n${list}\n\nГрупирај ги предавањата во 4 до 7 теми за испит. Секое предавање оди во точно една тема; соседни предавања со иста содржина оди заедно. Името на темата е кратко (2-6 зборови), на македонски. Врати JSON: {"topics":[{"name":"…","lectures":[1,2]}]}` },
  ], schema);
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 60000));
  const res = await Promise.race([ask.catch(() => null), timeout]);
  const topics = res?.topics;
  if (!Array.isArray(topics) || !topics.length) return null;
  const seen = new Set<number>();
  for (const t of topics) {
    if (!t.name?.trim() || !Array.isArray(t.lectures)) return null;
    for (const l of t.lectures) { if (seen.has(Number(l))) return null; seen.add(Number(l)); }
  }
  if (lectures.some(([n]) => !seen.has(Number(n)))) return null;
  return topics.map((t) => ({ name: t.name.trim(), lectures: t.lectures.map(Number) }));
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ name?: string; syllabus?: string; rows?: MoodleRow[]; file?: string; syllabusFile?: string }>(req);
    const name = need(b.name?.trim(), "name");
    const syl = parseSyllabus(need(b.syllabus, "syllabus"));
    const lectures = Object.entries(syl.lectures).sort((x, y) => Number(x[0]) - Number(y[0]));
    const exercises = Object.entries(syl.exercises).sort((x, y) => Number(x[0]) - Number(y[0]));
    if (!lectures.length) throw new HttpError(400, "No numbered lectures found in the course content file");
    const rows = (b.rows ?? []).filter((r) => r?.id && r.type && r.question_text);
    if (!rows.length) throw new HttpError(400, "No questions in the parquet file");

    // 1. Question → closest lecture.
    const lv = await embedAll(lectures.map(([n, t]) => `Предавање ${n}: ${t}`), "RETRIEVAL_DOCUMENT");
    const qv = await embedAll(rows.map((r) => plain(noteOf(r))), "RETRIEVAL_QUERY");
    const lectureOf = new Map(rows.map((r, i) => [r.id, lectures[argmax(lv.map((v) => cos(qv[i], v)))][0]]));

    // 2. Lecture → its exercise: the most similar exercise title, if it is clearly related.
    const exerciseFor = new Map<string, string>();
    if (exercises.length) {
      const ev = await embedAll(exercises.map(([, t]) => t), "RETRIEVAL_DOCUMENT");
      const lt = await embedAll(lectures.map(([, t]) => t), "RETRIEVAL_DOCUMENT");
      lectures.forEach(([n], i) => {
        const sims = ev.map((v) => cos(lt[i], v));
        const j = argmax(sims);
        if (sims[j] >= 0.85 || (exercises[j][0] === n && sims[j] >= 0.75)) exerciseFor.set(n, exercises[j][0]);
      });
    }

    // 3. Lectures with questions → topics.
    const used = lectures.filter(([n]) => [...lectureOf.values()].includes(n));
    const groups = (await groupLectures(name, used)) ?? used.map(([n, t]) => ({ name: t.length > 60 ? `Предавање ${n}` : t, lectures: [Number(n)] }));
    const topics = groups.map((g) => ({ name: g.name, questionIds: rows.filter((r) => g.lectures.includes(Number(lectureOf.get(r.id)))).map((r) => r.id) }))
      .filter((t) => t.questionIds.length);
    const names = new Set<string>();
    for (const t of topics) { while (names.has(t.name)) t.name += " "; names.add(t.name); } // topic names must differ

    const sourceOf = (id: string) => {
      const n = lectureOf.get(id)!;
      const ex = exerciseFor.get(n);
      return `Предавање ${n}: ${syl.lectures[n]}` + (ex ? `\nВежби ${ex}: ${syl.exercises[ex]}` : "");
    };
    const { tables, stats } = moodleToTables(rows, { course: name, source: name, topics, sourceOf });

    // Колоквиуми: first half of the lectures = К1, the rest = К2 (the admin can move them later).
    const half = halfSplit(lectures.map(([n]) => Number(n)));
    const file = b.file?.trim() || null;
    Object.assign(tables.courses[0], {
      lectures: lectures.map(([n, t]) => ({ n: Number(n), title: t, exercise: exerciseFor.has(n) ? Number(exerciseFor.get(n)) : null, partial: half.get(Number(n)) })),
      files: file ? [file] : [],
      syllabus: b.syllabus,
      syllabus_file: b.syllabusFile?.trim() || null,
    });
    if (file) for (const t of ["chunks", "past_questions", "questions"] as const) for (const r of tables[t]) r.file = file;

    // 4. Replace any course with this name, then insert.
    const sb = db();
    const { error: e0 } = await sb.from("courses").delete().eq("name", name);
    if (e0) throw e0;
    for (const table of ["courses", "topics", "chunks", "past_questions", "questions"] as const) {
      const rs = tables[table];
      for (let i = 0; i < rs.length; i += 100) {
        const { error } = await sb.from(table).insert(rs.slice(i, i + 100));
        if (error) throw new Error(`${table}: ${error.message}`);
      }
    }
    return Response.json({
      courseId: tables.courses[0].id,
      topics: topics.map((t) => ({ name: t.name, questions: t.questionIds.length })),
      lectures: lectures.map(([n, t]) => ({ n, title: t, questions: [...lectureOf.values()].filter((x) => x === n).length, exercise: exerciseFor.get(n) ?? null })),
      exercises: exercises.length,
      chunks: tables.chunks.length,
      questions: tables.questions.length,
      pastQuestions: tables.past_questions.length,
      stats,
    });
  } catch (e) {
    return fail(e);
  }
}
