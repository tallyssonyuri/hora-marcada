import Link from "next/link";
import AppointmentList, { APPT_COLUMNS, type Row } from "@/components/AppointmentList";
import { addDays, money, toIso, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  const { db } = await requireAdmin();
  const today = ymd();
  const tomorrow = addDays(today, 1);
  const monthStart = `${today.slice(0, 7)}-01`;
  const nextMonth = `${addDays(monthStart, 32).slice(0, 7)}-01`;

  const [days, month] = await Promise.all([
    db.from("appointments").select(APPT_COLUMNS).neq("status", "cancelled")
      .gte("starts_at", toIso(today, "00:00")).lt("starts_at", toIso(addDays(today, 2), "00:00")).order("starts_at"),
    db.from("appointments").select("status, total_cents").eq("kind", "booking")
      .gte("starts_at", toIso(monthStart, "00:00")).lt("starts_at", toIso(nextMonth, "00:00")),
  ]);
  if (days.error || month.error) throw new Error("Falha ao carregar o painel");
  const rows = days.data as unknown as Row[];
  const todays = rows.filter((r) => ymd(new Date(r.starts_at)) === today);
  const count = (s: string) => month.data.filter((r) => r.status === s).length;
  const active = month.data.filter((r) => r.status === "confirmed" || r.status === "completed");

  const stats = [
    ["Hoje", todays.filter((r) => r.kind === "booking").length],
    ["No mês", active.length],
    ["Previsto no mês", money(active.reduce((n, r) => n + r.total_cents, 0))],
    ["Cancelados / faltas", `${count("cancelled")} / ${count("no_show")}`],
  ];
  return (
    <main>
      <h1>Hoje</h1>
      {erro && <p role="alert" className="erro mt-3">{erro}</p>}
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, value]) => <div key={label} className="card"><dt className="text-xs">{label}</dt><dd className="text-xl font-semibold">{value}</dd></div>)}
      </dl>
      <Link href="/admin/novo" className="btn mt-4 w-full">Novo agendamento</Link>
      <AppointmentList rows={todays} back="/admin" />
      <h2 className="mt-8">Lembretes de amanhã</h2>
      <AppointmentList rows={rows.filter((r) => ymd(new Date(r.starts_at)) === tomorrow)} back="/admin" />
    </main>
  );
}
