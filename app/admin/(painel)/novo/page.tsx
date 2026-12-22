import { time, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { saveBooking } from "../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string; erro?: string }> }) {
  const { id, erro } = await searchParams;
  const { db, pid } = await requireAdmin();
  const [services, current] = await Promise.all([
    db.from("services").select("id, name, duration_minutes").eq("professional_id", pid).is("archived_at", null).order("position"),
    id ? db.from("appointments").select("starts_at, notes, contact_name, clients(phone), appointment_services(service_id)").eq("id", id).maybeSingle() : null,
  ]);
  const a = current?.data as unknown as {
    starts_at: string; notes: string; contact_name: string; clients: { phone: string }; appointment_services: { service_id: string }[];
  } | null | undefined;

  return (
    <main>
      <h1>{a ? "Alterar agendamento" : "Novo agendamento"}</h1>
      <p className="mt-1 text-sm">Encaixes fora do expediente são aceitos; sobrepor outro horário, não.</p>
      {erro && <p role="alert" className="erro mt-3">{erro}</p>}
      <form action={saveBooking} className="mt-4 grid grid-cols-2 gap-3">
        {a && <input type="hidden" name="id" value={id} />}
        <label className="col-span-2"><span className="label">Nome</span><input className="field" name="name" required defaultValue={a?.contact_name} /></label>
        <label className="col-span-2"><span className="label">Telefone com DDD</span><input className="field" name="phone" type="tel" required defaultValue={a?.clients.phone} readOnly={!!a} /></label>
        <fieldset className="col-span-2"><legend className="label">Serviços</legend>
          {services.data?.map((s) => (
            <label key={s.id} className="flex items-center gap-3 py-1">
              <input type="checkbox" className="size-5 accent-ameixa" name="ids" value={s.id}
                defaultChecked={a?.appointment_services.some((x) => x.service_id === s.id)} />
              {s.name} ({s.duration_minutes} min)
            </label>
          ))}
        </fieldset>
        <label><span className="label">Data</span><input className="field" type="date" name="date" required defaultValue={a ? ymd(new Date(a.starts_at)) : ymd()} /></label>
        <label><span className="label">Hora</span><input className="field" type="time" name="time" required defaultValue={a ? time(a.starts_at) : ""} /></label>
        <label className="col-span-2"><span className="label">Observações</span><textarea className="field" name="notes" maxLength={500} defaultValue={a?.notes} /></label>
        <button className="btn col-span-2">Salvar</button>
      </form>
    </main>
  );
}
