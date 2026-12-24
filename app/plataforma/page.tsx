import Link from "next/link";
import Flash from "@/components/Flash";
import InviteLink from "@/components/InviteLink";
import Submit from "@/components/Submit";
import { logout } from "@/app/admin/actions";
import { brDate, money, ymd } from "@/lib/format";
import { requireOwner } from "@/lib/owner";
import { TEMPLATES } from "@/lib/templates";
import { deleteSalon, ownerInvite, saveBilling, setSalonStatus } from "./actions";
import CreateSalon from "./CreateSalon";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plataforma", robots: { index: false } };

type Salon = {
  id: string; name: string; slug: string; status: string; is_default: boolean; admins: number; bookings: number; failed_emails: number; pending_emails: number; files: number;
  monthly_cents: number; paid_until: string | null; notes: string;
};

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const db = await requireOwner();
  const { data, error } = await db.rpc("owner_salons");
  if (error) throw new Error("Falha ao carregar os salões");
  const salons = data as Salon[];
  const late = (s: Salon) => s.monthly_cents > 0 && (!s.paid_until || s.paid_until < ymd());
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <h1>Plataforma</h1>
        <div className="flex items-center gap-4"><Link className="dica" href="/plataforma/seguranca">Segurança</Link><form action={logout}><button className="dica min-h-11">Sair</button></form></div>
      </div>
      <p className="dica mt-2">{salons.length === 1 ? "1 salão" : `${salons.length} salões`}. Aqui aparecem só números de uso, nunca dados de clientes.</p>
      <Flash {...q} />

      <details className="mt-6"><summary className="btn">Novo salão</summary>
        <CreateSalon templates={Object.entries(TEMPLATES).map(([id, t]) => [id, t.label])} /></details>

      <ul className="mt-8 space-y-4">
        {salons.map((s) => (
          <li key={s.id} className="card">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg!">{s.name}</h2>
              <span className="dica">{s.status === "suspended" ? "Suspenso" : "Ativo"}{s.is_default && " · principal"}{late(s) && " · pagamento pendente"}</span>
            </div>
            <Link className="link break-all text-sm" href={s.is_default ? "/" : `/${s.slug}`} target="_blank">/{s.is_default ? "" : s.slug}</Link>
            <p className="dica mt-2">{s.admins} {s.admins === 1 ? "acesso" : "acessos"} · {s.bookings} agendamentos em 30 dias{` · ${s.files} arquivos`}{s.pending_emails > 0 && ` · ${s.pending_emails} e-mails na fila`}{s.failed_emails > 0 && ` · ${s.failed_emails} com falha`}
              {s.monthly_cents > 0 && ` · ${money(s.monthly_cents)}/mês`}{s.paid_until && ` · pago até ${brDate(s.paid_until)}`}</p>
            <div className="mt-4 flex flex-wrap items-start gap-2"><Link className="btn" href={`/plataforma/${s.id}`}>Ver acessos e editar</Link><InviteLink create={ownerInvite.bind(null, s.id)} label="Gerar convite de acesso" /></div>

            <details className="mt-3"><summary className="link min-h-11 cursor-pointer py-3 text-sm">Cobrança</summary>
              <form action={saveBilling} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="id" value={s.id} />
                <label><span className="label">Mensalidade (R$)</span><input className="field" type="number" step="0.01" min={0} name="monthly" defaultValue={s.monthly_cents / 100} /></label>
                <label><span className="label">Pago até</span><input className="field" type="date" name="paid_until" defaultValue={s.paid_until ?? ""} /></label>
                <label className="sm:col-span-2"><span className="label">Anotações</span><textarea className="field" rows={2} name="notes" maxLength={1000} defaultValue={s.notes} /></label>
                <Submit className="btn-2 sm:col-span-2">Salvar cobrança</Submit>
              </form>
            </details>

            {!s.is_default && (
              <div className="border-t border-linha pt-3">
                <form action={setSalonStatus}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="status" value={s.status === "suspended" ? "active" : "suspended"} />
                  <Submit className="btn-2">{s.status === "suspended" ? "Reativar" : "Pausar agendamentos"}</Submit>
                </form>
                {s.status === "suspended" && (
                  <details className="mt-2"><summary className="link min-h-11 cursor-pointer py-3 text-sm">Excluir salão</summary>
                    <form action={deleteSalon} className="space-y-3">
                      <input type="hidden" name="id" value={s.id} />
                      <p className="erro">Apaga a agenda, as clientes e os ajustes deste salão, sem volta. Antes, a profissional deve baixar a cópia dos dados em Ajustes.</p>
                      <label className="block"><span className="label">Digite <strong>{s.slug}</strong> para confirmar</span><input className="field" name="slug" required autoCapitalize="none" autoComplete="off" /></label>
                      <Submit className="btn-2">Excluir de vez</Submit>
                    </form>
                  </details>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
