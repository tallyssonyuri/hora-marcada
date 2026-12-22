import BirthdayField from "@/components/BirthdayField";
import PhoneField from "@/components/PhoneField";
import BackLink from "@/components/BackLink";
import { MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import AppointmentList, { APPT_COLUMNS, type Row } from "@/components/AppointmentList";
import Flash from "@/components/Flash";
import Submit from "@/components/Submit";
import { money, phoneLabel, whatsapp } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { eraseClient, saveClient, saveHealth } from "../../../actions";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const { db } = await requireAdmin();
  const [client, history, health, consent] = await Promise.all([
    db.from("clients").select("*").eq("id", id).maybeSingle(),
    db.from("appointments").select(APPT_COLUMNS).eq("client_id", id).order("starts_at", { ascending: false }).limit(100),
    db.from("client_health").select("notes").eq("client_id", id).maybeSingle(),
    db.from("consents").select("granted_at").eq("client_id", id).eq("purpose", "health").is("revoked_at", null).limit(1),
  ]);
  const c = client.data;
  if (!c || c.phone.startsWith("00")) notFound();
  const rows = (history.data ?? []) as unknown as Row[];
  const n = (s: string) => rows.filter((r) => r.status === s);
  const allowed = !!consent.data?.length;
  return (
    <>
      <BackLink href="/admin/clientes" label="Clientes" />
      <h1>{c.name}</h1>
      <p className="dica mt-1 tabular-nums">{phoneLabel(c.phone)}{c.blocked && " · agendamento online bloqueado"}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link className="btn" href={`/admin/novo?cliente=${c.id}`}><Plus className="size-4" aria-hidden />Novo horário</Link>
        <a className="btn-2" target="_blank" rel="noreferrer" href={whatsapp(c.phone, `Olá, ${c.name}!`)}><MessageCircle className="size-4" aria-hidden />WhatsApp</a>
      </div>
      <Flash {...q} />
      <p className="mt-6 text-sm">{n("completed").length} {n("completed").length === 1 ? "atendimento concluído" : "atendimentos concluídos"} ({money(n("completed").reduce((t, r) => t + r.total_cents, 0))}), {n("no_show").length} {n("no_show").length === 1 ? "falta" : "faltas"} e {n("cancelled").length} {n("cancelled").length === 1 ? "cancelamento" : "cancelamentos"}.</p>

      <form action={saveClient} className="card mt-6 grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={c.id} />
        <label className="sm:col-span-2"><span className="label">Nome</span><input className="field" name="name" defaultValue={c.name} required minLength={2} maxLength={80} /></label>
        <label><span className="label">WhatsApp com DDD</span><PhoneField name="phone" defaultValue={c.phone} required /></label>
        <label><span className="label">E-mail</span><input className="field" name="email" type="email" defaultValue={c.email ?? ""} /></label>
        <label><span className="label">Aniversário</span><BirthdayField name="birthday" defaultValue={c.birthday ?? ""} /></label>
        {c.promo_optin_at && <input type="hidden" name="had_promos" value="1" />}
        <label className="flex items-center gap-3 self-end py-3"><input type="checkbox" name="promos" defaultChecked={!!c.promo_optin_at} />Aceita promoções</label>
        <label className="sm:col-span-2"><span className="label">Preferências e anotações</span><textarea className="field" rows={3} name="internal_notes" maxLength={2000} defaultValue={c.internal_notes} /><span className="dica mt-1.5 block">Só você vê. Para alergias e saúde, use o campo próprio abaixo.</span></label>
        <label className="flex items-center gap-3 sm:col-span-2"><input type="checkbox" name="blocked" defaultChecked={c.blocked} />Impedir agendamento pelo site</label>
        <div className="sm:col-span-2"><Submit>Salvar</Submit></div>
      </form>

      <details className="card mt-4" open={allowed}>
        <summary className="font-medium">Alergias e saúde</summary>
        <p className="dica mt-2">A lei trata essas informações como sensíveis. Registre só o necessário e com autorização da cliente.</p>
        <form action={saveHealth} className="mt-4 space-y-4">
          <input type="hidden" name="id" value={c.id} />
          <label className="flex items-start gap-3"><input type="checkbox" name="consent" defaultChecked={allowed} /><span>A cliente autorizou guardar estas informações para o atendimento.</span></label>
          <label className="block"><span className="label">Informações</span><textarea className="field" rows={3} name="notes" maxLength={2000} defaultValue={health.data?.notes ?? ""} /></label>
          <Submit>Salvar</Submit>
          <p className="dica">Ao desmarcar a autorização e salvar, o texto é apagado.</p>
        </form>
      </details>

      <h2 className="mt-10">Histórico</h2>
      <AppointmentList rows={rows} back={`/admin/clientes/${c.id}`} showDay empty="Nenhum horário ainda." />

      <details className="mt-10"><summary className="dica inline-flex min-h-11 items-center underline decoration-areia underline-offset-4">Excluir dados desta cliente</summary>
        <form action={eraseClient} className="card mt-2"><input type="hidden" name="id" value={c.id} />
          <p className="mb-4 text-sm">Nome, telefone, e-mail, anotações e saúde serão apagados e não há como recuperar. Os valores e as datas dos atendimentos continuam, sem identificação.</p>
          <Submit className="btn-perigo" busy="Excluindo…">Excluir definitivamente</Submit></form></details>
    </>
  );
}
