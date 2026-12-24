import Flash from "@/components/Flash";
import Submit from "@/components/Submit";
import { duration, money } from "@/lib/format";
import { requireStaff } from "@/lib/staff-session";
import type { Service } from "@/lib/types";
import { saveMyService } from "../actions";

function Form({ s }: { s?: Service }) {
  return (
    <form action={saveMyService} className="mt-4 grid grid-cols-2 gap-4">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="col-span-2"><span className="label">Nome</span><input className="field" name="name" required maxLength={80} defaultValue={s?.name} /></label>
      <label className="col-span-2"><span className="label">Descrição</span><textarea className="field" name="description" rows={2} maxLength={500} defaultValue={s?.description} /></label>
      <label><span className="label">Preço (R$)</span><input className="field" type="number" inputMode="decimal" step="0.01" min={0} name="price" required defaultValue={s ? s.price_cents / 100 : ""} /></label>
      <label><span className="label">Duração (min)</span><input className="field" type="number" inputMode="numeric" min={5} max={600} name="duration_minutes" required defaultValue={s?.duration_minutes ?? 60} /></label>
      <label className="col-span-2 flex items-center gap-3"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} />Aparece no site</label>
      <Submit className="btn col-span-2">Salvar serviço</Submit>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, me } = await requireStaff("services");
  const { data, error } = await db.from("services").select("*").eq("professional_id", me.salon).is("archived_at", null).order("position").order("name");
  if (error) throw new Error("Falha ao carregar os serviços");
  return (
    <>
      <h1>Serviços</h1>
      <p className="dica mt-2">Preços e durações valem para o salão inteiro. Horários já marcados não mudam.</p>
      <Flash {...q} />
      <details className="mt-5"><summary className="btn">Novo serviço</summary><div className="card mt-3"><Form /></div></details>
      <ul className="mt-6 space-y-3">
        {(data as Service[]).map((s) => (
          <li key={s.id}><details className="card p-4!">
            <summary className="flex items-center gap-4"><span className="flex-1"><span className="font-medium">{s.name}</span><span className="dica block">{duration(s.duration_minutes)}{!s.active && " · fora do site"}</span></span><span className="tabular-nums">{money(s.price_cents)}</span></summary>
            <Form s={s} />
          </details></li>
        ))}
      </ul>
    </>
  );
}
