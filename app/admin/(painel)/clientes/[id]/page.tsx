import { notFound } from "next/navigation";
import AppointmentList, { APPT_COLUMNS, type Row } from "@/components/AppointmentList";
import { requireAdmin } from "@/lib/supabase-server";
import { saveClient } from "../../../actions";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db } = await requireAdmin();
  const { data: c } = await db.from("clients").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data } = await db.from("appointments").select(APPT_COLUMNS).eq("client_id", id).order("starts_at", { ascending: false }).limit(50);
  return (
    <main>
      <h1>{c.name}</h1>
      <p className="text-sm">{c.phone}</p>
      <form action={saveClient} className="card mt-4 space-y-3">
        <input type="hidden" name="id" value={c.id} />
        <label className="block"><span className="label">Nome</span><input className="field" name="name" defaultValue={c.name} required /></label>
        <label className="block"><span className="label">Anotações internas</span><textarea className="field" rows={3} name="internal_notes" defaultValue={c.internal_notes} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" name="blocked" defaultChecked={c.blocked} />Bloquear agendamento online</label>
        <button className="btn">Salvar</button>
      </form>
      <h2 className="mt-6">Histórico</h2>
      <AppointmentList rows={(data ?? []) as unknown as Row[]} back={`/admin/clientes/${c.id}`} showDay />
    </main>
  );
}
