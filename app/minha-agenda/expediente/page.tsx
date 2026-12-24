import { X } from "lucide-react";
import Flash from "@/components/Flash";
import Submit from "@/components/Submit";
import { brDate } from "@/lib/format";
import { requireStaff } from "@/lib/staff-session";
import { addMyDayOff, addMyPeriod, removeMine } from "../actions";

const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function Remove({ id, table, label }: { id: string; table: string; label: string }) {
  return (
    <form action={removeMine}><input type="hidden" name="id" value={id} /><input type="hidden" name="table" value={table} />
      <button className="grid size-11 place-items-center rounded-full text-taupe hover:bg-creme hover:text-perigo" aria-label={label}><X className="size-4" /></button></form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, me } = await requireStaff("hours");
  const [hours, off] = await Promise.all([
    db.from("working_hours").select("id, weekday, starts, ends").eq("staff_id", me.id).order("weekday").order("starts"),
    db.from("schedule_exceptions").select("id, start_date, end_date, reason").eq("staff_id", me.id).order("start_date"),
  ]);
  if (hours.error || off.error) throw new Error("Falha ao carregar o expediente");
  return (
    <>
      <h1>Expediente</h1>
      <Flash {...q} />
      <section className="card mt-5">
        <h2>Seus horários</h2>
        <p className="dica mt-2">{hours.data.length ? "Valem no lugar do expediente do salão. Dias sem horário aqui ficam fechados para você." : "Sem horário próprio, você segue o expediente do salão. Ao adicionar o primeiro, só os seus passam a valer."}</p>
        {hours.data.length > 0 && (
          <ul className="mt-3 divide-y divide-linha border-y border-linha">
            {hours.data.map((h) => <li key={h.id} className="flex items-center justify-between gap-3 py-1"><span className="tabular-nums">{DAYS[h.weekday]}, {h.starts.slice(0, 5)} às {h.ends.slice(0, 5)}</span><Remove id={h.id} table="working_hours" label={`Remover ${DAYS[h.weekday]}`} /></li>)}
          </ul>
        )}
        <form action={addMyPeriod} className="mt-4 grid grid-cols-2 gap-3">
          <label className="col-span-2"><span className="label">Dia</span><select className="field" name="weekday" defaultValue={1}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
          <label><span className="label">Das</span><input className="field" type="time" name="starts" required /></label>
          <label><span className="label">Até</span><input className="field" type="time" name="ends" required /></label>
          <Submit className="btn col-span-2" busy="…">Adicionar horário</Submit>
        </form>
      </section>
      <section className="card mt-5">
        <h2>Folgas</h2>
        {off.data.length > 0 && (
          <ul className="mt-3 divide-y divide-linha border-y border-linha">
            {off.data.map((o) => <li key={o.id} className="flex items-center justify-between gap-3 py-1"><span>{brDate(o.start_date)}{o.end_date !== o.start_date && ` a ${brDate(o.end_date)}`}<span className="dica block">{o.reason}</span></span><Remove id={o.id} table="schedule_exceptions" label="Remover folga" /></li>)}
          </ul>
        )}
        <p className="dica mt-2">Horários já marcados nesses dias continuam na agenda: avise as clientes.</p>
        <form action={addMyDayOff} className="mt-4 grid grid-cols-2 gap-3">
          <label><span className="label">De</span><input className="field" type="date" name="start_date" required /></label>
          <label><span className="label">Até</span><input className="field" type="date" name="end_date" required /></label>
          <label className="col-span-2"><span className="label">Motivo</span><input className="field" name="reason" maxLength={100} /></label>
          <Submit className="btn col-span-2" busy="…">Adicionar folga</Submit>
        </form>
      </section>
    </>
  );
}
