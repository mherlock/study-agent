// POST /api/plan: plan to the exam date from current mastery. Stored per device.
import { fail, readBody, need } from "@/lib/api";
import { makePlan } from "@/lib/logic/makePlan";
import { userId, getCourse } from "@/lib/server";
import { scope } from "@/lib/logic/partials";
import type { PlanRequest } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const user = await userId(req);
    const body = await readBody<PlanRequest>(req);
    const examDate = need(body.examDate, "examDate");
    const c = await getCourse(need(body.courseId, "courseId"));
    const { course } = c;
    const { topics } = await scope(course, c.topics, body.partial); // a колоквиум plans only its topics
    const res = await makePlan(user, course.id, examDate, "initial", topics);
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}

