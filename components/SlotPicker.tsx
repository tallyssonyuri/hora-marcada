"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { addDays, dayFull, monthLabel, monthStart, nextMonth, time, weekday, ymd } from "@/lib/format";

type Props = {
  days: number;
  loadDays: (from: string, to: string) => Promise<string[] | null>;
  loadSlots: (day: string) => Promise<string[] | null>;
  value: string;
  onChange: (iso: string) => void;
};

const PERIODS: [string, (h: number) => boolean][] = [["Manhã", (h) => h < 12], ["Tarde", (h) => h >= 12 && h < 18], ["Noite", (h) => h >= 18]];

export default function SlotPicker({ days, loadDays, loadSlots, value, onChange }: Props) {
  const today = ymd(), last = addDays(today, days);
  const [month, setMonth] = useState(monthStart(value ? ymd(new Date(value)) : today));
  const [day, setDay] = useState(value ? ymd(new Date(value)) : "");
  const [open, setOpen] = useState<{ month: string; days: string[] | null }>();
  const [slots, setSlots] = useState<{ day: string; list: string[] | null }>();
  const [attempt, setAttempt] = useState(0);
  const end = addDays(nextMonth(month), -1);

  useEffect(() => {
    let current = true;
    loadDays(month < today ? today : month, end < last ? end : last).then((list) => {
      if (!current) return;
      setOpen({ month, days: list });
      // Mês cheio: avança sozinho até encontrar vaga.
      if (list?.length === 0 && !day && nextMonth(month) <= last) setMonth(nextMonth(month));
      if (list?.length && !day) setDay(list[0]);
    });
    return () => { current = false; };
  }, [month, end, last, today, loadDays, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!day) return;
    let current = true;
    loadSlots(day).then((list) => current && setSlots({ day, list }));
    return () => { current = false; };
  }, [day, loadSlots, attempt]);

  const ready = open?.month === month;
  const failed = (ready && open.days === null) || (slots?.day === day && slots.list === null);
  if (failed) return (
    <div className="erro flex flex-wrap items-center justify-between gap-3" role="alert">Não foi possível carregar os horários.
      <button type="button" className="btn-2" onClick={() => { setOpen(undefined); setSlots(undefined); setAttempt((n) => n + 1); }}>Tentar de novo</button></div>
  );

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="card h-fit p-4!">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-creme disabled:opacity-30" aria-label="Mês anterior" disabled={month <= monthStart(today)} onClick={() => setMonth(monthStart(addDays(month, -1)))}><ChevronLeft className="size-5" /></button>
          <p className="font-medium first-letter:uppercase" aria-live="polite">{monthLabel(month)}</p>
          <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-creme disabled:opacity-30" aria-label="Próximo mês" disabled={nextMonth(month) > last} onClick={() => setMonth(nextMonth(month))}><ChevronRight className="size-5" /></button>
        </div>
        <div className={`grid grid-cols-7 text-center ${ready ? "" : "animate-pulse"}`} aria-busy={!ready}>
          {["D", "S", "T", "Q", "Q", "S", "S"].map((w, i) => <span key={i} className="pb-1 text-xs text-taupe" aria-hidden>{w}</span>)}
          {Array.from({ length: weekday(month) }, (_, i) => <span key={`v${i}`} />)}
          {Array.from({ length: Number(end.slice(8)) }, (_, i) => {
            const d = addDays(month, i), free = ready && !!open.days?.includes(d), on = d === day;
            return (
              <button key={d} type="button" disabled={!free} aria-pressed={on} aria-label={`${dayFull(d)}${free ? "" : ", sem horários"}`}
                onClick={() => { setDay(d); onChange(""); }}
                className={`mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-full text-sm tabular-nums transition ${on ? "bg-tinta font-medium text-white" : free ? "font-medium hover:bg-creme" : "text-taupe/45"}`}>{i + 1}</button>
            );
          })}
        </div>
      </div>
      <div>
        {!day ? <p className="dica">{ready && open.days?.length === 0 ? "Não há horários livres neste mês." : "Procurando horários…"}</p> : (<>
          <p className="font-medium first-letter:uppercase">{dayFull(day)}</p>
          {slots?.day !== day ? <p className="dica mt-3" role="status">Carregando horários…</p>
            : slots.list!.length === 0 ? <p className="dica mt-3">Os horários deste dia acabaram. Escolha outro.</p>
            : PERIODS.map(([label, test]) => {
              const list = slots.list!.filter((s) => test(Number(time(s).slice(0, 2))));
              return list.length > 0 && (
                <div key={label} className="mt-4">
                  <p className="dica mb-2">{label}</p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-3">
                    {list.map((s) => (
                      <button key={s} type="button" aria-pressed={s === value} onClick={() => onChange(s)}
                        className={`min-h-11 rounded-xl border text-sm tabular-nums transition ${s === value ? "border-tinta bg-tinta font-medium text-white" : "border-areia bg-white hover:border-tinta"}`}>{time(s)}</button>
                    ))}
                  </div>
                </div>
              );
            })}
        </>)}
      </div>
    </div>
  );
}
