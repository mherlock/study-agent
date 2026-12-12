// POST /api/lesson-plan: day-by-day lessons for this device's current mastery (see lib/ai/lessonPlan.ts).
// On a cache miss it answers at once with the code plan + pending:true and writes the AI plan in the
// background; the client polls this route until it gets source "ai" (or gives up).
import { after } from "next/server";
import { fail, readBody, need } from "@/lib/api";
import { lessonPlan } from "@/lib/ai/lessonPlan";
import { db, userId, getCourse } from "@/lib/server";
import type { LessonPlanRequest, Mastery } from "@/lib/types";

export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const user = await userId(req);
    const body = await readBody<LessonPlanRequest>(req);
    const examDate = need(body.examDate, "examDate");
    const { course, topics } = await getCourse(need(body.courseId, "courseId"));
    const { data, error } = await db().from("mastery").select("*").eq("user_id", user).in("topic_id", topics.map((t) => t.id));
    if (error) throw error;
    const mastery = (data ?? []) as Mastery[];
    const r = await lessonPlan(course.id, course.name, examDate, topics, mastery, { generate: false });
    if (r.pending) {
      // lockWaitMs 0: if another generation is already running, this one just ends; the poll picks up its result.
      after(() => lessonPlan(course.id, course.name, examDate, topics, mastery, { timeoutMs: 240000, lockWaitMs: 0 }).then(() => undefined));
    }
    return Response.json(r);
  } catch (e) {
    return fail(e);
  }
}
