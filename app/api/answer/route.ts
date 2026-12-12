// POST /api/answer: MCQ graded by exact match, short answers by rubric (LLM + sources).
// Stores the attempt and updates topic mastery.
import { fail, readBody, need, HttpError } from "@/lib/api";
import { gradeShort } from "@/lib/ai/questions";
import { updateMastery } from "@/lib/logic/mastery";
import { norm } from "@/lib/questions";
import { chunksById, retrieve } from "@/lib/retrieval/retrieve";
import { db, deviceId } from "@/lib/server";
import type { AnswerRequest, AnswerResponse, Citation, Question } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const user = deviceId(req);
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
      citations = chunks.slice(0, 1).map((c) => ({ chunk_id: c.id, source: c.source, page: c.page, quote: c.content.slice(0, 220) + (c.content.length > 220 ? "…" : "") }));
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
    const m = await updateMastery(user, question.topic_id, score);
    const res: AnswerResponse = { score, feedback, correctAnswer: question.answer, rubric, citations, mastery: { topic_id: question.topic_id, ...m } };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
