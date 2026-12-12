// POST /api/practice: bank questions for one topic, unseen by this device first.
import { fail, readBody, need } from "@/lib/api";
import { toPublic } from "@/lib/questions";
import { db, userId, shuffle } from "@/lib/server";
import type { PracticeRequest, PracticeResponse, Question } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const user = await userId(req);
    const body = await readBody<PracticeRequest>(req);
    const topicId = need(body.topicId, "topicId");
    const n = Math.min(10, Math.max(1, body.n ?? 5));
    const sb = db();
    const { data, error } = await sb.from("questions").select("*").eq("topic_id", topicId).is("past_question_id", null);
    if (error) throw error;
    const qs = (data ?? []) as Question[];
    const { data: seen } = await sb.from("attempts").select("question_id").eq("user_id", user).in("question_id", qs.map((q) => q.id));
    const seenIds = new Set((seen ?? []).map((a) => a.question_id));
    const ordered = [...shuffle(qs.filter((q) => !seenIds.has(q.id))), ...shuffle(qs.filter((q) => seenIds.has(q.id)))];
    const res: PracticeResponse = { questions: ordered.slice(0, n).map(toPublic) };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
