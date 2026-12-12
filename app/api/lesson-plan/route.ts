// POST /api/lesson-plan: day-by-day lessons for this device's current mastery (see lib/ai/lessonPlan.ts).
import { fail, readBody, need } from "@/lib/api";
import { lessonPlan } from "@/lib/ai/lessonPlan";
import { db, deviceId, getCourse } from "@/lib/server";
import type { LessonPlanRequest, Mastery } from "@/lib/types";

export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const user = deviceId(req);
    const body = await readBody<LessonPlanRequest>(req);
    const examDate = need(body.examDate, "examDate");
    const { course, topics } = await getCourse(need(body.courseId, "courseId"));
    const { data, error } = await db().from("mastery").select("*").eq("user_id", user).in("topic_id", topics.map((t) => t.id));
    if (error) throw error;
    return Response.json(await lessonPlan(course.id, course.name, examDate, topics, (data ?? []) as Mastery[]));
  } catch (e) {
    return fail(e);
  }
}
