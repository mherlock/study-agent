import type { PublicQuestion, Question } from "@/lib/types";

// Strips answer, rubric and mock metadata before a question goes to the browser.
export function toPublic(q: Question): PublicQuestion {
  return { id: q.id, topic_id: q.topic_id, type: q.type, prompt: q.prompt, options: q.options, source_chunk_ids: q.source_chunk_ids };
}

export function norm(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}
