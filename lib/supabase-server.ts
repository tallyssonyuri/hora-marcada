import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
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

/**
 * Salão do pedido: pelo endereço (/nome), pelo link secreto de um horário ou, no painel, pela conta.
 * Sem nenhum deles, vale o salão principal.
 */
export const salonSlug = cache(async (): Promise<string | null> => {
  const h = await headers();
  const direct = h.get("x-salao"), token = h.get("x-token"), admin = h.get("x-area") === "admin";
  if (direct || (!token && !admin)) return direct;
  const db = await supabaseServer();
  const { data } = token ? await db.rpc("salon_of_token", { p_token: token }) : await db.rpc("my_salon");
  return (data as string | null) ?? null;
});

export const publicProfile = cache(async () => {
  const slug = await salonSlug();
  const { data, error } = await (await supabaseServer()).rpc("public_profile", slug ? { p_slug: slug } : {}).maybeSingle();
  if (error) throw new Error("Não foi possível carregar os dados do salão.");
  if (!data) notFound();
  return data as Profile;
});

export async function publicData() {
  const db = await supabaseServer();
  const profile = await publicProfile();
  const [services, conflicts] = await Promise.all([
    db.from("services").select("*").eq("professional_id", profile.id).eq("active", true).is("archived_at", null).order("position").order("name"),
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
  if (!data) {
    // Quem cuida da plataforma pode não administrar nenhum salão.
    const { data: owner } = await db.rpc("is_owner_account");
    if (owner) redirect("/plataforma");
    // Profissional da equipe tem a área dela, só com a própria agenda.
    const { data: staff } = await db.rpc("my_staff");
    redirect(staff ? "/minha-agenda" : "/admin/login?erro=sem-acesso");
  }
  // Libera os horários cujo sinal venceu antes de o painel mostrar a agenda.
  await db.rpc("expire_deposits");
  return { db, pid: data.professional_id as string, user };
});
