// STUB: fixed grade. Owner: person 3 (mastery update) + person 1 (grading prompt).
import { fail, readBody, need } from "@/lib/api";
import { citation, masteryAfterDiagnostic, questions } from "@/lib/stubs/data";
import type { AnswerRequest, AnswerResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<AnswerRequest>(req);
    need(body.questionId, "questionId");
    need(body.answer, "answer");
    const q = questions.find((x) => x.id === body.questionId) ?? questions[2];
    const before = masteryAfterDiagnostic[q.topic_id] ?? 0;
    const score = 0.6;
    const res: AnswerResponse = {
      score,
      feedback: "Добро ја објасни 3НФ, но не наведе пример каде BCNF е построга.",
      correctAnswer: "BCNF бара секоја детерминанта да е суперклуч; 3НФ дозволува исклучок за прости атрибути.",
      rubric: q.type === "short"
        ? [
            { criterion: "Дефиниција на 3НФ", points: 1, earned: 1 },
            { criterion: "Дефиниција на BCNF", points: 1, earned: 1 },
            { criterion: "Пример каде се разликуваат", points: 1, earned: 0 },
          ]
        : null,
      citations: [citation],
      mastery: { topic_id: q.topic_id, before, after: before + 0.3 * (score - before) },
    };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
