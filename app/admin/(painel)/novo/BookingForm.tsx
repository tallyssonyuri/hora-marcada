"use client";
import PhoneField from "@/components/PhoneField";
import { startTransition, useActionState } from "react";
import { duration, money } from "@/lib/format";
import { saveBooking, type BookingState, type BookingValues } from "../../actions";

type Item = { id: string; name: string; duration_minutes: number; price_cents: number };

type Save = (prev: BookingState, form: FormData) => Promise<BookingState>;

export default function BookingForm({ id, services, initial, team, save = saveBooking }: { id?: string; services: Item[]; initial: BookingValues; team: { id: string; name: string }[]; save?: Save }) {
  const [state, action, pending] = useActionState(save, { values: initial });
  const v = initial;
  return (
    // onSubmit em vez de action: o que foi digitado continua na tela se houver erro.
    <form className="mt-6 grid grid-cols-2 gap-5" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }}>
      {id && <input type="hidden" name="id" value={id} />}
      <label className="col-span-2"><span className="label">Nome</span><input className="field" name="name" required minLength={2} maxLength={80} defaultValue={v.name} /></label>
      <label className="col-span-2 sm:col-span-1"><span className="label">WhatsApp com DDD</span><PhoneField name="phone" required defaultValue={v.phone} /></label>
      <label className="col-span-2 sm:col-span-1"><span className="label">E-mail <span className="font-normal text-taupe">(opcional)</span></span><input className="field" name="email" type="email" defaultValue={v.email} /></label>
      <fieldset className="col-span-2"><legend className="label">Serviços</legend>
        <div className="divide-y divide-linha rounded-2xl border border-linha bg-white px-4">
          {services.map((s) => (
            <label key={s.id} className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
              <input type="checkbox" name="ids" value={s.id} defaultChecked={v.ids.includes(s.id)} />
              <span className="flex-1">{s.name}</span><span className="dica tabular-nums">{duration(s.duration_minutes)} · {money(s.price_cents)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {team.length > 1 && <label className="col-span-2"><span className="label">Profissional</span>
        <select className="field" name="staff" defaultValue={team.some((s) => s.id === v.staff) ? v.staff : ""}>
          <option value="">{id ? "Manter a atual" : "Quem estiver livre"}</option>{team.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>}
      <label><span className="label">Data</span><input className="field" type="date" name="date" required defaultValue={v.date} /></label>
      <label><span className="label">Hora</span><input className="field" type="time" name="time" required defaultValue={v.time} /></label>
      <label className="col-span-2"><span className="label">Observações</span><textarea className="field" name="notes" rows={3} maxLength={500} defaultValue={v.notes} /><span className="dica mt-1.5 block">A cliente vê este texto no link dela.</span></label>
      {state.error && <p role="alert" className="erro col-span-2">{state.error}</p>}
      {state.outside && <label className="col-span-2 flex items-center gap-3"><input type="checkbox" name="force" />Confirmo o encaixe fora do expediente</label>}
      <button className="btn col-span-2" disabled={pending}>{pending ? "Salvando…" : "Salvar horário"}</button>
    </form>
  );
}
