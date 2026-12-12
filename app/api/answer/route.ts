// POST /api/answer: MCQ graded by exact match, short answers by rubric (LLM + sources).
// Stores the attempt and updates topic mastery.
import { fail, readBody, need, HttpError } from "@/lib/api";
import { gradeShort } from "@/lib/ai/questions";
import { updateMastery } from "@/lib/logic/mastery";
import { isNumeric, norm, numberMatches } from "@/lib/questions";
import { chunksById, retrieve } from "@/lib/retrieval/retrieve";
import { db, userId } from "@/lib/server";
import type { AnswerRequest, AnswerResponse, Citation, Question } from "@/lib/types";

export const maxDuration = 60;

// Quote the part of the source chunk that holds this question, when it is there.
function cite(chunks: { id: string; content: string; source: string; page: number | null }[], prompt: string): Citation[] {
  const key = prompt.replace(/^Дополнете ја празнината \(____\):\s*/, "").split("____")[0].slice(0, 40);
  return chunks.slice(0, 1).map((c) => {
    const at = Math.max(0, key.length > 10 ? c.content.indexOf(key) : 0);
    const text = c.content.slice(at);
    return { chunk_id: c.id, source: c.source, page: c.page, quote: (at > 0 ? "…" : "") + text.slice(0, 220) + (text.length > 220 ? "…" : "") };
  });
}

export async function POST(req: Request) {
  try {
    const user = await userId(req);
    const body = await readBody<AnswerRequest>(req);
    const answer = String(need(body.answer, "answer"));
    const sb = db();
    const { data: q, error } = await sb.from("questions").select("*").eq("id", need(body.questionId, "questionId")).maybeSingle();
    if (error) throw error;
    if (!q) throw new HttpError(404, "Question not found");
    const question = q as Question;

    let chunks = await chunksById(question.source_chunk_ids);
    let score: number, feedback: string, rubric: AnswerResponse["rubric"] = null, citations: Citation[];

    if (question.type === "mcq") {
      score = norm(answer) === norm(question.answer) ? 1 : 0;
      feedback = score ? "Точно." : `Точниот одговор е: ${question.answer}`;
      citations = cite(chunks, question.prompt);
    } else if (norm(answer) === "не знам") {
      score = 0; // no LLM call for "I don't know"
      feedback = "";
      rubric = question.rubric?.map((r) => ({ ...r, earned: 0 })) ?? null;
      citations = cite(chunks, question.prompt);
    } else if (isNumeric(question)) {
      score = numberMatches(answer, question.answer) ? 1 : 0;
      feedback = score ? "Точно." : `Точниот одговор е: ${question.answer}`;
      citations = cite(chunks, question.prompt);
    } else {
      if (!chunks.length) {
        const { data: topic } = await sb.from("topics").select("course_id").eq("id", question.topic_id).single();
        if (topic) chunks = await retrieve(question.prompt, topic.course_id, question.topic_id, 4);
      }
      const g = await gradeShort(question, answer, chunks);
      score = g.score;
      feedback = g.feedback;
      rubric = g.rubric;
      citations = g.citations;
    }

    await sb.from("attempts").insert({ user_id: user, question_id: question.id, answer, score, feedback });
    const k = Number.isInteger(body.diagnosticIndex) ? Math.max(0, body.diagnosticIndex!) : undefined;
    const m = await updateMastery(user, question.topic_id, score, k);
    citations = citations.map((c) => ({ ...c, full: chunks.find((k) => k.id === c.chunk_id)?.content }));
    const res: AnswerResponse = { score, feedback, correctAnswer: question.answer, rubric, citations, mastery: { topic_id: question.topic_id, ...m } };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
