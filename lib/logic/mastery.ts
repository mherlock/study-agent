// m_new = m_old + 0.3 * (score - m_old). First answer on a topic starts from 0.5 (unknown),
// so one diagnostic answer moves a topic clearly up or down.
import { db } from "@/lib/server";
import type { UpdateMastery } from "@/lib/contracts";

export const PRIOR = 0.5;
export const RATE = 0.3;

export const updateMastery: UpdateMastery = async (userId, topicId, score) => {
  const sb = db();
  const { data } = await sb.from("mastery").select("score").eq("user_id", userId).eq("topic_id", topicId).maybeSingle();
  const before = data ? (data.score as number) : PRIOR;
  const after = Math.min(1, Math.max(0, before + RATE * (score - before)));
  const { error } = await sb.from("mastery").upsert({ user_id: userId, topic_id: topicId, score: after });
  if (error) throw error;
  return { before, after };
};
