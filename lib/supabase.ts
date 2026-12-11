// Supabase clients. Server routes use `admin()` for library tables (questions hold answers)
// and filter personal tables by user id themselves.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export function browser() {
  return createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}

export function admin() {
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}
