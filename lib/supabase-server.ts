import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Profile } from "./types";

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* Server Components não gravam cookies; o proxy.ts renova a sessão. */ }
      },
    },
  });
}

export async function publicData() {
  const db = await supabaseServer();
  const [profile, services] = await Promise.all([
    db.rpc("public_profile").single(),
    db.from("services").select("*").eq("active", true).is("archived_at", null).order("position").order("name"),
  ]);
  if (profile.error || services.error) throw new Error("Não foi possível carregar os dados do salão.");
  return { profile: profile.data as Profile, services: services.data! };
}

/** Exigido em toda página e ação do painel. O RLS do banco repete a checagem. */
export async function requireAdmin() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/admin/login");
  const { data } = await db.from("admins").select("professional_id").eq("user_id", user.id).maybeSingle();
  if (!data) redirect("/admin/login?erro=sem-acesso");
  return { db, pid: data.professional_id as string };
}
