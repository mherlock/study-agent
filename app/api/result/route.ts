// POST /api/result: store the real exam result and build a retake plan from current mastery.
import { fail, readBody, need, HttpError } from "@/lib/api";
import { addDays, today } from "@/lib/logic/plan";
import { db, userId, getCourse } from "@/lib/server";
import { makePlan } from "@/lib/logic/makePlan";
import type { ExamResult, ResultRequest, ResultResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const user = await userId(req);
    const body = await readBody<ResultRequest>(req);
    const score = Number(need(body.score, "score"));
    if (typeof body.passed !== "boolean") throw new HttpError(400, "Missing passed");
    const passed = body.passed;
    const { course, topics } = await getCourse(need(body.courseId, "courseId"));
    const { data, error } = await db().from("exam_results")
      .insert({ user_id: user, course_id: course.id, score, passed, exam_text: body.examText?.slice(0, 20000) ?? null })
      .select("id, user_id, course_id, score, passed").single();
    if (error) throw error;
    const retakeDate = body.retakeDate ?? addDays(today(), 14);
    const { plan, mastery } = await makePlan(user, course.id, retakeDate, "retake", topics);
    const res: ResultResponse = { result: data as ExamResult, plan, mastery };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
