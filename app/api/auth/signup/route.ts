// POST /api/auth/signup { email, password }: creates a confirmed student account (no confirmation email
// during the hackathon). The browser then signs in with Supabase Auth. Admins are promoted separately.
import { fail, need, readBody, HttpError } from "@/lib/api";
import { admin } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const b = await readBody<{ email?: string; password?: string }>(req);
    const email = need(b.email, "email").trim().toLowerCase();
    const password = need(b.password, "password");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, "Invalid email");
    if (password.length < 6) throw new HttpError(400, "Password too short");
    const { error } = await admin().auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: "student" } });
    if (error) throw new HttpError(error.status === 422 || /already/i.test(error.message) ? 409 : 400, error.message);
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
