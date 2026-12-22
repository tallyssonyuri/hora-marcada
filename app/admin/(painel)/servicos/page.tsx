import Flash from "@/components/Flash";
import PhotoField from "@/components/PhotoField";
import Submit from "@/components/Submit";
import { duration, money } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import type { Conflict, Service } from "@/lib/types";
import { archiveService, saveService } from "../../actions";

function Form({ s, pid, others, conflicts }: { s?: Service; pid: string; others: Service[]; conflicts: string[] }) {
  const num = (name: keyof Service, label: string, def: number) => (
    <label><span className="label">{label}</span><input className="field" type="number" inputMode="numeric" min={0} name={name} required defaultValue={(s?.[name] as number) ?? def} /></label>
  );
  return (
    <form action={saveService} className="mt-5 grid grid-cols-2 gap-4">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="col-span-2"><span className="label">Nome</span><input className="field" name="name" required maxLength={80} defaultValue={s?.name} /></label>
      <label className="col-span-2"><span className="label">Descrição</span><textarea className="field" name="description" rows={2} maxLength={500} defaultValue={s?.description} /></label>
      <div className="col-span-2"><PhotoField name="image_url" value={s?.image_url ?? ""} folder={pid} label="Foto" /></div>
      <label><span className="label">Preço (R$)</span><input className="field" type="number" inputMode="decimal" step="0.01" min={0} name="price" required defaultValue={s ? s.price_cents / 100 : ""} /></label>
      {num("duration_minutes", "Duração (min)", 60)}
      <label className="col-span-2 flex items-center gap-3"><input type="checkbox" name="is_addon" defaultChecked={s?.is_addon} /><span>É um complemento <span className="dica">(só pode ser marcado junto com outro serviço)</span></span></label>
      <label className="col-span-2 flex items-center gap-3"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} />Aparece no site</label>
      <details className="col-span-2"><summary className="dica inline-flex min-h-11 items-center underline decoration-areia underline-offset-4">Tempos extras, dias e combinações</summary>
        <div className="mt-2 grid grid-cols-2 gap-4">
          {num("prep_minutes", "Preparo antes (min)", 0)}
          {num("cleanup_minutes", "Limpeza depois (min)", 15)}
          {num("margin_minutes", "Margem depois (min)", 0)}
          {num("position", "Ordem na lista", 0)}
          <p className="dica col-span-2">Entre limpeza e margem, vale o maior. Os dois não se somam.</p>
          <fieldset className="col-span-2"><legend className="label">Dias disponíveis</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d, i) => <label key={d} className="flex min-h-9 items-center gap-2"><input type="checkbox" name="days" value={i} defaultChecked={s ? s.allowed_weekdays.includes(i) : true} />{d}</label>)}
            </div></fieldset>
          {others.length > 0 && <fieldset className="col-span-2"><legend className="label">Não pode ser marcado junto com</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">{others.map((o) => <label key={o.id} className="flex min-h-9 items-center gap-2"><input type="checkbox" name="conflicts" value={o.id} defaultChecked={conflicts.includes(o.id)} />{o.name}</label>)}</div></fieldset>}
        </div></details>
      <Submit className="btn col-span-2">Salvar serviço</Submit>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const [services, pairs] = await Promise.all([
    db.from("services").select("*").eq("professional_id", pid).is("archived_at", null).order("position").order("name"),
    db.from("service_conflicts").select("a, b"),
  ]);
  if (services.error) throw new Error("Falha ao carregar os serviços");
  const list = services.data as Service[], conflicts = (pairs.data ?? []) as Conflict[];
  return (
    <>
      <h1>Serviços</h1>
      <Flash {...q} />
      <details className="mt-5"><summary className="btn">Novo serviço</summary><div className="card mt-3"><Form pid={pid} others={list} conflicts={[]} /></div></details>
      <ul className="mt-6 space-y-3">
        {list.map((s) => (
          <li key={s.id}><details className="card p-4!">
            <summary className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.image_url && <img src={s.image_url} alt="" className="size-12 rounded-lg object-cover" />}
              <span className="flex-1"><span className="font-medium">{s.name}</span><span className="dica block">{duration(s.duration_minutes)}{s.is_addon && " · complemento"}{!s.active && " · fora do site"}</span></span>
              <span className="tabular-nums">{money(s.price_cents)}</span>
            </summary>
            <Form s={s} pid={pid} others={list.filter((o) => o.id !== s.id)} conflicts={conflicts.filter((c) => c.a === s.id || c.b === s.id).map((c) => (c.a === s.id ? c.b : c.a))} />
            <details className="mt-4 border-t border-linha pt-3"><summary className="dica inline-flex min-h-11 items-center underline decoration-areia underline-offset-4">Excluir serviço</summary>
              <form action={archiveService} className="space-y-3"><input type="hidden" name="id" value={s.id} /><p className="text-sm">Ele sai do site e do painel. Os horários já marcados e o histórico não mudam.</p><Submit className="btn-perigo" busy="Excluindo…">Excluir</Submit></form></details>
          </details></li>
        ))}
      </ul>
    </>
  );
}
