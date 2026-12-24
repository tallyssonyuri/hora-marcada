import BackLink from "@/components/BackLink";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import AppointmentList, { APPT_COLUMNS, type Row } from "@/components/AppointmentList";
import Flash from "@/components/Flash";
import StaffFilter from "@/components/StaffFilter";
import { team } from "@/lib/team";
import Submit from "@/components/Submit";
import { addDays, dayFull, dayLabel, monthLabel, monthStart, nextMonth, toIso, weekday, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { createBlock } from "../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ d?: string; v?: string; erro?: string; p?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const people = (await team(db, pid)).filter((s) => s.active);
  const who = people.some((s) => s.id === q.p) ? q.p! : "";
  const today = ymd();
  const d = /^\d{4}-\d\d-\d\d$/.test(q.d ?? "") && !Number.isNaN(Date.parse(q.d!)) ? q.d! : today;
  const view = q.v === "semana" || q.v === "mes" ? q.v : "dia";
  const from = view === "mes" ? monthStart(d) : view === "semana" ? addDays(d, -weekday(d)) : d;
  const to = view === "mes" ? nextMonth(d) : addDays(from, view === "semana" ? 7 : 1);
  const prev = view === "mes" ? monthStart(addDays(from, -1)) : addDays(d, view === "semana" ? -7 : -1);
  const next = view === "mes" ? to : addDays(d, view === "semana" ? 7 : 1);

  const { data, error } = await db.from("appointments").select(APPT_COLUMNS).neq("status", "cancelled")
    .gte("starts_at", toIso(from, "00:00")).lt("starts_at", toIso(to, "00:00")).order("starts_at");
  if (error) throw new Error("Falha ao carregar a agenda");
  const rows = (data as unknown as Row[]).filter((r) => !who || r.staff_id === who);
  const on = (day: string) => rows.filter((r) => ymd(new Date(r.starts_at)) === day);
  const href = (day: string, v = view, p = who) => `/admin/agenda?d=${day}&v=${v}${p ? `&p=${p}` : ""}`;
  const arrow = "grid size-11 place-items-center rounded-full hover:bg-creme";

  return (
    <>
      {view === "dia" && d !== today && <BackLink href={href(d, "mes")} label="o mês" />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Agenda</h1>
        <div className="flex rounded-full border border-areia bg-white p-1">
          {[["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]].map(([v, l]) => <Link key={v} href={href(d, v)} aria-current={v === view ? "true" : undefined} className={`flex min-h-9 items-center rounded-full px-4 text-sm ${v === view ? "bg-tinta font-medium text-white" : "text-taupe hover:text-tinta"}`}>{l}</Link>)}
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between border-y border-linha py-1">
        <Link className={arrow} href={href(prev)} aria-label="Anterior"><ChevronLeft className="size-5" /></Link>
        <div className="text-center"><p className="font-medium first-letter:uppercase">{view === "mes" ? monthLabel(d) : view === "semana" ? `${dayLabel(from)} a ${dayLabel(addDays(to, -1))}` : dayFull(d)}</p>
          {(today < from || today >= to) && <Link className="link text-sm" href={href(today)}>Ir para hoje</Link>}</div>
        <Link className={arrow} href={href(next)} aria-label="Próximo"><ChevronRight className="size-5" /></Link>
      </div>
      <Flash erro={q.erro} />
      <StaffFilter team={people} current={who} href={(id) => href(d, view, id)} />

      {view === "mes" ? (
        <div className="mt-5 grid grid-cols-7 gap-1.5 text-center text-sm">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((w) => <span key={w} className="dica pb-1 text-xs!">{w}</span>)}
          {Array.from({ length: weekday(from) }, (_, i) => <span key={`v${i}`} />)}
          {Array.from({ length: Number(addDays(to, -1).slice(8)) }, (_, i) => {
            const day = addDays(from, i), n = on(day).filter((r) => r.kind === "booking").length;
            return <Link key={day} href={href(day, "dia")} aria-label={`${dayFull(day)}: ${n} ${n === 1 ? "horário" : "horários"}`} className={`flex min-h-14 flex-col items-center justify-center rounded-xl border transition hover:border-tinta sm:min-h-18 ${day === today ? "border-tinta" : "border-linha"} ${n ? "bg-creme" : "bg-white"}`}>
              <span className={n ? "font-medium" : "text-taupe"}>{i + 1}</span><span className="text-xs text-taupe">{n || "\u00a0"}</span></Link>;
          })}
        </div>
      ) : view === "semana" ? (
        <div className="mt-6 space-y-8">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => (
            <section key={day}>
              <h2 className="font-sans! text-base! font-medium"><Link className="inline-block first-letter:uppercase hover:underline hover:decoration-areia hover:underline-offset-4" href={href(day, "dia")}>{dayFull(day)}</Link>{day === today && <span className="dica font-normal"> · hoje</span>}</h2>
              {on(day).length ? <AppointmentList rows={on(day)} back={href(d)} /> : <p className="dica mt-1">Livre</p>}
            </section>
          ))}
        </div>
      ) : <div className="mt-5"><AppointmentList rows={rows} back={href(d)} empty="Nenhum horário neste dia." /></div>}

      <div className="mt-8 flex flex-wrap items-start gap-3">
        <Link className="btn" href={`/admin/novo?d=${d}`}><Plus className="size-4" aria-hidden />Novo horário</Link>
        <details className="open:w-full"><summary className="btn-2">Bloquear horário</summary>
          <form action={createBlock} className="card mt-3 grid grid-cols-2 gap-4">
            <label className="col-span-2"><span className="label">Data</span><input className="field" type="date" name="date" defaultValue={d} required /></label>
            <label><span className="label">De</span><input className="field" type="time" name="from" required /></label>
            <label><span className="label">Até</span><input className="field" type="time" name="to" required /></label>
            {people.length > 1 && <label className="col-span-2"><span className="label">Quem</span><select className="field" name="staff" defaultValue={who}><option value="">Toda a equipe</option>{people.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            <label className="col-span-2"><span className="label">Motivo</span><input className="field" name="reason" maxLength={100} placeholder="Só você vê" /></label>
            <Submit className="btn col-span-2" busy="Bloqueando…">Bloquear</Submit>
          </form>
        </details>
      </div>
    </>
  );
}
