// POST /api/progress: finished plan days for this student and course. With `done`, first records
// that day as finished (practice session from the plan completed), then returns all finished days.
import { HttpError, fail, readBody, need } from "@/lib/api";
import { db, userId } from "@/lib/server";
import type { DayProgress, ProgressRequest, ProgressResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const user = await userId(req);
    const body = await readBody<ProgressRequest>(req);
    const courseId = need(body.courseId, "courseId");
    const sb = db();
    if (body.done) {
      const d = body.done;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.day ?? "")) throw new HttpError(400, "day must be YYYY-MM-DD");
      const { error } = await sb.from("plan_progress").upsert({
        user_id: user, course_id: courseId, day: d.day,
        questions: Math.max(0, Math.round(d.questions || 0)), answered: Math.max(0, Math.round(d.answered || 0)), gain: Number(d.gain) || 0,
        done_at: new Date().toISOString(),
      });
      if (error) throw error;
    }
    const { data, error } = await sb.from("plan_progress").select("day, questions, answered, gain").eq("user_id", user).eq("course_id", courseId).order("day");
    if (error) throw error;
    const res: ProgressResponse = { days: (data ?? []) as DayProgress[] };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
