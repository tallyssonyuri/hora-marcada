import { ymd } from "./format";

export type ReportRow = {
  status: string; starts_at: string; ends_at: string; total_cents: number; client_id: string | null;
  appointment_services: { name: string; price_cents: number }[];
};

/**
 * Soma um período. `rows` são só atendimentos (sem bloqueios) e `days` os dias do período, em ordem.
 * Faturamento "recebido" é o que foi marcado como concluído; "a receber" é o que ainda vai acontecer.
 * Horário que já passou e continua "confirmado" fica à parte, porque não se sabe se aconteceu.
 */
export function summarize(rows: ReportRow[], days: string[], now = new Date()) {
  const perDay = new Map(days.map((day) => [day, { day, done: 0, ahead: 0, count: 0 }]));
  const services = new Map<string, { name: string; count: number; cents: number }>();
  const clients = new Set<string>();
  const total = { done: 0, doneCents: 0, ahead: 0, aheadCents: 0, unmarked: 0, unmarkedCents: 0, cancelled: 0, noShow: 0, lostCents: 0 };

  for (const r of rows) {
    const day = perDay.get(ymd(new Date(r.starts_at)));
    if (!day) continue;
    if (r.status === "cancelled") { total.cancelled++; continue; }
    if (r.status === "no_show") { total.noShow++; total.lostCents += r.total_cents; continue; }
    if (r.status === "confirmed" && new Date(r.ends_at) <= now) { total.unmarked++; total.unmarkedCents += r.total_cents; continue; }

    if (r.status === "completed") { total.done++; total.doneCents += r.total_cents; day.done += r.total_cents; }
    else { total.ahead++; total.aheadCents += r.total_cents; day.ahead += r.total_cents; }
    day.count++;
    if (r.client_id) clients.add(r.client_id);
    for (const s of r.appointment_services) {
      const item = services.get(s.name) ?? { name: s.name, count: 0, cents: 0 };
      item.count++;
      item.cents += s.price_cents;
      services.set(s.name, item);
    }
  }

  return {
    ...total,
    clients: clients.size,
    averageCents: total.done ? Math.round(total.doneCents / total.done) : 0,
    days: [...perDay.values()],
    services: [...services.values()].sort((a, b) => b.cents - a.cents || b.count - a.count || a.name.localeCompare(b.name)),
  };
}
