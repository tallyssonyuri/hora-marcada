import { team } from "@/lib/team";
import { paymentAccount } from "@/lib/mercadopago";
import { secretsReady } from "@/lib/secrets";
import PhoneField from "@/components/PhoneField";
import { ChevronRight, X } from "lucide-react";
import Link from "next/link";
import Flash from "@/components/Flash";
import Submit from "@/components/Submit";
import { addDays, dayLabel, time, toIso, ymd } from "@/lib/format";
import { siteUrl } from "@/lib/mail";
import { requireAdmin } from "@/lib/supabase-server";
import { addException, addPeriod, remove, savePayment, saveSettings } from "../../actions";

const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const br = (d: string) => d.split("-").reverse().join("/");

function Remove({ id, table, label }: { id: string; table: string; label: string }) {
  return (
    <form action={remove} className="inline-flex">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="table" value={table} />
      <button className="grid size-9 place-items-center rounded-full text-taupe hover:bg-creme hover:text-perigo" aria-label={`Remover ${label}`}><X className="size-4" /></button>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const [pro, hours, exceptions] = await Promise.all([
    db.from("professionals").select("*").eq("id", pid).single(),
    db.from("working_hours").select("*").eq("professional_id", pid).is("staff_id", null).order("weekday").order("starts"),
    db.from("schedule_exceptions").select("*").eq("professional_id", pid).gte("end_date", ymd()).order("start_date"),
  ]);
  if (pro.error || hours.error || exceptions.error) throw new Error("Falha ao carregar os ajustes");
  const p = pro.data;
  const people = (await team(db, pid)).filter((s) => s.active);
  const whose = (id: string | null) => (id ? people.find((s) => s.id === id)?.name ?? "Uma profissional" : people.length > 1 ? "Toda a equipe" : "");
  const paid = !!(await paymentAccount(pid));

  // Clientes já marcadas em folgas ou fora do horário especial: o sistema avisa, mas nunca cancela sozinho.
  const affected = await Promise.all(exceptions.data.map(async (e) => {
    const all = db.from("appointments").select("id, contact_name, starts_at, ends_at").eq("kind", "booking").eq("status", "confirmed")
      .gte("starts_at", new Date(Math.max(Date.now(), Date.parse(toIso(e.start_date, "00:00")))).toISOString())
      .lt("starts_at", toIso(addDays(e.end_date, 1), "00:00")).order("starts_at");
    const { data } = await (e.staff_id ? all.eq("staff_id", e.staff_id) : all);
    return (data ?? []).filter((a) => e.kind === "closed" || time(a.starts_at) < e.starts.slice(0, 5) || time(a.ends_at) > e.ends.slice(0, 5));
  }));

  const num = (name: string, label: string, hint?: string) => (
    <label><span className="label">{label}</span><input className="field" type="number" inputMode="numeric" min={0} name={name} defaultValue={p[name]} required />{hint && <span className="dica mt-1 block">{hint}</span>}</label>
  );
  return (
    <>
      <h1>Ajustes</h1>
      <Flash {...q} />

      <section className="mt-8">
        <h2>Expediente</h2>
        <p className="dica mt-1">O vão entre dois períodos é o almoço. Mudar o expediente não cancela horários já marcados.</p>
        <ul className="mt-4 divide-y divide-linha border-y border-linha">
          {DAYS.map((d, i) => {
            const list = hours.data.filter((h) => h.weekday === i);
            return <li key={d} className="flex min-h-13 items-center gap-x-4 py-1"><span className="w-20 shrink-0 font-medium">{d}</span>
              {list.length === 0 ? <span className="dica">Fechado</span> : <div className="flex flex-wrap gap-x-4">{list.map((h) => { const l = `${h.starts.slice(0, 5)} às ${h.ends.slice(0, 5)}`; return <span key={h.id} className="inline-flex items-center tabular-nums">{l}<Remove id={h.id} table="working_hours" label={`${d}, ${l}`} /></span>; })}</div>}</li>;
          })}
        </ul>
        <form action={addPeriod} className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end">
          <label className="col-span-2 sm:col-span-1"><span className="label">Dia</span><select className="field" name="weekday" defaultValue={1}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
          <label><span className="label">Das</span><input className="field" type="time" name="starts" required /></label>
          <label><span className="label">Até</span><input className="field" type="time" name="ends" required /></label>
          <Submit className="btn col-span-2 min-h-12! sm:col-span-1" busy="…">Adicionar</Submit>
        </form>
      </section>

      <section className="mt-12">
        <h2>Folgas e datas especiais</h2>
        {exceptions.data.length === 0 ? <p className="dica mt-2">Nenhuma data cadastrada.</p> : (
          <ul className="mt-4 divide-y divide-linha border-y border-linha">
            {exceptions.data.map((e, i) => {
              const label = e.start_date === e.end_date ? br(e.start_date) : `${br(e.start_date)} a ${br(e.end_date)}`;
              return (
                <li key={e.id} className="py-2">
                  <div className="flex items-center justify-between gap-3"><p><span className="font-medium tabular-nums">{label}</span> <span className="dica">{e.kind === "closed" ? "Fechado" : `${e.starts.slice(0, 5)} às ${e.ends.slice(0, 5)}`}{e.reason && ` · ${e.reason}`}{whose(e.staff_id) && ` · ${whose(e.staff_id)}`}</span></p><Remove id={e.id} table="schedule_exceptions" label={label} /></div>
                  {affected[i].length > 0 && (
                    <div className="erro mb-2 mt-1"><p className="font-medium">{affected[i].length === 1 ? "1 cliente já marcada nesta data" : `${affected[i].length} clientes já marcadas nestas datas`}. Fale com elas para remarcar:</p>
                      <ul className="mt-1">{affected[i].map((a) => <li key={a.id}><Link className="link" href={`/admin/agenda?d=${ymd(new Date(a.starts_at))}`}>{dayLabel(ymd(new Date(a.starts_at)))}, {time(a.starts_at)}: {a.contact_name}</Link></li>)}</ul></div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <details className="mt-4"><summary className="btn-2">Adicionar data</summary>
          <form action={addException} className="card mt-3 grid grid-cols-2 gap-4">
            <label><span className="label">De</span><input className="field" type="date" name="start_date" required /></label>
            <label><span className="label">Até</span><input className="field" type="date" name="end_date" required /></label>
            {people.length > 1 && <label className="col-span-2"><span className="label">Quem</span><select className="field" name="staff_id"><option value="">Toda a equipe</option>{people.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            <label className="col-span-2"><span className="label">Tipo</span><select className="field" name="kind"><option value="closed">Folga ou férias (fechado)</option><option value="special">Horário especial</option></select></label>
            <label><span className="label">Abre</span><input className="field" type="time" name="starts" /></label>
            <label><span className="label">Fecha</span><input className="field" type="time" name="ends" /></label>
            <p className="dica col-span-2">Abre e fecha só valem para horário especial.</p>
            <label className="col-span-2"><span className="label">Motivo</span><input className="field" name="reason" maxLength={100} placeholder="Só você vê" /></label>
            <Submit className="btn col-span-2">Adicionar</Submit>
          </form></details>
      </section>

      <form action={saveSettings} id="salao" className="mt-12 scroll-mt-6">
        <h2>Salão</h2>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <p className="dica col-span-2">Logo, fotos e textos do site ficam em <Link className="link" href="/admin/ajustes/pagina">Página inicial</Link>.</p>
          <label className="col-span-2"><span className="label">Nome</span><input className="field" name="name" defaultValue={p.name} required maxLength={80} /></label>
          <label className="col-span-2 sm:col-span-1"><span className="label">WhatsApp com DDD</span><PhoneField name="phone" defaultValue={p.phone} required /></label>
          <label className="col-span-2 sm:col-span-1"><span className="label">Instagram</span><input className="field" name="instagram" defaultValue={p.instagram} placeholder="@usuario" /></label>
          <label className="col-span-2"><span className="label">Endereço</span><input className="field" name="address" defaultValue={p.address} maxLength={200} /></label>
          <label className="col-span-2"><span className="label">E-mail que recebe os avisos</span><input className="field" name="notify_email" type="email" defaultValue={p.notify_email} /><span className="dica mt-1.5 block">Novos horários, remarcações, cancelamentos e a agenda do dia. As clientes veem este endereço ao responder um e-mail.</span></label>
        </div>
        <h2 id="sinal" className="mt-12 scroll-mt-6">Sinal por Pix</h2>
        <p className="dica mt-1">Com a chave preenchida, quem agenda pelo site precisa pagar o sinal no prazo, ou o horário volta a ficar livre. Em branco, a reserva é confirmada na hora.</p>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <label className="col-span-2 flex items-start gap-3"><input type="checkbox" name="deposit_auto" defaultChecked={p.deposit_auto} disabled={!paid} />
            <span>Confirmar o pagamento automaticamente pelo Mercado Pago<span className="dica block">{paid ? "Cada reserva ganha um Pix próprio e é confirmada sozinha. A chave abaixo deixa de ser usada." : "Disponível depois que a sua conta do Mercado Pago for ligada."}</span></span></label>
          <label className="col-span-2"><span className="label">Chave Pix</span><input className="field" name="pix_key" maxLength={100} defaultValue={p.pix_key} placeholder="CPF, telefone, e-mail ou chave aleatória" autoComplete="off" /></label>
          <label><span className="label">Valor do sinal (R$)</span><input className="field" type="number" inputMode="decimal" step="0.01" min={0} name="deposit" required defaultValue={(p.deposit_cents ?? 2000) / 100} /></label>
          <label><span className="label">Prazo para pagar (min)</span><input className="field" type="number" inputMode="numeric" min={10} max={1440} name="deposit_minutes" required defaultValue={p.deposit_minutes ?? 60} /></label>
        </div>
        <h2 className="mt-12">Regras de agendamento</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {num("min_notice_hours", "Antecedência mínima (horas)", "Tempo mínimo entre a reserva e o atendimento.")}
          {num("max_days_ahead", "Agenda aberta (dias)", "Até quando dá para marcar.")}
          {num("cancel_limit_hours", "Prazo para cancelar (horas antes)", "Depois disso, só falando com você.")}
          {num("max_open_per_phone", "Horários por telefone", "Máximo de reservas futuras por cliente.")}
          {num("slot_step_minutes", "Oferecer horários a cada (min)")}
          {num("min_gap_minutes", "Intervalo entre clientes (min)")}
          <label className="flex items-center gap-3 sm:col-span-2"><input type="checkbox" name="allow_multiple" defaultChecked={p.allow_multiple} />Permitir mais de um serviço principal por horário</label>
        </div>
        <h2 id="lembretes" className="mt-12 scroll-mt-6">Lembretes</h2>
        <p className="dica mt-1">Quantas horas antes lembrar a cliente, em até 3 avisos. Deixe em branco o que não quiser. Eles aparecem na tela Hoje para você enviar pelo WhatsApp e viram alarme na agenda de quem salvar o horário.</p>
        <div className="mt-4 grid grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => <label key={i}><span className="label">{i + 1}º aviso (horas)</span>
            <input className="field" type="number" inputMode="numeric" min={1} max={720} name="reminder" defaultValue={((p.reminder_hours ?? [24]) as number[])[i] ?? ""} /></label>)}
        </div>
        <h2 className="mt-12">Textos</h2>
        <div className="mt-4 space-y-4">
          <label className="block"><span className="label">Política de atendimento</span><textarea className="field" rows={4} name="policy_text" maxLength={2000} defaultValue={p.policy_text} /><span className="dica mt-1.5 block">A cliente aceita este texto antes de confirmar.</span></label>
          <label className="block"><span className="label">Política de privacidade</span><textarea className="field" rows={5} name="privacy_text" maxLength={8000} defaultValue={p.privacy_text} /><span className="dica mt-1.5 block">Em branco, o site usa um <Link className="link" href="/privacidade" target="_blank">texto padrão</Link>.</span></label>
        </div>
        <Submit className="btn mt-6 w-full sm:w-auto">Salvar ajustes</Submit>
      </form>

      {p.slug !== undefined && secretsReady() && (
        <details className="mt-10"><summary className="btn-2">Conta do Mercado Pago</summary>
          <form action={savePayment} className="card mt-3 space-y-4">
            <p className="dica">{paid ? "Já há uma conta ligada. Preencha só para trocar." : "Ligue a sua conta para o sinal ser confirmado sozinho."} O que você digitar não aparece de novo.</p>
            <label className="block"><span className="label">Access Token de produção</span><input className="field" type="password" name="token" maxLength={300} required={!paid} autoComplete="off" /></label>
            <label className="block"><span className="label">Assinatura secreta do webhook</span><input className="field" type="password" name="secret" maxLength={300} autoComplete="off" /></label>
            <p className="dica break-all">No Mercado Pago, cadastre o webhook <strong className="font-medium">{siteUrl()}/api/mercadopago</strong> no evento Order.</p>
            <Submit className="btn">Salvar conta</Submit>
          </form></details>
      )}

      <nav className="mt-12 divide-y divide-linha border-y border-linha" aria-label="Mais ajustes">
        {[["/admin/ajustes/equipe", "Equipe", "Quem atende, serviços e horários de cada uma"], ["/admin/ajustes/acessos", "Acessos e dados", "Quem entra no painel e cópia das suas informações"], ["/admin/ajustes/aparencia", "Cores e formato das fotos", "Várias opções, com prévia"], ["/admin/ajustes/seguranca", "Segurança", "Senha e verificação em duas etapas"], ["/admin/ajustes/atividade", "Atividade", "E-mails enviados e histórico de alterações"]].map(([href, t, d]) => (
          <Link key={href} href={href} className="flex min-h-16 items-center justify-between"><span><span className="font-medium">{t}</span><span className="dica block">{d}</span></span><ChevronRight className="size-4 text-taupe" aria-hidden /></Link>))}
      </nav>
    </>
  );
}
