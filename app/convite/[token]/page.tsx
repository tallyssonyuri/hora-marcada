import { redirect } from "next/navigation";
import Submit from "@/components/Submit";
import { errorText } from "@/lib/format";
import { supabaseServer } from "@/lib/supabase-server";
import InviteAccount from "./InviteAccount";

export const dynamic = "force-dynamic";
export const metadata = { title: "Convite", robots: { index: false }, referrer: "no-referrer" as const };

export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erro?: string }> }) {
  const { token } = await params;
  const { erro } = await searchParams;
  const db = await supabaseServer();
  const [{ data: name }, { data: { user } }, { data: staff }] = await Promise.all([db.rpc("invite_info", { p_token: token }), db.auth.getUser(), db.rpc("invite_is_staff", { p_token: token })]);

  async function accept() {
    "use server";
    const { error } = await (await supabaseServer()).rpc("accept_invite", { p_token: token });
    redirect(error ? `/convite/${token}?erro=${encodeURIComponent(errorText(error.message))}` : "/admin");
  }

  return (
    <main className="mx-auto w-full max-w-sm px-5 py-16">
      {!name ? (<><h1>Convite inválido</h1><p className="dica mt-3">Ele venceu ou já foi usado. Peça um novo a quem enviou.</p></>) : (<>
        <h1>{staff ? (name as string) : `Painel de ${name}`}</h1>
        <p className="dica mt-3">{staff ? "Você foi convidada a acompanhar a sua agenda neste salão." : "Você foi convidada a administrar este salão."}</p>
        {erro && <p role="alert" className="erro mt-4">{erro}</p>}
        {user ? (
          <form action={accept} className="mt-6">
            <p className="dica mb-4 break-all">Conta: {user.email}</p>
            <Submit className="btn w-full" busy="Entrando…">Aceitar convite</Submit>
          </form>
        ) : <InviteAccount />}
      </>)}
    </main>
  );
}
