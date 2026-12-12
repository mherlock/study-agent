// Turns Moodle-style exam questions (the vezilka-ai/finki-exam-questions parquet schema) into our
// tables. TypeScript port of scripts/ingest/hf/moodle_to_rows.py; see that file for the mapping.
import { randomUUID } from "node:crypto";

export interface Opt { text: string | null; fraction: number | null }
export interface MoodleRow {
  id: string;
  type: string;
  question_text: string | null;
  choices?: Opt[] | null;
  single?: boolean | null;
  numerical_answers?: Opt[] | null;
  reference_answer_text?: string | null;
  default_grade?: number | null;
  blanks?: { index: number; options: Opt[] }[] | null;
}

export interface MoodleConfig {
  course: string;
  source: string; // used when a question has no lecture
  topics: { name: string; questionIds: string[] }[];
  sourceOf: (rowId: string) => string;
}

type Row = Record<string, unknown>;
export interface Tables { courses: Row[]; topics: Row[]; chunks: Row[]; past_questions: Row[]; questions: Row[] }

const CHUNK_CHARS = 1100;
const correct = (opts: Opt[] | null | undefined) => (opts ?? []).filter((o) => (o.fraction ?? 0) > 0).map((o) => (o.text ?? "").trim());

function rubricFrom(ref: string, total: number) {
  const parts = ref.split(/\((\d+(?:,\d+)?) п\)\.?/);
  const items: { criterion: string; points: number }[] = [];
  for (let i = 0; i < parts.length - 1; i += 2) {
    const c = parts[i].replace(/^[\s.;]+|[\s.;]+$/g, "");
    if (c) items.push({ criterion: c, points: Number(parts[i + 1].replace(",", ".")) });
  }
  if (!items.length || Math.abs(items.reduce((s, x) => s + x.points, 0) - total) > 0.01) return [{ criterion: ref.trim(), points: total }];
  return items;
}

function fill(text: string, blanks: MoodleRow["blanks"], skip?: number) {
  return text.replace(/\[\[(\d+)\]\]/g, (_, n) => {
    const i = Number(n);
    if (i === skip) return "____";
    const b = (blanks ?? []).find((x) => Number(x.index) === i);
    return (b ? correct(b.options)[0] : undefined) ?? "____";
  });
}

// Seeded shuffle so re-importing gives the same option order.
function shuffle<T>(xs: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 2 ** 32;
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// The text a question contributes to the source chunks (question + its correct answer).
export function noteOf(r: MoodleRow): string {
  const q = (r.question_text ?? "").trim();
  if (r.type === "multichoice") return `${q}\nТочно: ${correct(r.choices).join("; ")}`;
  if (r.type === "numerical") return `${q}\nОдговор: ${correct(r.numerical_answers)[0] ?? ""}`;
  if (r.type === "essay") return `${q}\nКлучни точки: ${r.reference_answer_text ?? ""}`;
  return fill(q, r.blanks);
}

export function moodleToTables(rows: MoodleRow[], cfg: MoodleConfig): { tables: Tables; stats: Record<string, number> } {
  const topicOf = new Map<string, string>();
  for (const t of cfg.topics) for (const id of t.questionIds) topicOf.set(id, t.name);
  const total = cfg.topics.reduce((s, t) => s + t.questionIds.length, 0) || 1;
  const courseId = randomUUID();
  const topicIds = new Map(cfg.topics.map((t) => [t.name, randomUUID()]));
  const T: Tables = { courses: [{ id: courseId, name: cfg.course }], topics: [], chunks: [], past_questions: [], questions: [] };
  for (const t of cfg.topics) {
    T.topics.push({ id: topicIds.get(t.name), course_id: courseId, name: t.name, exam_weight: Math.round((t.questionIds.length / total) * 10000) / 10000 });
  }
  const usable = rows.filter((r) => topicOf.has(r.id));

  // Chunks per (topic, source): question texts with their answers, ~1100 characters each.
  const notes = new Map<string, { topic: string; source: string; items: [string, string][] }>();
  for (const r of usable) {
    const topic = topicOf.get(r.id)!, source = cfg.sourceOf(r.id), key = `${topic}\u0000${source}`;
    if (!notes.has(key)) notes.set(key, { topic, source, items: [] });
    notes.get(key)!.items.push([r.id, noteOf(r)]);
  }
  const chunkOf = new Map<string, string>();
  for (const { topic, source, items } of notes.values()) {
    let buf = "", ids: string[] = [];
    const flush = () => {
      if (!buf) return;
      const cid = randomUUID();
      for (const i of ids) chunkOf.set(i, cid);
      T.chunks.push({ id: cid, course_id: courseId, topic_id: topicIds.get(topic), content: buf.trim(), source });
    };
    for (const [rid, note] of items) {
      if (buf && buf.length + note.length > CHUNK_CHARS) { flush(); buf = ""; ids = []; }
      buf += note + "\n\n";
      ids.push(rid);
    }
    flush();
  }

  const stats: Record<string, number> = {};
  const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };
  const question = (tid: unknown, type: string, prompt: string, options: string[] | null, answer: string, rubric: unknown, src: string, past: string | null = null, points: number | null = null) =>
    T.questions.push({ topic_id: tid, type, prompt, options, answer, rubric, source_chunk_ids: [src], past_question_id: past, points });

  for (const r of usable) {
    const tid = topicIds.get(topicOf.get(r.id)!);
    const src = chunkOf.get(r.id)!;
    const q = (r.question_text ?? "").trim();
    if (r.type === "multichoice" && r.single) {
      const ans = correct(r.choices)[0];
      if (!ans) { bump("skipped: no answer"); continue; }
      question(tid, "mcq", q, shuffle((r.choices ?? []).map((c) => (c.text ?? "").trim()), r.id), ans, null, src);
      bump("mcq");
    } else if (r.type === "gapselect") {
      for (const b of r.blanks ?? []) {
        const ans = correct(b.options)[0];
        if (!ans) continue;
        question(tid, "mcq", "Дополнете ја празнината (____):\n" + fill(q, r.blanks, Number(b.index)), shuffle(b.options.map((o) => (o.text ?? "").trim()), `${r.id}:${b.index}`), ans, null, src);
        bump("mcq from gaps");
      }
    } else if (r.type === "numerical") {
      const ans = correct(r.numerical_answers)[0];
      if (!ans) { bump("skipped: no answer"); continue; }
      question(tid, "short", q, null, ans, null, src);
      bump("numeric");
    } else if (r.type === "essay") {
      const pts = Number(r.default_grade) || 5;
      const ref = r.reference_answer_text ?? "";
      const rub = rubricFrom(ref, pts);
      const pid = randomUUID();
      T.past_questions.push({ id: pid, course_id: courseId, topic_id: tid, text: q, points: pts });
      question(tid, "short", q, null, ref, rub, src, pid, pts);
      question(tid, "short", q, null, ref, rub, src);
      bump("essay");
    } else {
      bump(`skipped ${r.type}${r.type === "multichoice" ? "-multi" : ""}`);
    }
  }
  return { tables: T, stats };
}
