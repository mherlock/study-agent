// Question writing (used at ingest time) and rubric-based grading of short answers (live).
import { chatJson } from "@/lib/ai/ollama";
import type { Grade, GradeShort, RetrievedChunk, WriteQuestions } from "@/lib/contracts";
import type { Citation, PastQuestion, Question } from "@/lib/types";

const MK = "Пишуваш на македонски јазик (кирилица). Користи ги САМО дадените извори.";

function sources(chunks: RetrievedChunk[]) {
  return chunks.map((c, i) => `[${i + 1}] (${c.source}${c.page ? `, стр. ${c.page}` : ""})\n${c.content}`).join("\n\n");
}

const questionSchema = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["mcq", "short"] },
          prompt: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          answer: { type: "string" },
          rubric: { type: "array", items: { type: "object", properties: { criterion: { type: "string" }, points: { type: "number" } }, required: ["criterion", "points"] } },
          sources: { type: "array", items: { type: "integer" } },
        },
        required: ["type", "prompt", "answer", "sources"],
      },
    },
  },
  required: ["questions"],
};

type RawQ = { type: "mcq" | "short"; prompt: string; options?: string[]; answer: string; rubric?: { criterion: string; points: number }[]; sources: number[] };

// The model returns either { questions: [...] }, a bare array, or a single question object.
function listOf(res: unknown): RawQ[] {
  if (Array.isArray(res)) return res as RawQ[];
  const o = res as { questions?: RawQ[] } & RawQ;
  if (Array.isArray(o?.questions)) return o.questions;
  return o && typeof o === "object" ? [o] : [];
}

function toQuestion(topicId: string, chunks: RetrievedChunk[], raw: RawQ): Omit<Question, "id"> | null {
  // The model sometimes renames fields; accept the common variants.
  const x = raw as RawQ & { question?: string; text?: string; correct_answer?: string; model_answer?: string };
  const r: RawQ = { ...raw, prompt: x.prompt ?? x.question ?? x.text ?? "", answer: x.answer ?? x.correct_answer ?? x.model_answer ?? "", sources: Array.isArray(raw.sources) ? raw.sources.map(Number) : [] };
  if (!r.prompt || !r.answer) return null;
  if (r.type === "mcq") {
    const opts = (r.options ?? []).map((o) => String(o).replace(/^\s*[A-DА-Г][).:]\s+/, "").trim()).filter(Boolean);
    if (opts.length < 3) return null;
    r.options = opts;
    const a = String(r.answer).replace(/^\s*[A-DА-Г][).:]\s+/, "").trim();
    const letter = /^[A-DА-Г]$/i.test(a) ? "ABCDАБВГ".indexOf(a.toUpperCase()) % 4 : -1;
    const hit = opts.find((o) => o === a) ?? (letter >= 0 ? opts[letter] : undefined) ?? opts.find((o) => o.includes(a) || a.includes(o));
    if (!hit) return null;
    r.answer = hit;
  }
  return {
    topic_id: topicId,
    type: r.type,
    prompt: r.prompt.trim(),
    options: r.type === "mcq" ? r.options! : null,
    answer: r.answer.trim(),
    rubric: r.type === "short" ? (r.rubric?.length ? r.rubric : [{ criterion: r.answer, points: 1 }]) : null,
    source_chunk_ids: (r.sources ?? []).map((i) => chunks[i - 1]?.id).filter(Boolean) as string[],
  };
}

export const writeQuestions: WriteQuestions = async (topic, chunks, n, style) => {
  const nMcq = Math.ceil(n * 0.6);
  const styleText = style?.length ? `\n\nСтил на прашањата од минати испити:\n${style.slice(0, 6).map((q) => `- ${q.text}`).join("\n")}` : "";
  const res = await chatJson<unknown>([
    { role: "system", content: `${MK} Ти си асистент кој составува испитни прашања за студенти.` },
    {
      role: "user",
      content: `Тема: ${topic.name}\n\nИзвори:\n${sources(chunks)}${styleText}\n\nНапиши ${nMcq} прашања со избор (type "mcq", точно 4 опции, "answer" е точниот текст на една опција) и ${n - nMcq} прашања со краток одговор (type "short", "answer" е модел-одговор, "rubric" 2-4 критериуми со поени). Во "sources" стави ги броевите на изворите што го поддржуваат одговорот. Врати JSON.`,
    },
  ], questionSchema);
  const out = listOf(res).map((r) => toQuestion(topic.id, chunks, r)).filter(Boolean) as Omit<Question, "id">[];
  if (!out.length) console.error("writeQuestions: nothing usable", JSON.stringify(res).slice(0, 2000));
  return out;
};

