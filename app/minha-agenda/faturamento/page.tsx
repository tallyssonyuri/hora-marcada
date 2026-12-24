import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { addDays, dayLabel, money, monthLabel, monthStart, nextMonth, toIso, weekday, ymd } from "@/lib/format";
import { summarize, type ReportRow } from "@/lib/report";
import { requireStaff } from "@/lib/staff-session";

const span = (from: string, to: string) => {
  const days: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  return days;
};

export default async function Page({ searchParams }: { searchParams: Promise<{ d?: string; v?: string; t?: string }> }) {
  const q = await searchParams;
  const { db, me } = await requireStaff(["own_revenue", "salon_revenue"]);
  const own = me.permissions.includes("own_revenue"), all = me.permissions.includes("salon_revenue");
  const salon = all && (q.t === "salao" || !own);
  const today = ymd();
  const d = /^\d{4}-\d\d-\d\d$/.test(q.d ?? "") && !Number.isNaN(Date.parse(q.d!)) ? q.d! : today;
  const week = q.v === "semana";
  const from = week ? addDays(d, -weekday(d)) : monthStart(d);
  const to = week ? addDays(from, 7) : nextMonth(from);
  const prevFrom = week ? addDays(from, -7) : monthStart(addDays(from, -1));

  const { data, error } = await db.rpc("staff_report", { p_from: toIso(prevFrom, "00:00"), p_to: toIso(to, "00:00"), p_salon: salon });
  if (error) throw new Error("Falha ao carregar o faturamento");
  const rows = data as (ReportRow & { staff: string })[];
  const now = new Date();
  const r = summarize(rows, span(from, to), now), before = summarize(rows, span(prevFrom, from), now);
  const people = salon ? [...new Set(rows.map((x) => x.staff))].map((name) => ({ name, ...summarize(rows.filter((x) => x.staff === name), span(from, to), now) })) : [];

  const href = (day: string, v = week ? "semana" : "mes", s = salon) => `/minha-agenda/faturamento?v=${v}&d=${day}&t=${s ? "salao" : "eu"}`;
  const arrow = "grid size-11 place-items-center rounded-full hover:bg-creme";
  const tab = (on: boolean) => `flex min-h-10 items-center rounded-full px-4 text-sm ${on ? "bg-tinta font-medium text-white" : "border border-areia bg-white text-taupe"}`;

  return (
    <>
      <h1>Faturamento</h1>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link className={tab(week)} href={href(d, "semana")}>Semana</Link>
        <Link className={tab(!week)} href={href(d, "mes")}>Mês</Link>
        {own && all && <><Link className={tab(!salon)} href={href(d, undefined, false)}>Meu</Link><Link className={tab(salon)} href={href(d, undefined, true)}>Salão</Link></>}
      </div>
      <div className="mt-4 flex items-center justify-between border-y border-linha py-1">
        <Link className={arrow} href={href(prevFrom)} aria-label="Período anterior"><ChevronLeft className="size-5" /></Link>
        <p className="text-center font-medium first-letter:uppercase">{week ? `${dayLabel(from)} a ${dayLabel(addDays(to, -1))}` : monthLabel(from)}</p>
        <Link className={arrow} href={href(to)} aria-label="Próximo período"><ChevronRight className="size-5" /></Link>
      </div>

      <section className="card mt-5">
        <p className="sobretitulo">{salon ? "Recebido pelo salão" : "Seu recebido"}</p>
        <p className="mt-1 text-4xl font-medium" data-testid="recebido">{money(r.doneCents)}</p>
        <p className="dica mt-1">{week ? "Semana anterior" : "Mês anterior"}: {money(before.doneCents)}</p>
        <p className="dica mt-3">{r.done} feitos · {money(r.aheadCents)} a receber · {r.noShow} faltas · {r.cancelled} cancelados</p>
      </section>

      {people.length > 1 && (
        <section className="mt-8"><h2>Por profissional</h2>
          <ul className="card mt-3 divide-y divide-linha py-1!">
            {people.map((p) => <li key={p.name} className="flex justify-between gap-3 py-3"><span>{p.name} <span className="dica">· {p.done} feitos</span></span><span className="font-medium tabular-nums">{money(p.doneCents)}</span></li>)}
          </ul></section>
      )}
      {r.services.length > 0 && (
        <section className="mt-8"><h2>Serviços do período</h2>
          <ul className="card mt-3 divide-y divide-linha py-1!">
            {r.services.map((s) => <li key={s.name} className="flex justify-between gap-3 py-3"><span>{s.name} <span className="dica">· {s.count}×</span></span><span className="font-medium tabular-nums">{money(s.cents)}</span></li>)}
          </ul></section>
      )}
    </>
  );
}
