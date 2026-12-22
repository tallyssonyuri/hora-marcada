import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/** Para um monitor externo: 200 quando o site alcança o banco, 503 quando não. */
export async function GET() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error } = await db.rpc("public_profile").abortSignal(AbortSignal.timeout(5000));
  return Response.json({ ok: !error }, { status: error ? 503 : 200, headers: { "cache-control": "no-store" } });
}
