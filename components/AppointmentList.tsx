import Link from "next/link";
import { setStatus } from "@/app/admin/actions";
import { STATUS, dayLabel, money, time, whatsapp, ymd } from "@/lib/format";
import LinkButton from "./LinkButton";

export const APPT_COLUMNS = "id, kind, starts_at, ends_at, status, notes, total_cents, contact_name, client_id, clients(phone), appointment_services(name)";
export type Row = {
  id: string; kind: string; starts_at: string; ends_at: string; status: string; notes: string;
  total_cents: number; contact_name: string; client_id: string | null;
  clients: { phone: string } | null; appointment_services: { name: string }[];
};

export default function AppointmentList({ rows, back, showDay }: { rows: Row[]; back: string; showDay?: boolean }) {
  if (rows.length === 0) return <p className="py-3 text-sm">Nenhum horário.</p>;
  const action = (id: string, status: string, label: string) => (
    <form action={setStatus}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} />
      <input type="hidden" name="back" value={back} /><button className="btn-2">{label}</button>
    </form>
  );
  return (
    <ul className="mt-3 space-y-3">
      {rows.map((a) => {
        const services = a.appointment_services.map((s) => s.name).join(", ");
        const open = a.status === "confirmed";
        return (
          <li key={a.id} className={`card ${a.status === "cancelled" ? "opacity-50" : ""}`}>
            <p className="font-semibold">
              {showDay && <span className="capitalize">{dayLabel(ymd(new Date(a.starts_at)))} · </span>}
              {time(a.starts_at)}–{time(a.ends_at)} · {a.kind === "block" ? "Bloqueio" : a.contact_name}
            </p>
            <p className="text-sm">{a.kind === "block" ? a.notes : `${services} · ${money(a.total_cents)} · ${STATUS[a.status]}`}</p>
            {a.kind === "booking" && a.notes && <p className="text-sm">Obs.: {a.notes}</p>}
            {open && (
              <div className="mt-3 flex flex-wrap gap-2">
                {a.kind === "block" ? action(a.id, "cancelled", "Liberar horário") : (<>
                  {action(a.id, "completed", "Concluir")}
                  {action(a.id, "no_show", "Falta")}
                  <Link className="btn-2" href={`/admin/novo?id=${a.id}`}>Alterar</Link>
                  <details><summary className="btn-2 cursor-pointer">Cancelar…</summary>
                    <div className="mt-2">{action(a.id, "cancelled", "Confirmar cancelamento")}</div></details>
                  {a.clients && <a className="btn-2" target="_blank" rel="noreferrer"
                    href={whatsapp(a.clients.phone, `Olá, ${a.contact_name}! Lembrete do seu horário: ${dayLabel(ymd(new Date(a.starts_at)))} às ${time(a.starts_at)}.`)}>WhatsApp</a>}
                  <LinkButton id={a.id} />
                </>)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
