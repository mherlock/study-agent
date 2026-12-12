import type { PublicQuestion, Question } from "@/lib/types";

// Strips answer, rubric and mock metadata before a question goes to the browser.
export function toPublic(q: Question): PublicQuestion {
  return { id: q.id, topic_id: q.topic_id, type: q.type, prompt: q.prompt, options: q.options, source_chunk_ids: q.source_chunk_ids };
}

// First number in a string; accepts "4", "4,0", "-11 s", "1.9".
export function parseNumber(s: string): number | null {
  const m = s.replace(/\s/g, "").replace(",", ".").match(/-?\d+(\.\d+)?(e-?\d+)?/i);
  return m ? Number(m[0]) : null;
}

// A short question with no rubric and a numeric answer is checked as a number, without the LLM.
export function isNumeric(q: Question) {
  return q.type === "short" && !q.rubric && parseNumber(q.answer) !== null && /^-?[\d.,]+$/.test(q.answer.trim());
}

export function numberMatches(given: string, expected: string) {
  const a = parseNumber(given), b = parseNumber(expected);
  if (a === null || b === null) return false;
  return Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 0.005);
}

export function norm(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}
