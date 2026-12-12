// Колоквиум partials. Each lecture of a course belongs to колоквиум 1 or 2 (courses.lectures).
// A question belongs to the lecture of its source chunk ("Предавање N: …" on the chunk's first line),
// so a topic whose lectures sit in both partials shows up in both. Испит (0) covers everything.
import { db } from "@/lib/server";
import type { Course, Kolok, Lecture, Topic } from "@/lib/types";

// "Предавање 7: …" → 7. Sources without a lecture (old imports) → null: they count for both partials.
export function lectureOf(source: string | null | undefined): number | null {
  const m = (source ?? "").match(/^Предавање (\d+)/);
  return m ? Number(m[1]) : null;
}

// Some syllabus files were RTF: "\uc0၂ ႆ …" → "Во…". Plain titles pass through.
export function cleanTitle(t: string): string {
  if (!t.includes("\\u")) return t.trim();
  return t.replace(/\\uc\d\s?/g, "").replace(/\\u(\d+) ?/g, (_, n) => String.fromCharCode(Number(n))).replace(/\\+$/, "").replace(/\s+/g, " ").trim();
}

// First half of the lecture numbers (1..ceil(max/2)) → К1, the rest → К2.
export function halfSplit(ns: number[]): Map<number, 1 | 2> {
  const max = Math.max(0, ...ns);
  return new Map(ns.map((n) => [n, n <= Math.ceil(max / 2) ? 1 : 2]));
}

export function lecturesOf(course: Course): Lecture[] {
  return (course.lectures ?? []).map((l) => ({ ...l, title: cleanTitle(l.title) }));
}

export interface Scope {
  topics: Topic[];
  chunkOk: (chunkId: string | undefined) => boolean;
}

// Which topics and source chunks a колоквиум covers. partial 0 (or a course without lectures) = everything.
export async function scope(course: Course, topics: Topic[], partial: Kolok | undefined): Promise<Scope> {
  const lectures = course.lectures ?? [];
  if (!partial || !lectures.length) return { topics, chunkOk: () => true };
  const partOf = new Map(lectures.map((l) => [l.n, l.partial]));
  const ok = new Set<string>();
  const topicIds = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("chunks").select("id, topic_id, source").eq("course_id", course.id).order("id").range(from, from + 999);
    if (error) throw error;
    for (const ch of data ?? []) {
      const n = lectureOf(ch.source);
      const p = n === null ? undefined : partOf.get(n);
      if (p === undefined || p === partial) {
        ok.add(ch.id);
        if (ch.topic_id) topicIds.add(ch.topic_id);
      }
    }
    if ((data ?? []).length < 1000) break;
  }
  const inScope = topics.filter((t) => topicIds.has(t.id));
  // Never return an empty course: if the split leaves nothing, fall back to the whole exam.
  if (!inScope.length) return { topics, chunkOk: () => true };
  return { topics: inScope, chunkOk: (id) => !id || ok.has(id) };
}
