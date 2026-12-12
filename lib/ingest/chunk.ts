// Splits material text into retrieval chunks (same rules as scripts/ingest/bundle.mjs).
// Form feed (\f) starts a new page.
const MAX = 1100;

function chunkPage(text: string): string[] {
  const paras = text.replace(/\r/g, "").split(/\n\s*\n/).map((s) => s.replace(/[ \t]+/g, " ").trim()).filter((s) => s.length > 2);
  const out: string[] = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length > MAX) { out.push(cur); cur = ""; }
    cur = cur ? `${cur}\n${p}` : p;
    while (cur.length > MAX * 1.5) { out.push(cur.slice(0, MAX)); cur = cur.slice(MAX - 150); }
  }
  if (cur) out.push(cur);
  return out.filter((c) => c.length > 80);
}

export function chunkText(text: string): { page: number | null; content: string }[] {
  const pages = text.split("\f");
  return pages.flatMap((pg, i) => chunkPage(pg).map((content) => ({ page: pages.length > 1 ? i + 1 : null, content })));
}