// A mock-exam variant of one past exam question: same style and difficulty, different specifics.
export async function writeVariant(past: PastQuestion, topicId: string, chunks: RetrievedChunk[]): Promise<Omit<Question, "id"> | null> {
  const res = await chatJson<unknown>([
    { role: "system", content: `${MK} Составуваш пробен испит во стилот на минатите испити.` },
    {
      role: "user",
      content: `Минато испитно прашање (${past.points} поени):\n${past.text}\n\nИзвори:\n${sources(chunks)}\n\nНапиши ЕДНО ново прашање со ист стил и тежина, но различни детали (type "short"), со модел-одговор во "answer", "rubric" 2-5 критериуми, и "sources". Врати JSON со низа "questions".`,
    },
  ], questionSchema);
  const first = listOf(res)[0];
  const q = first ? toQuestion(topicId, chunks, { ...first, type: "short" }) : null;
  return q ? { ...q, past_question_id: past.id, points: past.points } : null;
}

const gradeSchema = {
  type: "object",
  properties: {
    rubric: { type: "array", items: { type: "object", properties: { criterion: { type: "string" }, points: { type: "number" }, earned: { type: "number" } }, required: ["criterion", "points", "earned"] } },
    feedback: { type: "string" },
    quotes: { type: "array", items: { type: "object", properties: { source: { type: "integer" }, quote: { type: "string" } }, required: ["source", "quote"] } },
  },
  required: ["rubric", "feedback", "quotes"],
};

export const gradeShort: GradeShort = async (question, answer, chunks) => {
  const rubric = question.rubric ?? [{ criterion: question.answer, points: 1 }];
  const res = await chatJson<{ rubric: { criterion: string; points: number; earned: number }[]; feedback: string; quotes: { source: number; quote: string }[] }>([
    { role: "system", content: `${MK} Ти си праведен асистент кој оценува студентски одговори според рубрика. Биди краток и конкретен.` },
    {
      role: "user",
      content: `Прашање: ${question.prompt}\nМодел-одговор: ${question.answer}\nРубрика:\n${rubric.map((r) => `- ${r.criterion} (${r.points} п.)`).join("\n")}\n\nИзвори:\n${sources(chunks)}\n\nОдговор на студентот:\n"""${answer.slice(0, 3000)}"""\n\nЗа секој критериум дај "earned" (0 до поените). "feedback": 1-2 реченици што недостасува. "quotes": до 2 кратки цитати од изворите (број на извор + дословен цитат) што го покажуваат точниот одговор. Врати JSON.`,
    },
  ], gradeSchema);
  const got = (res.rubric ?? []) as { earned?: number; score?: number; points_earned?: number }[];
  const graded = rubric.map((r, i) => {
    const g = got[i];
    const e = Number(g?.earned ?? g?.points_earned ?? g?.score);
    return { ...r, earned: Math.max(0, Math.min(r.points, Number.isFinite(e) ? e : 0)) };
  });
  const total = graded.reduce((s, r) => s + r.points, 0) || 1;
  const citations: Citation[] = (res.quotes ?? [])
    .map((q) => ({ c: chunks[q.source - 1], quote: q.quote }))
    .filter((x) => x.c)
    .map(({ c, quote }) => ({ chunk_id: c.id, source: c.source, page: c.page, quote }));
  const grade: Grade = { score: graded.reduce((s, r) => s + r.earned, 0) / total, feedback: res.feedback ?? "", rubric: graded, citations };
  return grade;
};
