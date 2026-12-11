// STUB: sample plan. Owner: person 3 (priority = exam_weight * (1 - mastery)).
import { fail, readBody, need } from "@/lib/api";
import { masteryAfterDiagnostic, samplePlan, topics, DEMO_USER_ID } from "@/lib/stubs/data";
import type { PlanRequest, PlanResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<PlanRequest>(req);
    need(body.courseId, "courseId");
    need(body.examDate, "examDate");
    const today = new Date().toISOString().slice(0, 10);
    const res: PlanResponse = {
      plan: samplePlan("initial", today),
      mastery: topics.map((t) => ({
        user_id: DEMO_USER_ID,
        topic_id: t.id,
        topic_name: t.name,
        score: masteryAfterDiagnostic[t.id],
      })),
    };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
