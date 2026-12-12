// Thin client for the Ollama chat API (local `ollama serve` or Ollama Cloud).
// Vercel cannot reach a laptop's local Ollama: for the deployed demo use Ollama Cloud
// (OLLAMA_HOST=https://ollama.com plus OLLAMA_API_KEY).
const host = process.env.OLLAMA_HOST ?? "http://localhost:11434";
const model = process.env.OLLAMA_MODEL ?? "";

export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }

// `format` = a JSON schema object: Ollama then returns JSON that matches it.
export async function chat(messages: ChatMessage[], format?: object): Promise<string> {
  const res = await fetch(`${host}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.OLLAMA_API_KEY ? { Authorization: `Bearer ${process.env.OLLAMA_API_KEY}` } : {}),
    },
    body: JSON.stringify({ model, messages, stream: false, ...(format ? { format } : {}), options: { temperature: 0.2 } }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { message: { content: string } };
  return data.message.content;
}

export const debug = { lastRaw: "" };

export async function chatJson<T>(messages: ChatMessage[], schema: object): Promise<T> {
  let text = await chat(messages, schema);
  debug.lastRaw = text;
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1];
  const start = text.search(/[\[{]/);
  return JSON.parse(start > 0 ? text.slice(start) : text) as T;
}
