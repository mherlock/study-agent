// POST /api/admin/promote { email, role?: "admin" | "student" }: set an account's role (default admin).
// Needs ADMIN_TOKEN or an admin session, so the first admin is made with the token.
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { admin } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ email?: string; role?: string }>(req);
    const email = need(b.email, "email").trim().toLowerCase();
    const role = b.role === "student" ? "student" : "admin";
    const sb = admin();
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const u = data.users.find((x) => x.email?.toLowerCase() === email);
      if (u) {
        const { error: e2 } = await sb.auth.admin.updateUserById(u.id, { app_metadata: { ...u.app_metadata, role } });
        if (e2) throw e2;
        return Response.json({ ok: true, email, role });
      }
      if (data.users.length < 200) break;
    }
    throw new HttpError(404, "No account with that email");
  } catch (e) {
    return fail(e);
  }
}
