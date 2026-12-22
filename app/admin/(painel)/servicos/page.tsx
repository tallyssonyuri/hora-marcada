import { money } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import type { Service } from "@/lib/types";
import { archiveService, saveService } from "../../actions";

function Form({ s }: { s?: Service }) {
  const num = (name: keyof Service, label: string, def: number) => (
    <label><span className="label">{label}</span><input className="field" type="number" min={0} name={name} required defaultValue={(s?.[name] as number) ?? def} /></label>
  );
  return (
    <form action={saveService} className="mt-3 grid grid-cols-2 gap-3">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="col-span-2"><span className="label">Nome</span><input className="field" name="name" required maxLength={80} defaultValue={s?.name} /></label>
      <label className="col-span-2"><span className="label">Descrição</span><textarea className="field" name="description" defaultValue={s?.description} /></label>
      <label><span className="label">Preço (R$)</span><input className="field" type="number" step="0.01" min={0} name="price" required defaultValue={s ? s.price_cents / 100 : ""} /></label>
      {num("duration_minutes", "Duração (min)", 60)}
      {num("prep_minutes", "Preparo (min)", 0)}
      {num("cleanup_minutes", "Limpeza (min)", 15)}
      {num("margin_minutes", "Margem (min)", 0)}
      {num("position", "Ordem", 0)}
      <label className="col-span-2"><span className="label">Link da foto (https)</span><input className="field" type="url" name="image_url" defaultValue={s?.image_url} /></label>
      <fieldset className="col-span-2"><legend className="label">Disponível em</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d, i) => (
            <label key={d} className="flex items-center gap-1"><input type="checkbox" name="days" value={i} defaultChecked={s ? s.allowed_weekdays.includes(i) : true} />{d}</label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2"><input type="checkbox" name="is_addon" defaultChecked={s?.is_addon} />Adicional</label>
      <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} />Ativo</label>
      <button className="btn col-span-2">Salvar</button>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  const { db, pid } = await requireAdmin();
  const { data } = await db.from("services").select("*").eq("professional_id", pid).is("archived_at", null).order("position").order("name");
  return (
    <main>
      <h1>Serviços</h1>
      {erro && <p role="alert" className="erro mt-3">{erro}</p>}
      <details className="card mt-4"><summary className="cursor-pointer font-semibold">Novo serviço</summary><Form /></details>
      {(data as Service[] | null)?.map((s) => (
        <details key={s.id} className="card mt-3">
          <summary className="cursor-pointer font-semibold">{s.name} · {money(s.price_cents)}{!s.active && " · inativo"}</summary>
          <Form s={s} />
          <form action={archiveService} className="mt-3"><input type="hidden" name="id" value={s.id} /><button className="btn-2">Excluir (mantém o histórico)</button></form>
        </details>
      ))}
    </main>
  );
}
