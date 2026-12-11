// STUB: sample mock exam. Owner: person 1 (generation from past_questions) + person 3 (route).
import { fail, readBody, need } from "@/lib/api";
import { mockExam } from "@/lib/stubs/data";
import type { MockRequest, MockResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<MockRequest>(req);
    need(body.courseId, "courseId");
    const res: MockResponse = { exam: mockExam };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
