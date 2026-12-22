import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Conflict, Profile, Service } from "./types";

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

export const publicProfile = cache(async () => {
  const { data, error } = await (await supabaseServer()).rpc("public_profile").single();
  if (error) throw new Error("Não foi possível carregar os dados do salão.");
  return data as Profile;
});

export async function publicData() {
  const db = await supabaseServer();
  const [profile, services, conflicts] = await Promise.all([
    publicProfile(),
    db.from("services").select("*").eq("active", true).is("archived_at", null).order("position").order("name"),
    db.from("service_conflicts").select("a, b"),
  ]);
  if (services.error) throw new Error("Não foi possível carregar os serviços.");
  return { profile, services: services.data as Service[], conflicts: (conflicts.data ?? []) as Conflict[] };
}

/** Exigido em toda página e ação do painel. O RLS do banco repete a checagem. */
export const requireAdmin = cache(async () => {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/admin/login");
  // Segundo fator ativado e ainda não informado nesta sessão.
  const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/admin/verificar");
  const { data } = await db.from("admins").select("professional_id").eq("user_id", user.id).maybeSingle();
  if (!data) redirect("/admin/login?erro=sem-acesso");
  // Libera os horários cujo sinal venceu antes de o painel mostrar a agenda.
  await db.rpc("expire_deposits");
  return { db, pid: data.professional_id as string, user };
});
