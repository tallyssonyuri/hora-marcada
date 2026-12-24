import BackLink from "@/components/BackLink";
import { time, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { team } from "@/lib/team";
import BookingForm from "./BookingForm";

export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string; cliente?: string; d?: string }> }) {
  const { id, cliente, d } = await searchParams;
  const { db, pid } = await requireAdmin();
  const [services, current, client] = await Promise.all([
    db.from("services").select("id, name, duration_minutes, price_cents, is_addon, archived_at").eq("professional_id", pid).order("position").order("name"),
    id ? db.from("appointments").select("staff_id, starts_at, notes, contact_name, contact_email, clients(phone), appointment_services(service_id)").eq("id", id).eq("status", "confirmed").maybeSingle() : null,
    cliente ? db.from("clients").select("name, phone, email").eq("id", cliente).maybeSingle() : null,
  ]);
  const a = current?.data as unknown as {
    staff_id: string; starts_at: string; notes: string; contact_name: string; contact_email: string; clients: { phone: string }; appointment_services: { service_id: string }[];
  } | null | undefined;
  if (id && !a) return <><BackLink href="/admin/agenda" label="Agenda" /><h1>Horário não encontrado</h1><p className="dica mt-2">Só é possível alterar horários confirmados.</p></>;
  const ids = a?.appointment_services.map((x) => x.service_id) ?? [];
  const c = client?.data;
  const day = a ? ymd(new Date(a.starts_at)) : /^\d{4}-\d\d-\d\d$/.test(d ?? "") ? d! : "";
  // Volta para a tela de onde o botão "Novo horário" ou "Alterar" costuma ser aberto.
  const back = c ? { href: `/admin/clientes/${cliente}`, label: c.name } : day ? { href: `/admin/agenda?d=${day}&v=dia`, label: "Agenda" } : { href: "/admin", label: "Hoje" };
  const people = (await team(db, pid)).filter((s) => s.active);
  return (
    <div className="max-w-xl">
      <BackLink {...back} />
      <h1>{a ? "Alterar horário" : "Novo horário"}</h1>
      <BookingForm team={people.map(({ id, name }) => ({ id, name }))} id={a ? id : undefined} services={(services.data ?? []).filter((s) => !s.archived_at || ids.includes(s.id))} initial={{
        name: a?.contact_name ?? c?.name ?? "", phone: a?.clients.phone ?? c?.phone ?? "", email: a?.contact_email ?? c?.email ?? "", notes: a?.notes ?? "",
        date: a ? ymd(new Date(a.starts_at)) : /^\d{4}-\d\d-\d\d$/.test(d ?? "") ? d! : ymd(), time: a ? time(a.starts_at) : "", ids, staff: a?.staff_id ?? "",
      }} />
    </div>
  );
}
