import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Security from "@/app/admin/(painel)/ajustes/seguranca/Security";
import { supabaseServer } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Segurança da plataforma", robots: { index: false } };

/** A dona da plataforma pode não ter salão, então ativa a verificação em duas etapas aqui. */
export default async function Page() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/admin/login");
  const { data: account } = await db.rpc("is_owner_account");
  if (!account) notFound();
  const { data } = await db.auth.mfa.listFactors();
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1>Segurança</h1>
      <p className="dica mt-2">A verificação em duas etapas é opcional. Recomendada, porque esta conta edita e exclui qualquer salão.</p>
      <Security factorId={data?.totp[0]?.id} />
      <Link href="/plataforma" className="btn mt-8">Ir para a plataforma</Link>
    </main>
  );
}
