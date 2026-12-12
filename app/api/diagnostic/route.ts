// POST /api/diagnostic: 2 bank questions per topic (prefer MCQ: fast, no LLM), shuffled.
import { fail, readBody, need } from "@/lib/api";
import { db, getCourse, shuffle } from "@/lib/server";
import { toPublic } from "@/lib/questions";
import type { DiagnosticRequest, DiagnosticResponse, Question } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<DiagnosticRequest>(req);
    const { topics } = await getCourse(need(body.courseId, "courseId"));
    const { data, error } = await db().from("questions").select("*").in("topic_id", topics.map((t) => t.id)).is("past_question_id", null);
    if (error) throw error;
    const all = shuffle((data ?? []) as Question[]);
    const picked: Question[] = [];
    for (const t of topics) {
      const mine = all.filter((q) => q.topic_id === t.id);
      const mcq = mine.filter((q) => q.type === "mcq");
      picked.push(...(mcq.length >= 2 ? mcq.slice(0, 2) : mine.slice(0, 2)));
    }
    const res: DiagnosticResponse = { questions: shuffle(picked).slice(0, 10).map(toPublic) };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
