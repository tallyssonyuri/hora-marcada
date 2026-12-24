import { redirect } from "next/navigation";
import { cache } from "react";
import type { Permission } from "./permissions";
import { supabaseServer } from "./supabase-server";

export type Me = { id: string; name: string; salon: string; permissions: Permission[] };

const session = cache(async () => {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/admin/login");
  const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/admin/verificar");
  const { data } = await db.rpc("my_staff");
  if (!data) redirect("/admin/login?erro=sem-acesso");
  await db.rpc("expire_deposits");
  const me = data as Partial<Me>;
  return { db, me: { ...me, permissions: me.permissions ?? [] } as Me };
});

/** Exigido na área da profissional da equipe. Sem a permissão pedida, volta para a agenda dela. */
export async function requireStaff(permission?: Permission | Permission[]) {
  const s = await session();
  if (permission && ![permission].flat().some((p) => s.me.permissions.includes(p))) redirect("/minha-agenda");
  return s;
}
