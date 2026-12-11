// STUB: returns sample questions. Owner: person 3 (route) + person 1 (question writing).
import { fail, readBody, need } from "@/lib/api";
import { questions } from "@/lib/stubs/data";
import type { DiagnosticRequest, DiagnosticResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await readBody<DiagnosticRequest>(req);
    need(body.courseId, "courseId");
    const res: DiagnosticResponse = { questions };
    return Response.json(res);
  } catch (e) {
    return fail(e);
  }
}
