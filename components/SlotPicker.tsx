"use client";
import { useEffect, useState } from "react";
import { addDays, dayLabel, time, ymd } from "@/lib/format";

type Props = {
  days: number;
  load: (day: string) => Promise<string[] | null>;
  value: string;
  onChange: (iso: string) => void;
};

export default function SlotPicker({ days, load, value, onChange }: Props) {
  const [day, setDay] = useState(ymd());
  const [result, setResult] = useState<{ day: string; slots: string[] | null }>();

  useEffect(() => {
    let current = true;
    load(day).then((slots) => current && setResult({ day, slots }));
    return () => { current = false; };
  }, [day, load]);

  const ready = result?.day === day;
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-2">
        {Array.from({ length: days + 1 }, (_, i) => addDays(ymd(), i)).map((d) => (
          <button key={d} type="button" onClick={() => { setDay(d); onChange(""); }}
            className={`shrink-0 capitalize ${d === day ? "btn" : "btn-2"}`}>{dayLabel(d)}</button>
        ))}
      </div>
      {!ready ? <p className="py-4 text-sm">Carregando horários…</p>
        : result.slots === null ? <p className="erro">Não foi possível carregar os horários.</p>
        : result.slots.length === 0 ? <p className="py-4 text-sm">Sem horários neste dia. Escolha outro.</p>
        : (
          <div className="mt-3 grid grid-cols-4 gap-2">
            {result.slots.map((s) => (
              <button key={s} type="button" onClick={() => onChange(s)} className={s === value ? "btn" : "btn-2"}>{time(s)}</button>
            ))}
          </div>
        )}
    </div>
  );
}
