// Server-side accounts. The browser signs in with Supabase Auth and sends `Authorization: Bearer <jwt>`.
// Role lives in the user's app_metadata.role ("admin" | "student"); only the service role can set it.
import { HttpError } from "@/lib/api";
import { admin } from "@/lib/supabase";

export interface AuthUser { id: string; email: string; role: "admin" | "student" }

export async function currentUser(req: Request): Promise<AuthUser | null> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) return null;
  const role = data.user.app_metadata?.role === "admin" ? "admin" : "student";
  return { id: data.user.id, email: data.user.email ?? "", role };
}

// /api/admin/* accepts either the ADMIN_TOKEN (scripts) or a signed-in admin (the /admin page).
export async function requireAdmin(req: Request): Promise<void> {
  const token = process.env.ADMIN_TOKEN;
  const given = req.headers.get("x-admin-token") ?? new URL(req.url).searchParams.get("token");
  if (token && given === token) return;
  const user = await currentUser(req);
  if (user?.role !== "admin") throw new HttpError(403, "Forbidden");
}
