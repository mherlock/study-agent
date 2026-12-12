// Practice: m_new = m_old + 0.3 * (score - m_old), starting from 0.5 (unknown).
// Diagnostic: mastery is the plain average of the topic's diagnostic answers ("Не знам" = 0),
// so a student who knows nothing starts at 0%, not at the prior. diagnosticIndex = answers
// already given on this topic in this diagnostic (0 for the first one, which replaces the old value).
import { db } from "@/lib/server";
import type { UpdateMastery } from "@/lib/contracts";

export const PRIOR = 0.5;
export const RATE = 0.3;

export const updateMastery: UpdateMastery = async (userId, topicId, score, diagnosticIndex) => {
  const sb = db();
  const { data } = await sb.from("mastery").select("score").eq("user_id", userId).eq("topic_id", topicId).maybeSingle();
  const before = data ? (data.score as number) : PRIOR;
  const k = diagnosticIndex;
  const raw = k === undefined ? before + RATE * (score - before) : k <= 0 ? score : (before * k + score) / (k + 1);
  const after = Math.min(1, Math.max(0, raw));
  const { error } = await sb.from("mastery").upsert({ user_id: userId, topic_id: topicId, score: after });
  if (error) throw error;
  return { before, after };
};
