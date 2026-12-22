import { ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { addException, addPeriod, remove, saveSettings } from "../../actions";

const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const br = (d: string) => d.split("-").reverse().join("/");

function Remove({ id, table }: { id: string; table: string }) {
  return (
    <form action={remove} className="inline">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="table" value={table} />
      <button className="ml-2 underline">remover</button>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const [pro, hours, exceptions] = await Promise.all([
    db.from("professionals").select("*").eq("id", pid).single(),
    db.from("working_hours").select("*").eq("professional_id", pid).order("weekday").order("starts"),
    db.from("schedule_exceptions").select("*").eq("professional_id", pid).gte("end_date", ymd()).order("start_date"),
  ]);
  const p = pro.data!;
  const num = (name: string, label: string) => (
    <label><span className="label">{label}</span><input className="field" type="number" min={0} name={name} defaultValue={p[name]} required /></label>
  );
  return (
    <main>
      <h1>Ajustes</h1>
      {q.erro && <p role="alert" className="erro mt-3">{q.erro}</p>}
      {q.ok && <p className="card mt-3 text-sm">Salvo.</p>}

      <h2 className="mt-6">Expediente</h2>
      <p className="text-sm">O intervalo entre dois períodos é o almoço. Mudanças não cancelam horários já marcados.</p>
      <ul className="card mt-3 space-y-1 text-sm">
        {DAYS.map((d, i) => {
          const list = hours.data?.filter((h) => h.weekday === i) ?? [];
          return <li key={d}><strong>{d}:</strong> {list.length === 0 ? "fechado" : list.map((h) => <span key={h.id} className="mr-3 whitespace-nowrap">{h.starts.slice(0, 5)}–{h.ends.slice(0, 5)}<Remove id={h.id} table="working_hours" /></span>)}</li>;
        })}
      </ul>
      <form action={addPeriod} className="mt-3 grid grid-cols-3 gap-2">
        <select className="field col-span-3" name="weekday">{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
        <input className="field" type="time" name="starts" required aria-label="Início" />
        <input className="field" type="time" name="ends" required aria-label="Fim" />
        <button className="btn">Adicionar</button>
      </form>

      <h2 className="mt-8">Folgas, férias e datas especiais</h2>
      <ul className="mt-2 space-y-1 text-sm">
        {exceptions.data?.map((e) => (
          <li key={e.id}>{br(e.start_date)} a {br(e.end_date)} · {e.kind === "closed" ? "fechado" : `${e.starts.slice(0, 5)}–${e.ends.slice(0, 5)}`} {e.reason}<Remove id={e.id} table="schedule_exceptions" /></li>
        ))}
      </ul>
      <form action={addException} className="card mt-3 grid grid-cols-2 gap-3">
        <label><span className="label">De</span><input className="field" type="date" name="start_date" required /></label>
        <label><span className="label">Até</span><input className="field" type="date" name="end_date" required /></label>
        <label className="col-span-2"><span className="label">Tipo</span><select className="field" name="kind"><option value="closed">Fechado</option><option value="special">Horário especial</option></select></label>
        <label><span className="label">Abre (especial)</span><input className="field" type="time" name="starts" /></label>
        <label><span className="label">Fecha (especial)</span><input className="field" type="time" name="ends" /></label>
        <label className="col-span-2"><span className="label">Motivo</span><input className="field" name="reason" /></label>
        <button className="btn col-span-2">Adicionar</button>
        <p className="col-span-2 text-xs">Confira na agenda se já há clientes nessas datas: elas não são canceladas automaticamente.</p>
      </form>

      <h2 className="mt-8">Salão e regras</h2>
      <form action={saveSettings} className="mt-3 grid grid-cols-2 gap-3">
        <label className="col-span-2"><span className="label">Nome</span><input className="field" name="name" defaultValue={p.name} required /></label>
        <label className="col-span-2"><span className="label">WhatsApp (só números, com 55 e DDD)</span><input className="field" name="phone" inputMode="numeric" defaultValue={p.phone} required /></label>
        <label className="col-span-2"><span className="label">Endereço</span><input className="field" name="address" defaultValue={p.address} /></label>
        <label className="col-span-2"><span className="label">Política de atendimento</span><textarea className="field" rows={4} name="policy_text" defaultValue={p.policy_text} /></label>
        {num("slot_step_minutes", "Oferecer horários a cada (min)")}
        {num("min_gap_minutes", "Intervalo mínimo (min)")}
        {num("min_notice_hours", "Antecedência mínima (h)")}
        {num("max_days_ahead", "Agenda aberta (dias)")}
        {num("cancel_limit_hours", "Cancelar até (h antes)")}
        {num("max_open_per_phone", "Reservas por telefone")}
        <label className="col-span-2 flex items-center gap-2"><input type="checkbox" name="allow_multiple" defaultChecked={p.allow_multiple} />Permitir mais de um serviço principal</label>
        <button className="btn col-span-2">Salvar</button>
      </form>
    </main>
  );
}
