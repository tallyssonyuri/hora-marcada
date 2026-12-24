import "server-only";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "./supabase-server";

/** Exigido no painel da plataforma. O banco repete a checagem em cada função. */
export async function requireOwner() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/admin/login");
  const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  const { data: account } = await db.rpc("is_owner_account");
  if (!account) notFound();
  // Opcional (migração 0018): quem ativou informa o código.
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/admin/verificar");
  return db;
}
