// STUB: stores nothing, returns a sample retake plan. Owner: person 3.
import { fail, readBody, need } from "@/lib/api";
import { samplePlan, DEMO_USER_ID } from "@/lib/stubs/data";
import type { ResultRequest, ResultResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<ResultRequest>(req);
    need(body.courseId, "courseId");
    need(body.score, "score");
    need(body.passed, "passed");
    const today = new Date().toISOString().slice(0, 10);
    const res: ResultResponse = {
      result: { id: "result-1", user_id: DEMO_USER_ID, course_id: body.courseId, score: body.score, passed: body.passed },
      plan: samplePlan("retake", today),
    };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
