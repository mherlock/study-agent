// Guard for /api/admin/* (content loading). Requires ADMIN_TOKEN on the server and a matching header.
import { HttpError } from "@/lib/api";

export function requireAdmin(req: Request) {
  const token = process.env.ADMIN_TOKEN;
  if (!token || req.headers.get("x-admin-token") !== token) throw new HttpError(403, "Forbidden");
}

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
