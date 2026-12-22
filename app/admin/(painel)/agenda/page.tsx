import Link from "next/link";
import AppointmentList, { APPT_COLUMNS, type Row } from "@/components/AppointmentList";
import { addDays, dayLabel, toIso, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { createBlock } from "../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ d?: string; v?: string; erro?: string }> }) {
  const q = await searchParams;
  const { db } = await requireAdmin();
  const d = /^\d{4}-\d\d-\d\d$/.test(q.d ?? "") ? q.d! : ymd();
  const view = q.v === "semana" || q.v === "mes" ? q.v : "dia";

  const monthStart = `${d.slice(0, 7)}-01`;
  const weekStart = addDays(d, -new Date(`${d}T12:00:00Z`).getUTCDay());
  const from = view === "mes" ? monthStart : view === "semana" ? weekStart : d;
  const to = view === "mes" ? `${addDays(monthStart, 32).slice(0, 7)}-01` : addDays(from, view === "semana" ? 7 : 1);
  const prev = view === "mes" ? addDays(monthStart, -1) : addDays(d, view === "semana" ? -7 : -1);
  const next = view === "mes" ? to : addDays(d, view === "semana" ? 7 : 1);

  const { data, error } = await db.from("appointments").select(APPT_COLUMNS).neq("status", "cancelled")
    .gte("starts_at", toIso(from, "00:00")).lt("starts_at", toIso(to, "00:00")).order("starts_at");
  if (error) throw new Error("Falha ao carregar a agenda");
  const rows = data as unknown as Row[];
  const href = (day: string, v = view) => `/admin/agenda?d=${day}&v=${v}`;

  return (
    <main>
      <h1>Agenda</h1>
      <div className="mt-3 flex gap-2">
        {[["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]].map(([v, l]) => <Link key={v} href={href(d, v)} className={v === view ? "btn" : "btn-2"}>{l}</Link>)}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <Link className="btn-2" href={href(prev)} aria-label="Anterior">‹</Link>
        <p className="font-semibold capitalize">{view === "mes" ? d.slice(0, 7).split("-").reverse().join("/") : view === "semana" ? `${dayLabel(from)} a ${dayLabel(addDays(to, -1))}` : dayLabel(d)}</p>
        <Link className="btn-2" href={href(next)} aria-label="Próximo">›</Link>
      </div>
      {q.erro && <p role="alert" className="erro mt-3">{q.erro}</p>}

      {view === "mes" ? (
        <div className="mt-4 grid grid-cols-7 gap-1 text-center text-sm">
          {["D", "S", "T", "Q", "Q", "S", "S"].map((w, i) => <span key={i} className="font-semibold">{w}</span>)}
          {Array.from({ length: new Date(`${monthStart}T12:00:00Z`).getUTCDay() }, (_, i) => <span key={`v${i}`} />)}
          {Array.from({ length: Number(addDays(to, -1).slice(8)) }, (_, i) => {
            const day = addDays(monthStart, i);
            const n = rows.filter((r) => r.kind === "booking" && ymd(new Date(r.starts_at)) === day).length;
            return <Link key={day} href={href(day, "dia")} className={`rounded-lg border py-2 ${n ? "border-rose bg-nude" : "border-nude bg-white"}`}>{i + 1}<span className="block text-xs">{n || " "}</span></Link>;
          })}
        </div>
      ) : <AppointmentList rows={rows} back={href(d)} showDay={view === "semana"} />}

      <details className="card mt-6">
        <summary className="cursor-pointer font-semibold">Bloquear horário</summary>
        <form action={createBlock} className="mt-3 grid grid-cols-2 gap-3">
          <label className="col-span-2"><span className="label">Data</span><input className="field" type="date" name="date" defaultValue={d} required /></label>
          <label><span className="label">De</span><input className="field" type="time" name="from" required /></label>
          <label><span className="label">Até</span><input className="field" type="time" name="to" required /></label>
          <label className="col-span-2"><span className="label">Motivo</span><input className="field" name="reason" maxLength={100} /></label>
          <button className="btn col-span-2">Bloquear</button>
        </form>
      </details>
    </main>
  );
}
