// Vector search over course chunks, with the RETRIEVAL_FALLBACK escape hatch (topic text, no vectors).
import { embed } from "@/lib/ai/embed";
import type { Retrieve, RetrievedChunk } from "@/lib/contracts";
import { db } from "@/lib/server";
import type { UUID } from "@/lib/types";

export const retrieve: Retrieve = async (query, courseId, topicId, k = 5) => {
  const sb = db();
  if (process.env.RETRIEVAL_FALLBACK !== "true") {
    try {
      const [vec] = await embed([query], "RETRIEVAL_QUERY");
      const { data, error } = await sb.rpc("match_chunks", {
        query_embedding: JSON.stringify(vec), p_course_id: courseId, p_topic_id: topicId ?? null, match_count: k,
      });
      if (error) throw error;
      if (data?.length) return data as RetrievedChunk[];
    } catch (e) {
      console.error("retrieve: vector search failed, using fallback", e);
    }
  }
  let q = sb.from("chunks").select("id, topic_id, content, source, page").eq("course_id", courseId).limit(k);
  if (topicId) q = q.eq("topic_id", topicId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((c) => ({ ...c, similarity: 0 })) as RetrievedChunk[];
};

export async function chunksById(ids: UUID[]): Promise<RetrievedChunk[]> {
  if (!ids.length) return [];
  const { data, error } = await db().from("chunks").select("id, topic_id, content, source, page").in("id", ids);
  if (error) throw error;
  return (data ?? []).map((c) => ({ ...c, similarity: 1 })) as RetrievedChunk[];
}
