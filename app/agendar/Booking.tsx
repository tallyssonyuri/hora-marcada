"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import SlotPicker from "@/components/SlotPicker";
import { dateLong, errorText, money, time } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Profile, Service } from "@/lib/types";

const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");

export default function Booking({ profile, services }: { profile: Profile; services: Service[] }) {
  const router = useRouter();
  const db = useMemo(supabaseBrowser, []);
  const [token] = useState(newToken); // o mesmo token em cliques repetidos evita reserva duplicada
  const [step, setStep] = useState(1);
  const [ids, setIds] = useState<string[]>([]);
  const [start, setStart] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", notes: "", accept: false });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0);
  const [ready, setReady] = useState(false); // evita toques antes de a página terminar de carregar
  useEffect(() => setReady(true), []);

  const chosen = services.filter((s) => ids.includes(s.id));
  const total = chosen.reduce((n, s) => n + s.price_cents, 0);
  const minutes = chosen.reduce((n, s) => n + s.duration_minutes, 0);
  const mainCount = chosen.filter((s) => !s.is_addon).length;

  const load = useCallback(async (d: string) => {
    void version; // recarrega depois de um conflito
    const { data, error } = await db.rpc("available_slots", { p: profile.id, ids, d });
    return error ? null : (data as string[]);
  }, [db, profile.id, ids, version]);

  function toggle(s: Service) {
    setStart("");
    setIds((cur) => {
      if (cur.includes(s.id)) return cur.filter((i) => i !== s.id);
      if (!profile.allow_multiple && !s.is_addon) {
        return [...cur.filter((i) => services.find((x) => x.id === i)?.is_addon), s.id];
      }
      return [...cur, s.id];
    });
  }

  async function confirm() {
    setSending(true); setError("");
    const { error } = await db.rpc("book_appointment", {
      p: profile.id, ids, p_start: start, p_name: form.name, p_phone: form.phone,
      p_notes: form.notes, p_token: token, p_accept: form.accept,
    });
    if (!error) return router.push(`/agendamento/${token}?novo=1`);
    setSending(false); setError(errorText(error.message));
    if (error.message.includes("slot_unavailable")) { setStart(""); setVersion((v) => v + 1); setStep(2); }
  }

  const valid = [mainCount > 0, !!start, form.name.trim().length > 1 && form.phone.replace(/\D/g, "").length >= 10, form.accept][step - 1];

  return (
    <main className="mx-auto max-w-xl px-4 pb-36 pt-6">
      {step === 1 ? <Link href="/" className="text-sm underline">Voltar</Link>
        : <button className="text-sm underline" onClick={() => setStep(step - 1)}>Voltar</button>}
      <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-rose">Passo {step} de 4</p>
      {error && <p role="alert" className="erro mt-3">{error}</p>}

      {step === 1 && (<>
        <h1>Escolha o serviço</h1>
        <ul className="mt-4 space-y-3">
          {services.map((s) => (
            <li key={s.id}>
              <label className="card flex cursor-pointer items-center gap-3 has-checked:border-ameixa">
                <input type="checkbox" disabled={!ready} className="size-5 accent-ameixa" checked={ids.includes(s.id)} onChange={() => toggle(s)} />
                <span className="flex-1">
                  <span className="block font-semibold">{s.name}{s.is_addon && <span className="font-normal text-rose"> · adicional</span>}</span>
                  <span className="text-sm">{money(s.price_cents)} · {s.duration_minutes} min</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </>)}

      {step === 2 && (<>
        <h1 className="mb-4">Dia e horário</h1>
        <SlotPicker days={profile.max_days_ahead} load={load} value={start} onChange={setStart} />
      </>)}

      {step === 3 && (<>
        <h1>Seus dados</h1>
        <div className="mt-4 space-y-4">
          <label className="block"><span className="label">Nome</span>
            <input className="field" autoComplete="name" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="block"><span className="label">WhatsApp com DDD</span>
            <input className="field" type="tel" autoComplete="tel-national" maxLength={20} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label className="block"><span className="label">Observações (opcional)</span>
            <textarea className="field" rows={3} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
      </>)}

      {step === 4 && (<>
        <h1>Confira e confirme</h1>
        <dl className="card mt-4 space-y-2">
          <div><dt className="label">Quando</dt><dd className="first-letter:uppercase">{dateLong(start)}, {time(start)}</dd></div>
          <div><dt className="label">Serviços</dt><dd>{chosen.map((s) => s.name).join(", ")}</dd></div>
          <div><dt className="label">Onde</dt><dd>{profile.address}</dd></div>
        </dl>
        <p className="card mt-3 text-sm">{profile.policy_text}</p>
        <label className="mt-3 flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 accent-ameixa" checked={form.accept} onChange={(e) => setForm({ ...form, accept: e.target.checked })} />
          <span>Li e aceito a política de atendimento e a <Link href="/privacidade" target="_blank" className="underline">de privacidade</Link>.</span>
        </label>
      </>)}

      <div className="fixed inset-x-0 bottom-0 border-t border-nude bg-marfim p-4">
        <div className="mx-auto max-w-xl">
          <p className="mb-2 flex justify-between text-sm font-semibold"><span>{minutes} min</span><span>{money(total)}</span></p>
          <button className="btn w-full" disabled={!valid || sending} onClick={() => (step === 4 ? confirm() : setStep(step + 1))}>
            {step === 4 ? (sending ? "Confirmando…" : "Confirmar agendamento") : "Continuar"}
          </button>
        </div>
      </div>
    </main>
  );
}
