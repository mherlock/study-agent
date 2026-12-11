// STUB: sample questions for one topic. Owner: person 1 (RAG question writing).
import { fail, readBody, need } from "@/lib/api";
import { questions } from "@/lib/stubs/data";
import type { PracticeRequest, PracticeResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<PracticeRequest>(req);
    need(body.topicId, "topicId");
    const n = body.n ?? 5;
    const forTopic = questions.filter((q) => q.topic_id === body.topicId);
    const res: PracticeResponse = { questions: (forTopic.length ? forTopic : questions).slice(0, n) };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
