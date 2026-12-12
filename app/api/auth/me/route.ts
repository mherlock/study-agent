// GET /api/auth/me: the signed-in account and its role, or { user: null }.
import { connection } from "next/server";
import { fail } from "@/lib/api";
import { currentUser } from "@/lib/auth";

export async function GET(req: Request) {
  await connection();
  try {
    return Response.json({ user: await currentUser(req) });
  } catch (e) {
    return fail(e);
  }
}
