// POST /api/admin/image { name, data (base64), type }: store a question image in the public
// "question-images" bucket and return its URL. The /admin import uploads images found in the parquet.
import { fail, need, readBody, HttpError } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/server";

const BUCKET = "question-images";
const TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"];

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const b = await readBody<{ name?: string; data?: string; type?: string }>(req);
    const name = need(b.name, "name").replace(/[^a-zA-Z0-9._-]/g, "_");
    const type = TYPES.includes(b.type ?? "") ? b.type! : "image/png";
    const bytes = Buffer.from(need(b.data, "data"), "base64");
    if (bytes.length > 4_000_000) throw new HttpError(413, "Image too large");
    const sb = db();
    const { error: e0 } = await sb.storage.createBucket(BUCKET, { public: true });
    if (e0 && !/exist/i.test(e0.message)) throw e0;
    const { error } = await sb.storage.from(BUCKET).upload(name, bytes, { contentType: type, upsert: true });
    if (error) throw error;
    return Response.json({ url: sb.storage.from(BUCKET).getPublicUrl(name).data.publicUrl });
  } catch (e) {
    return fail(e);
  }
}
