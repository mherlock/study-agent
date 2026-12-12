// GET /api/course?courseId=…: a course and its topics (no courseId = the first course, the old demo path).
import { connection } from "next/server";
import { fail } from "@/lib/api";
import { db, getCourse } from "@/lib/server";
import type { CourseResponse } from "@/lib/types";

export async function GET(req: Request) {
  await connection(); // always read the live library, never prerender (outside try: Next handles it)
  try {
    const { course, topics } = await getCourse(new URL(req.url).searchParams.get("courseId") || undefined);
    const { data } = await db().from("past_questions").select("year").eq("course_id", course.id);
    const years = [...new Set((data ?? []).map((r) => r.year as number | null).filter((y): y is number => !!y))].sort();
    const res: CourseResponse = { course, topics, pastExams: years.length, pastYears: years, pastQuestions: data?.length ?? 0 };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
