// POST /api/diagnostic: 2 bank questions per topic (every topic covered) (prefer MCQ: fast, no LLM), shuffled.
import { fail, readBody, need } from "@/lib/api";
import { db, getCourse, shuffle } from "@/lib/server";
import { toPublic } from "@/lib/questions";
import { scope } from "@/lib/logic/partials";
import type { DiagnosticRequest, DiagnosticResponse, Question } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<DiagnosticRequest>(req);
    const c = await getCourse(need(body.courseId, "courseId"));
    const { topics, chunkOk } = await scope(c.course, c.topics, body.partial);
    const { data, error } = await db().from("questions").select("*").in("topic_id", topics.map((t) => t.id)).is("past_question_id", null);
    if (error) throw error;
    const all = shuffle(((data ?? []) as Question[]).filter((q) => chunkOk(q.source_chunk_ids[0])));
    const picked: Question[] = [];
    // Per topic: plain MCQs first, then gap-fill MCQs, then the rest; never two from the same
    // source chunk (gap-fill items of one text would give each other away).
    const rank = (q: Question) => (q.type !== "mcq" ? 2 : q.prompt.startsWith("Дополнете") ? 1 : 0);
    for (const t of topics) {
      const mine = all.filter((q) => q.topic_id === t.id).sort((a, b) => rank(a) - rank(b));
      const used = new Set<string>();
      for (const q of mine) {
        if (picked.filter((p) => p.topic_id === t.id).length >= 2) break;
        const src = q.source_chunk_ids[0] ?? q.id;
        if (used.has(src)) continue;
        used.add(src);
        picked.push(q);
      }
    }
    const res: DiagnosticResponse = { questions: shuffle(picked).map(toPublic) };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
