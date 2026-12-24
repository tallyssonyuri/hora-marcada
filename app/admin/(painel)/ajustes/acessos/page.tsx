import { Download } from "lucide-react";
import BackLink from "@/components/BackLink";
import Flash from "@/components/Flash";
import InviteLink from "@/components/InviteLink";
import Submit from "@/components/Submit";
import { requireAdmin } from "@/lib/supabase-server";
import { inviteMember, removeMember } from "../../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const { data, error } = await db.rpc("admin_team", { p: pid });
  const team = (data ?? []) as { user_id: string; email: string; me: boolean }[];
  return (
    <>
      <BackLink href="/admin/ajustes" label="Ajustes" />
      <h1>Acessos e dados</h1>
      <Flash {...q} />
      <section className="mt-6">
        <h2>Quem entra no painel</h2>
        {error ? <p className="dica mt-2">Para convidar pessoas, falta rodar a atualização 0012 no banco.</p> : (<>
          <ul className="mt-4 divide-y divide-linha border-y border-linha">
            {team.map((m) => <li key={m.user_id} className="flex min-h-14 items-center justify-between gap-3">
              <span className="min-w-0 break-all">{m.email}{m.me && <span className="dica"> (você)</span>}</span>
              {!m.me && <details><summary className="link min-h-11 cursor-pointer py-3 text-sm">Remover</summary>
                <form action={removeMember} className="pb-3"><input type="hidden" name="user" value={m.user_id} /><Submit className="btn-2">Confirmar</Submit></form></details>}
            </li>)}
          </ul>
          <div className="mt-4"><InviteLink create={inviteMember} label="Convidar pessoa" /></div>
          <p className="dica mt-3">Quem entra vê a agenda, as clientes e os ajustes deste salão.</p>
        </>)}
      </section>
      <section className="mt-12">
        <h2>Cópia dos seus dados</h2>
        <p className="dica mt-1">Planilhas com as suas clientes e a sua agenda. Guarde em lugar seguro: elas têm dados pessoais.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a className="btn-2" href="/admin/exportar?tipo=clientes" download><Download className="size-4" aria-hidden />Clientes</a>
          <a className="btn-2" href="/admin/exportar?tipo=agenda" download><Download className="size-4" aria-hidden />Agenda</a>
        </div>
      </section>
    </>
  );
}
