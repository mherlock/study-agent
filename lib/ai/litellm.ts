// VEZILKA's LiteLLM proxy (OpenAI-compatible). Env: LITELLM_BASE_URL (…/v1), LITELLM_API_KEY,
// QWEN_MODEL (chat, a thinking model), QWEN_EMBED_MODEL (default qwen3-embedding-0.6b).
// Mentor rules: one request at a time per model, back off on errors. The lock lives in Postgres
// (llm_locks) so it holds across serverless instances.
import { db } from "@/lib/server";

const base = () => (process.env.LITELLM_BASE_URL ?? "").replace(/\/+$/, "");
export const chatModel = () => process.env.QWEN_MODEL ?? "";
export const embedModel = () => process.env.QWEN_EMBED_MODEL ?? "qwen3-embedding-0.6b";
export const QWEN_DIMS = 512;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// POST to the proxy with retries on 429/5xx (2s, 5s backoff).
async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  let last = "";
  for (const wait of [0, 2000, 5000]) {
    if (wait) await sleep(wait);
    const res = await fetch(`${base()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LITELLM_API_KEY}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return (await res.json()) as T;
    last = `LiteLLM ${res.status}: ${(await res.text()).slice(0, 300)}`;
    if (res.status !== 429 && res.status < 500) break;
  }
  throw new Error(last);
}

// Runs fn while holding the lock for `name`. Waits up to waitMs for it, then gives up (null).
export async function withLock<T>(name: string, holdSeconds: number, waitMs: number, fn: () => Promise<T>): Promise<T | null> {
  const sb = db();
  const until = Date.now() + waitMs;
  for (;;) {
    const { data, error } = await sb.rpc("take_llm_lock", { p_name: name, p_seconds: holdSeconds });
    if (error) throw error;
    if (data) break;
    if (Date.now() > until) return null;
    await sleep(1500);
  }
  try {
    return await fn();
  } finally {
    await sb.rpc("release_llm_lock", { p_name: name });
  }
}

export interface LlmMessage { role: "system" | "user" | "assistant"; content: string }

// Thinking model: needs a large max_tokens or the visible answer comes back empty.
export async function llmChat(messages: LlmMessage[], timeoutMs = 90000): Promise<string> {
  const data = await post<{ choices: { message: { content: string | null } }[] }>("/chat/completions", {
    model: chatModel(), messages, max_tokens: 32768, temperature: 0.3,
  }, timeoutMs);
  const text = data.choices?.[0]?.message?.content ?? "";
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

// Qwen3 embeddings at 512 dims (Matryoshka: if the proxy returns more, cut and re-normalize).
// Queries get the instruction prefix Qwen3-Embedding expects; documents do not.
export async function llmEmbed(texts: string[], kind: "query" | "document"): Promise<number[][]> {
  const input = kind === "query"
    ? texts.map((t) => `Instruct: Given a student's exam question, retrieve course material that answers it\nQuery: ${t}`)
    : texts;
  const data = await post<{ data: { embedding: number[]; index: number }[] }>("/embeddings", {
    model: embedModel(), input, // the proxy rejects `dimensions`; we cut to 512 below
  }, 60000);
  return [...data.data].sort((a, b) => a.index - b.index).map((d) => {
    const v = d.embedding.slice(0, QWEN_DIMS);
    const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
    return v.map((x) => x / n);
  });
}

export async function listModels(): Promise<string[]> {
  const res = await fetch(`${base()}/models`, { headers: { Authorization: `Bearer ${process.env.LITELLM_API_KEY}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`LiteLLM ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { data: { id: string }[] };
  return data.data.map((m) => m.id);
}
