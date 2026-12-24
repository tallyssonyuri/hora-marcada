import { MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import AppointmentList, { APPT_COLUMNS, type Row } from "@/components/AppointmentList";
import Flash from "@/components/Flash";
import StaffFilter from "@/components/StaffFilter";
import { team } from "@/lib/team";
import Submit from "@/components/Submit";
import { addDays, dayFull, duration, money, monthStart, nextMonth, time, toIso, whatsapp, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { dueReminder } from "@/lib/reminders";
import { blockRest, markReminder } from "../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string; p?: string }> }) {
  const { erro, ok, p: who = "" } = await searchParams;
  const { db, pid } = await requireAdmin();
  const today = ymd(), tomorrow = addDays(today, 1), month0 = monthStart(today);

  const [days, month, pro, waiting, late] = await Promise.all([
    db.from("appointments").select(APPT_COLUMNS).neq("status", "cancelled")
      .gte("starts_at", toIso(today, "00:00")).lt("starts_at", toIso(addDays(today, 2), "00:00")).order("starts_at"),
    db.from("appointments").select("status, total_cents").eq("kind", "booking")
      .gte("starts_at", toIso(month0, "00:00")).lt("starts_at", toIso(nextMonth(today), "00:00")),
    db.from("professionals").select("*").eq("id", pid).single(),
    db.from("appointments").select(APPT_COLUMNS).eq("status", "confirmed").not("deposit_due", "is", null).order("starts_at"),
    db.from("appointments").select(APPT_COLUMNS).eq("cancelled_by", "system").not("deposit_paid_at", "is", null).gte("starts_at", toIso(today, "00:00")).order("starts_at"),
  ]);
  if (days.error || month.error || pro.error || waiting.error || late.error) throw new Error("Falha ao carregar o painel");
  const people = (await team(db, pid)).filter((s) => s.active);
  const rows = (days.data as unknown as Row[]).filter((r) => !who || r.staff_id === who);
  const on = (d: string) => rows.filter((r) => ymd(new Date(r.starts_at)) === d);
  const todays = on(today), booked = todays.filter((r) => r.kind === "booking");
  // Fora do Promise.all: sem a migração 0009 só esta parte fica indisponível.
  const [config, upcoming] = await Promise.all([
    db.from("professionals").select("reminder_hours").eq("id", pid).single(),
    db.from("appointments").select("id, starts_at, created_at, reminded, contact_name, staff_id, clients(phone), appointment_services(name)")
      .eq("kind", "booking").eq("status", "confirmed").is("deposit_due", null)
      .gte("starts_at", new Date().toISOString()).lt("starts_at", toIso(addDays(today, 32), "00:00")).order("starts_at").limit(500),
  ]);
  type Upcoming = { id: string; starts_at: string; created_at: string; reminded: number[]; contact_name: string; staff_id: string; clients: { phone: string } | null; appointment_services: { name: string }[] };
  const hours = (config.data?.reminder_hours ?? []) as number[];
  const reminders = ((upcoming.data ?? []) as unknown as Upcoming[])
    .flatMap((a) => { const r = dueReminder(a, hours); return r ? [{ ...a, due: r }] : []; });
  const dayName = (iso: string) => { const d = ymd(new Date(iso)); return d === today ? "hoje" : d === tomorrow ? `amanhã, ${dayFull(d)}` : dayFull(d); };
  const count = (s: string) => month.data.filter((r) => r.status === s).length;
  const active = month.data.filter((r) => r.status === "confirmed" || r.status === "completed");
  // Os de hoje já aparecem na lista do dia, com o mesmo botão.
  const later = (waiting.data as unknown as Row[]).filter((r) => ymd(new Date(r.starts_at)) !== today);
  const left = booked.filter((r) => r.status === "confirmed").length;

  const [ownServices, ownHours] = await Promise.all([
    db.from("services").select("id", { count: "exact", head: true }).eq("professional_id", pid).is("archived_at", null),
    db.from("working_hours").select("id", { count: "exact", head: true }).eq("professional_id", pid),
  ]);
  const { data: billingLate } = await db.rpc("my_billing_late");
  const setup: [boolean, string, string][] = [
    [pro.data.name !== "Studio Exemplo", "Troque os dados de exemplo do salão", "/admin/ajustes#salao"],
    [!!pro.data.phone, "Informe o seu WhatsApp", "/admin/ajustes#salao"],
    [!!pro.data.address, "Informe o endereço", "/admin/ajustes#salao"],
    [ownServices.count !== 0, "Cadastre os seus serviços", "/admin/servicos"],
    [ownHours.count !== 0, "Defina o expediente", "/admin/ajustes"],
    [!!pro.data.policy_text, "Escreva a política de atendimento", "/admin/ajustes#salao"],
    [!!(pro.data.logo_url || pro.data.photo_url) || pro.data.logo_url === undefined, "Coloque o logo ou uma foto na página inicial", "/admin/ajustes/pagina"],
    [!!pro.data.notify_email, "Informe o e-mail que recebe os avisos", "/admin/ajustes#salao"],
  ];
  const missing = setup.filter(([done]) => !done);
  const stats = [["Atendimentos no mês", active.length], ["Previsto no mês", money(active.reduce((n, r) => n + r.total_cents, 0))], ["Cancelados e faltas", `${count("cancelled")} e ${count("no_show")}`]];
  return (
    <>
      <p className="dica first-letter:uppercase">{dayFull(today)}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>{left === 0 ? (booked.length ? "Tudo atendido hoje" : "Dia livre") : left === 1 ? "1 cliente hoje" : `${left} clientes hoje`}</h1>
        <Link href="/admin/novo" className="btn"><Plus className="size-4" aria-hidden />Novo horário</Link>
      </div>
      <Flash erro={erro} ok={ok} />
      <StaffFilter team={people} current={who} href={(id) => (id ? `/admin?p=${id}` : "/admin")} />
      {billingLate === true && <p role="status" className="erro mt-5">A mensalidade da plataforma está em aberto. Regularize para não ter os agendamentos pausados. Os seus dados continuam disponíveis em Ajustes &gt; Acessos e dados.</p>}
      {missing.length > 0 && (
        <section className="mt-5 rounded-2xl bg-creme px-5 py-3 text-sm">
          <h2 className="sr-only">Primeiros passos</h2>
          <p className="dica pt-1">Falta para o seu site ficar pronto:</p>
          <ul>{missing.map(([, label, href]) => <li key={label}><Link className="link flex min-h-10 items-center" href={href}>{label}</Link></li>)}</ul>
        </section>
      )}
      {late.data.length > 0 && (
        <section className="mt-6"><h2>Pagamentos a resolver</h2><AppointmentList rows={late.data as unknown as Row[]} back="/admin" showDay /></section>
      )}
      {later.length > 0 && (
        <section className="mt-6">
          <h2>Aguardando sinal</h2>
          <AppointmentList rows={later} back="/admin" showDay />
          <h2 className="mt-8">Hoje</h2>
        </section>
      )}
      <div className="mt-5"><AppointmentList rows={todays} back="/admin" empty="Ninguém marcado para hoje." /></div>
      <details className="mt-3">
        <summary className="btn-2">Bloquear o resto do dia</summary>
        <form action={blockRest} className="card mt-3"><p className="mb-3 text-sm">Ninguém mais conseguirá marcar para hoje. Quem já está na agenda continua.</p><Submit busy="Bloqueando…">Bloquear agora</Submit></form>
      </details>

      <section className="mt-12">
        <h2>Lembretes para enviar</h2>
        {config.error || upcoming.error ? <p className="dica mt-2">Para usar os lembretes, falta rodar a atualização 0009 no banco.</p>
          : reminders.length === 0 ? (
            <p className="dica mt-2">{hours.length ? "Nenhum lembrete para hoje." : "Os lembretes estão desligados."} <Link className="link" href="/admin/ajustes#lembretes">Configurar lembretes</Link></p>
          ) : (<>
            <p className="dica mt-1">A mensagem abre pronta no seu WhatsApp. Depois de enviar, toque em "Já enviei".</p>
            <ul className="mt-3 divide-y divide-linha">
              {reminders.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <p><span className="font-medium">{a.contact_name}</span><span className="dica block">{dayName(a.starts_at)}, {time(a.starts_at)} · {a.appointment_services.map((s) => s.name).join(", ")}</span>
                    <span className="dica block">Lembrete de {duration(a.due.hours * 60)} antes{a.due.at > Date.now() && ` · enviar a partir de ${time(new Date(a.due.at).toISOString())}`}</span></p>
                  <div className="flex gap-2">
                    {a.clients && <a className="btn-2" target="_blank" rel="noreferrer"
                      href={whatsapp(a.clients.phone, `Olá, ${a.contact_name}! Passando para lembrar do seu horário ${dayName(a.starts_at)}, às ${time(a.starts_at)}${people.length > 1 ? `, com ${people.find((s) => s.id === a.staff_id)?.name}` : ""}${pro.data.address ? `, em ${pro.data.address}` : ""}. Posso confirmar?`)}><MessageCircle className="size-4" aria-hidden />Lembrar</a>}
                    <form action={markReminder}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="hours" value={a.due.hours} />
                      <Submit className="btn-2" busy="Um momento…">Já enviei</Submit></form>
                  </div>
                </li>
              ))}
            </ul></>)}
      </section>

      <dl className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-linha bg-linha sm:grid-cols-3">
        {stats.map(([label, value]) => <div key={label} className="flex items-baseline justify-between bg-white p-4 sm:block"><dt className="dica">{label}</dt><dd className="text-lg font-medium tabular-nums sm:mt-1 sm:text-2xl">{value}</dd></div>)}
      </dl>
      <p className="mt-3 text-sm"><Link className="link inline-flex min-h-10 items-center" href="/admin/resumo">Ver resumo da semana e do mês</Link></p>
    </>
  );
}
