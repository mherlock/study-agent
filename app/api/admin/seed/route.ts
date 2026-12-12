// GET /api/admin/seed?token=...&name=aok: load a course library committed in data/seed/
// (made by scripts/ingest/hf/moodle_to_rows.py). Replaces a course with the same name.
// Chunks are stored without embeddings: call /api/admin/embed?courseId=... next.
import { connection } from "next/server";
import { fail, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/server";
import aok from "@/data/seed/aok.json";

export const maxDuration = 120;

type Rows = Record<string, unknown>[];
type Seed = { courses: Rows; topics: Rows; chunks: Rows; past_questions: Rows; questions: Rows };

const SEEDS: Record<string, Seed> = { aok: aok as Seed };
const ORDER = ["courses", "topics", "chunks", "past_questions", "questions"] as const;

export async function GET(req: Request) {
  await connection(); // never prerender
  try {
    await requireAdmin(req);
    const name = new URL(req.url).searchParams.get("name") ?? "";
    const seed = SEEDS[name];
    if (!seed) throw new HttpError(404, `Unknown seed: ${name}`);
    const sb = db();
    const course = seed.courses[0] as { name: string };
    const { error: e0 } = await sb.from("courses").delete().eq("name", course.name); // cascades to the old library
    if (e0) throw e0;
    const counts: Record<string, number> = {};
    for (const table of ORDER) {
      const rows = seed[table];
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await sb.from(table).insert(rows.slice(i, i + 100));
        if (error) throw new Error(`${table}: ${error.message}`);
      }
      counts[table] = rows.length;
    }
    return Response.json({ ok: true, courseId: (seed.courses[0] as { id: string }).id, counts });
  } catch (e) {
    return fail(e);
  }
}
