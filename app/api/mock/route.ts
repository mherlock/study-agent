// POST /api/mock: a mock exam of variants of past exam questions (pre-generated at ingest),
// one variant per past question, scaled to 100 points.
import { fail, readBody, need } from "@/lib/api";
import { toPublic } from "@/lib/questions";
import { db, getCourse, shuffle } from "@/lib/server";
import type { MockRequest, MockResponse, PastQuestion, Question } from "@/lib/types";

const MAX_QUESTIONS = 6;

export async function POST(req: Request) {
  try {
    const body = await readBody<MockRequest>(req);
    const { course } = await getCourse(need(body.courseId, "courseId"));
    const sb = db();
    const { data: past, error } = await sb.from("past_questions").select("*").eq("course_id", course.id);
    if (error) throw error;
    const pastById = new Map(((past ?? []) as PastQuestion[]).map((p) => [p.id, p]));
    const { data: vs, error: e2 } = await sb.from("questions").select("*").in("past_question_id", [...pastById.keys()]);
    if (e2) throw e2;
    // One variant per past question, then cover as many topics as possible.
    const byPast = new Map<string, Question>();
    for (const v of shuffle((vs ?? []) as Question[])) if (!byPast.has(v.past_question_id!)) byPast.set(v.past_question_id!, v);
    const chosen: Question[] = [];
    const topicsUsed = new Set<string>();
    const pool = shuffle([...byPast.values()]);
    for (const q of pool) if (chosen.length < MAX_QUESTIONS && !topicsUsed.has(q.topic_id)) { chosen.push(q); topicsUsed.add(q.topic_id); }
    for (const q of pool) if (chosen.length < MAX_QUESTIONS && !chosen.includes(q)) chosen.push(q);

    const rawTotal = chosen.reduce((s, q) => s + (q.points || 10), 0) || 1;
    const res: MockResponse = {
      exam: {
        course_id: course.id,
        duration_minutes: Math.max(30, chosen.length * 15),
        total_points: 100,
        questions: chosen.map((q) => ({
          ...toPublic(q),
          points: Math.round(((q.points || 10) / rawTotal) * 100),
          based_on_year: pastById.get(q.past_question_id!)?.year ?? null,
        })),
      },
    };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
