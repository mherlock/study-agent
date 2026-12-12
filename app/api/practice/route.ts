// POST /api/practice: bank questions for one topic, unseen by this device first.
import { fail, readBody, need } from "@/lib/api";
import { toPublic } from "@/lib/questions";
import { db, userId, shuffle, getCourse } from "@/lib/server";
import { scope } from "@/lib/logic/partials";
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
    let qs = (data ?? []) as Question[];
    if (body.partial) { // a колоквиум practises only its lectures' questions of this topic
      const { data: t } = await sb.from("topics").select("course_id").eq("id", topicId).single();
      if (t) {
        const c = await getCourse(t.course_id);
        const { chunkOk } = await scope(c.course, c.topics, body.partial);
        const mine = qs.filter((q) => chunkOk(q.source_chunk_ids[0]));
        if (mine.length) qs = mine;
      }
    }
    const { data: seen } = await sb.from("attempts").select("question_id").eq("user_id", user).in("question_id", qs.map((q) => q.id));
    const seenIds = new Set((seen ?? []).map((a) => a.question_id));
    const ordered = [...shuffle(qs.filter((q) => !seenIds.has(q.id))), ...shuffle(qs.filter((q) => seenIds.has(q.id)))];
    const res: PracticeResponse = { questions: ordered.slice(0, n).map(toPublic) };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
