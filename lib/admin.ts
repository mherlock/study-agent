// Guard for /api/admin/*: ADMIN_TOKEN header/query or a signed-in admin (see lib/auth.ts).
export { requireAdmin } from "@/lib/auth";

export async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}

// GET variant for tools that can only fetch URLs: ?token=...&key=value becomes the JSON body.
export function queryBody(req: Request): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  new URL(req.url).searchParams.forEach((v, k) => { if (k !== "token") out[k] = k === "n" ? Number(v) : v; });
  return out;
}
