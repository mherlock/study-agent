// Question → closest lecture, by Gemini embeddings (shared by /api/admin/import and /api/admin/course/file).
import { embed } from "@/lib/ai/embed";
import { noteOf, type MoodleRow } from "@/lib/ingest/moodle";

const cos = (a: number[], b: number[]) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / Math.sqrt(na * nb);
};
const argmax = (xs: number[]) => xs.indexOf(Math.max(...xs));
export const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000);

export async function embedAll(texts: string[], task: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) out.push(...(await embed(texts.slice(i, i + 100), task)));
  return out;
}

// Returns row id → lecture number.
export async function assignLectures(rows: MoodleRow[], lectures: { n: number; title: string }[]): Promise<Map<string, number>> {
  const lv = await embedAll(lectures.map((l) => `Предавање ${l.n}: ${l.title}`), "RETRIEVAL_DOCUMENT");
  const qv = await embedAll(rows.map((r) => plain(noteOf(r))), "RETRIEVAL_QUERY");
  return new Map(rows.map((r, i) => [r.id, lectures[argmax(lv.map((v) => cos(qv[i], v)))].n]));
}

// Same question text counts once (across files).
export const questionKey = (s: string | null | undefined) => plain(s ?? "").toLowerCase();
