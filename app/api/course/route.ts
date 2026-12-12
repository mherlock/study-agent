// GET /api/course: the demo course and its topics (one course for the hackathon).
import { connection } from "next/server";
import { fail } from "@/lib/api";
import { getCourse } from "@/lib/server";
import type { CourseResponse } from "@/lib/types";

export async function GET() {
  await connection(); // always read the live library, never prerender (outside try: Next handles it)
  try {
    const res: CourseResponse = await getCourse();
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
