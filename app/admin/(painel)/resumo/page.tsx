import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { addDays, dayFull, dayLabel, money, monthLabel, monthStart, nextMonth, toIso, weekday, ymd } from "@/lib/format";
import StaffFilter from "@/components/StaffFilter";
import { team } from "@/lib/team";
import { summarize, type ReportRow } from "@/lib/report";
import { requireAdmin } from "@/lib/supabase-server";

const span = (from: string, to: string) => {
  const days: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  return days;
};
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function Page({ searchParams }: { searchParams: Promise<{ d?: string; v?: string; p?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const people = await team(db, pid); // quem saiu continua nos números antigos
  const who = people.some((s) => s.id === q.p) ? q.p! : "";
  const today = ymd();
  const d = /^\d{4}-\d\d-\d\d$/.test(q.d ?? "") && !Number.isNaN(Date.parse(q.d!)) ? q.d! : today;
  const week = q.v === "semana";
  const from = week ? addDays(d, -weekday(d)) : monthStart(d);
  const to = week ? addDays(from, 7) : nextMonth(from);
  const prevFrom = week ? addDays(from, -7) : monthStart(addDays(from, -1));

  const { data, error } = await db.from("appointments")
    .select("staff_id, status, starts_at, ends_at, total_cents, client_id, appointment_services(name, price_cents)")
    .eq("kind", "booking").gte("starts_at", toIso(prevFrom, "00:00")).lt("starts_at", toIso(to, "00:00")).order("starts_at");
  if (error) throw new Error("Falha ao carregar o resumo");
  const rows = (data as unknown as (ReportRow & { staff_id: string })[]).filter((r) => !who || r.staff_id === who);
  const now = new Date();
  const r = summarize(rows, span(from, to), now), before = summarize(rows, span(prevFrom, from), now);

  const title = week ? `${dayLabel(from)} a ${dayLabel(addDays(to, -1))}` : monthLabel(from);
  const href = (day: string, v = week ? "semana" : "mes", p = who) => `/admin/resumo?v=${v}&d=${day}${p ? `&p=${p}` : ""}`;
  const arrow = "grid size-11 place-items-center rounded-full hover:bg-creme";
  const max = Math.max(...r.days.map((x) => x.done + x.ahead));
  const topService = r.services[0]?.cents || 1;
  const stats = [
    ["Atendimentos feitos", r.done, r.ahead ? `${r.ahead} ainda por fazer` : `${count(r.clients, "cliente", "clientes")} no período`],
    ["Ticket médio", money(r.averageCents), "por atendimento feito"],
    ["A receber", money(r.aheadCents), count(r.ahead, "horário marcado", "horários marcados")],
    ["Faltas e cancelamentos", `${r.noShow} e ${r.cancelled}`, r.lostCents ? `${money(r.lostCents)} perdidos em faltas` : "nada perdido em faltas"],
  ] as const;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Resumo</h1>
        <div className="flex rounded-full border border-areia bg-white p-1">
          {[["semana", "Semana"], ["mes", "Mês"]].map(([v, l]) => {
            const on = (v === "semana") === week;
            return <Link key={v} href={href(d, v)} aria-current={on ? "true" : undefined} className={`flex min-h-9 items-center rounded-full px-4 text-sm ${on ? "bg-tinta font-medium text-white" : "text-taupe hover:text-tinta"}`}>{l}</Link>;
          })}
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between border-y border-linha py-1">
        <Link className={arrow} href={href(prevFrom)} aria-label={week ? "Semana anterior" : "Mês anterior"}><ChevronLeft className="size-5" /></Link>
        <div className="text-center"><p className="font-medium first-letter:uppercase">{title}</p>
          {(today < from || today >= to) && <Link className="link text-sm" href={href(today)}>Voltar para hoje</Link>}</div>
        <Link className={arrow} href={href(to)} aria-label={week ? "Próxima semana" : "Próximo mês"}><ChevronRight className="size-5" /></Link>
      </div>

      <StaffFilter team={people} current={who} href={(id) => href(d, undefined, id)} />

      <section className="card mt-5">
        <p className="sobretitulo">Faturamento recebido</p>
        <p className="mt-1 text-4xl font-medium" data-testid="recebido">{money(r.doneCents)}</p>
        <p className="dica mt-1">{week ? "Semana anterior" : "Mês anterior"}: {money(before.doneCents)} em {count(before.done, "atendimento", "atendimentos")}</p>
      </section>

      {r.unmarked > 0 && (
        <p className="mt-3 rounded-2xl bg-creme px-5 py-4 text-sm">
          {count(r.unmarked, "horário que já passou está", "horários que já passaram estão")} sem marcação ({money(r.unmarkedCents)}). Marque como concluído ou falta na <Link className="link" href={`/admin/agenda?v=${week ? "semana" : "mes"}&d=${from}`}>agenda</Link> para entrar no faturamento.
        </p>
      )}

      <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-linha bg-linha">
        {stats.map(([label, value, note]) => <div key={label} className="bg-white p-4"><dt className="dica">{label}</dt><dd className="mt-1 text-2xl font-medium">{value}</dd><dd className="mt-0.5 text-xs text-taupe">{note}</dd></div>)}
      </dl>

      <section className="mt-10">
        <h2>Faturamento por dia</h2>
        {max === 0 ? <p className="dica mt-3 rounded-2xl border border-dashed border-areia px-5 py-6">Nenhum atendimento neste período.</p> : (
          <div className="card mt-3">
            <ul className="flex gap-4 text-xs text-taupe">
              <li className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-tinta" />Recebido</li>
              <li className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-areia" />A receber</li>
            </ul>
            <p className="mt-4 text-xs text-taupe">{money(max)}</p>
            <div className="relative mt-1 flex h-40 items-end gap-0.5 border-t border-b border-linha">
              {r.days.map((x, i) => {
                const value = x.done + x.ahead;
                const side = i < r.days.length / 3 ? "left-0" : i > (r.days.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2";
                return (
                  <Link key={x.day} href={`/admin/agenda?v=dia&d=${x.day}`} aria-label={`${dayFull(x.day)}: ${money(x.done)} recebido, ${money(x.ahead)} a receber`}
                    className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-t hover:bg-creme/60 focus-visible:bg-creme/60">
                    <span className="flex w-full max-w-6 flex-col justify-end gap-0.5 overflow-hidden rounded-t" style={{ height: `${(value / max) * 100}%` }}>
                      {x.ahead > 0 && <span className="min-h-0.5 bg-areia" style={{ flex: x.ahead }} />}
                      {x.done > 0 && <span className="min-h-0.5 bg-tinta" style={{ flex: x.done }} />}
                    </span>
                    <span role="presentation" className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max rounded-lg bg-tinta px-3 py-2 text-left text-xs text-white group-hover:block group-focus-visible:block ${side}`}>
                      <span className="block font-medium">{dayLabel(x.day)}</span>Recebido {money(x.done)}<br />A receber {money(x.ahead)}
                    </span>
                  </Link>
                );
              })}
            </div>
            <div className="mt-1.5 flex gap-0.5 text-center text-xs text-taupe" aria-hidden>
              {r.days.map((x, i) => <span key={x.day} className="min-w-0 flex-1 whitespace-nowrap">{week ? ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][i] : i % 7 === 0 ? i + 1 : ""}</span>)}
            </div>
            <details className="mt-3">
              <summary className="link inline-flex min-h-10 items-center text-sm">Ver em tabela</summary>
              <table className="mt-1 w-full text-sm tabular-nums">
                <thead><tr className="text-left text-taupe"><th className="py-1.5 font-normal">Dia</th><th className="text-right font-normal">Recebido</th><th className="text-right font-normal">A receber</th></tr></thead>
                <tbody>{r.days.filter((x) => x.done + x.ahead > 0).map((x) => <tr key={x.day} className="border-t border-linha"><td className="py-1.5">{dayLabel(x.day)}</td><td className="text-right">{money(x.done)}</td><td className="text-right">{money(x.ahead)}</td></tr>)}</tbody>
              </table>
            </details>
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2>Serviços do período</h2>
        {r.services.length === 0 ? <p className="dica mt-2">Nada por aqui ainda.</p> : (<>
          <p className="dica mt-1">Atendimentos feitos e marcados {week ? "na semana" : "no mês"}.</p>
          <ul className="card mt-3 space-y-4">
            {r.services.map((s) => (
              <li key={s.name}>
                <p className="flex items-baseline justify-between gap-3 text-sm"><span>{s.name} <span className="text-taupe">· {s.count}×</span></span><span className="font-medium tabular-nums">{money(s.cents)}</span></p>
                <span className="mt-1.5 block h-2 rounded-r bg-tinta" style={{ width: `${Math.max((s.cents / topService) * 100, 1)}%` }} />
              </li>
            ))}
          </ul></>)}
      </section>
    </>
  );
}
