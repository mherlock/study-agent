// Google AI Studio (Gemini API) embeddings. Output size must match vector(768) in the migration.
// taskType/outputDimensionality top-level fields are marked deprecated in the docs (moving to
// embedContentConfig) but still accepted; check here first if embedding calls start failing.
const BASE = "https://generativelanguage.googleapis.com/v1beta";
const model = process.env.EMBEDDING_MODEL ?? "gemini-embedding-001";
export const EMBEDDING_DIMS = 768;

type Task = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

// Embeds many texts in one call. Use RETRIEVAL_DOCUMENT for chunks, RETRIEVAL_QUERY for searches.
export async function embed(texts: string[], taskType: Task): Promise<number[][]> {
  const res = await fetch(`${BASE}/models/${model}:batchEmbedContents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: EMBEDDING_DIMS,
      })),
    }),
  });
  if (!res.ok) throw new Error(`Gemini embed ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { embeddings: { values: number[] }[] };
  return data.embeddings.map((e) => e.values);
}
