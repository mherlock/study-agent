// Server-only helpers: the signed-in user and the course lookup.
import { HttpError } from "@/lib/api";
import { admin } from "@/lib/supabase";
import { currentUser } from "@/lib/auth";
import type { Course, Topic, UUID } from "@/lib/types";

// Who is asking: the signed-in account. Every student route needs one (no guest mode).
// Exception: /api/admin/smoke sends ADMIN_TOKEN plus a throwaway x-device-id to run the demo path.
export async function userId(req: Request): Promise<UUID> {
  const user = await currentUser(req);
  if (user) return user.id;
  const token = process.env.ADMIN_TOKEN;
  const device = req.headers.get("x-device-id") ?? "";
  if (token && req.headers.get("x-admin-token") === token && UUID_RE.test(device)) return device.toLowerCase();
  throw new HttpError(401, "Sign in required");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const db = () => admin();

export async function getCourse(courseId?: UUID): Promise<{ course: Course; topics: Topic[] }> {
  const sb = db();
  const q = sb.from("courses").select("*");
  const { data: courses, error } = courseId ? await q.eq("id", courseId) : await q.order("name").limit(1);
  if (error) throw error;
  if (!courses?.length) throw new HttpError(404, "Course not found");
  const course = courses[0] as Course;
  const { data: topics, error: e2 } = await sb.from("topics").select("*").eq("course_id", course.id).order("exam_weight", { ascending: false });
  if (e2) throw e2;
  return { course, topics: (topics ?? []) as Topic[] };
}

export function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
