"use client";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import SlotPicker from "@/components/SlotPicker";
import { STATUS, dateLong, errorText, money, time, whatsapp } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Appointment, Profile } from "@/lib/types";

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");

export default function Manage({ token, initial: a, profile, isNew }: {
  token: string; initial: Appointment; profile: Profile; isNew: boolean;
}) {
  const router = useRouter();
  const db = useMemo(supabaseBrowser, []);
  const [mode, setMode] = useState<"" | "cancel" | "move">("");
  const [start, setStart] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (d: string) => {
    const { data, error } = await db.rpc("reschedule_slots", { p_token: token, d });
    return error ? null : (data as string[]);
  }, [db, token]);

  async function run(fn: string, args: object) {
    setBusy(true); setError("");
    const { error } = await db.rpc(fn, args);
    setBusy(false);
    if (error) return setError(errorText(error.message));
    setMode(""); setStart(""); router.refresh();
  }

  const calendar = "https://calendar.google.com/calendar/render?" + new URLSearchParams({
    action: "TEMPLATE", text: `${profile.name}: ${a.services.join(", ")}`,
    dates: `${stamp(a.starts_at)}/${stamp(a.ends_at)}`, location: profile.address,
  });
  const active = a.status === "confirmed";

  return (
    <>
      <h1 className="mt-4">{isNew && active ? "Horário confirmado!" : "Seu agendamento"}</h1>
      {isNew && <p className="mt-1 text-sm">Guarde o link desta página: é com ele que você consulta, remarca ou cancela.</p>}
      <div className="card mt-4 space-y-1">
        <p className="text-sm font-semibold text-rose">{STATUS[a.status]}</p>
        <p className="text-lg font-semibold first-letter:uppercase">{dateLong(a.starts_at)}, {time(a.starts_at)}</p>
        <p>{a.services.join(", ")} · {money(a.total_cents)}</p>
        <p className="text-sm">{profile.address}</p>
        {a.notes && <p className="text-sm">Observações: {a.notes}</p>}
      </div>
      {error && <p role="alert" className="erro mt-3">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-2" onClick={() => navigator.clipboard.writeText(location.href.split("?")[0])}>Copiar link</button>
        {active && <a className="btn-2" href={calendar} target="_blank" rel="noreferrer">Google Agenda</a>}
        <a className="btn-2" target="_blank" rel="noreferrer"
          href={whatsapp(profile.phone, `Olá! Sobre meu horário de ${dateLong(a.starts_at)}, ${time(a.starts_at)}.`)}>WhatsApp</a>
        {a.can_change && <button className="btn-2" onClick={() => setMode("move")}>Remarcar</button>}
        {a.can_change && <button className="btn-2" onClick={() => setMode("cancel")}>Cancelar</button>}
      </div>
      {active && !a.can_change && <p className="mt-3 text-sm">Alterações pelo site vão até {profile.cancel_limit_hours}h antes. Depois disso, fale com o salão.</p>}

      {mode === "cancel" && (
        <div className="card mt-4">
          <p className="mb-3">Cancelar este horário?</p>
          <button className="btn mr-2" disabled={busy} onClick={() => run("cancel_appointment", { p_token: token })}>Sim, cancelar</button>
          <button className="btn-2" onClick={() => setMode("")}>Manter</button>
        </div>
      )}
      {mode === "move" && (
        <div className="mt-4">
          <h2 className="mb-3">Novo horário</h2>
          <SlotPicker days={profile.max_days_ahead} load={load} value={start} onChange={setStart} />
          <button className="btn mt-4 w-full" disabled={!start || busy}
            onClick={() => run("reschedule_appointment", { p_token: token, p_start: start })}>Confirmar novo horário</button>
        </div>
      )}
    </>
  );
}
