// GET /api/courses: every course students can pick, with topic and past-question counts.
import { connection } from "next/server";
import { fail } from "@/lib/api";
import { db } from "@/lib/server";
import type { CourseSummary } from "@/lib/types";

export async function GET() {
  await connection();
  try {
    const { data, error } = await db().from("courses").select("id, name, exam_date, topics(count), past_questions(count)").order("name");
    if (error) throw error;
    const courses: CourseSummary[] = (data ?? []).map((c) => ({
      id: c.id, name: c.name, exam_date: c.exam_date,
      topics: (c.topics as unknown as { count: number }[])[0]?.count ?? 0,
      pastQuestions: (c.past_questions as unknown as { count: number }[])[0]?.count ?? 0,
    }));
    return Response.json({ courses });
  } catch (e) {
    return fail(e);
  }
}
