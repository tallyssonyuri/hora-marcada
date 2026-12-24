import { X } from "lucide-react";
import Link from "next/link";
import BackLink from "@/components/BackLink";
import Flash from "@/components/Flash";
import InviteLink from "@/components/InviteLink";
import { PERMISSIONS } from "@/lib/permissions";
import PhotoField from "@/components/PhotoField";
import Submit from "@/components/Submit";
import { dateLong, time } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { team, type Staff } from "@/lib/team";
import { addPeriod, inviteStaff, remove, revokeStaff, saveStaff, saveStaffPermissions } from "../../../actions";

const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
type Item = { id: string; name: string };

function Form({ s, services, pid, position }: { s?: Staff; services: Item[]; pid: string; position: number }) {
  const does = new Set(s?.staff_services.map((x) => x.service_id) ?? services.map((x) => x.id));
  return (
    <form action={saveStaff} className="mt-4 space-y-4">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="block"><span className="label">Nome</span><input className="field" name="name" required minLength={2} maxLength={80} defaultValue={s?.name} /></label>
      <PhotoField name="photo_url" value={s?.photo_url ?? ""} folder={pid} label="Foto (opcional)" />
      <fieldset><legend className="label">Serviços que faz</legend>
        {services.length === 0 ? <p className="dica">Cadastre os serviços primeiro.</p> : (
          <div className="divide-y divide-linha rounded-2xl border border-linha bg-white px-4">
            {services.map((v) => <label key={v.id} className="flex min-h-12 cursor-pointer items-center gap-3 py-2"><input type="checkbox" name="services" value={v.id} defaultChecked={does.has(v.id)} />{v.name}</label>)}
          </div>
        )}
      </fieldset>
      <label className="block"><span className="label">Ordem na lista</span><input className="field max-w-32" type="number" inputMode="numeric" min={0} max={999} name="position" required defaultValue={s?.position ?? position} /></label>
      <label className="flex items-center gap-3"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} />Atendendo (aparece para as clientes)</label>
      <Submit className="btn">{s ? "Salvar" : "Adicionar profissional"}</Submit>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const [list, services, hours, future] = await Promise.all([
    team(db, pid),
    db.from("services").select("id, name").eq("professional_id", pid).is("archived_at", null).order("position").order("name"),
    db.from("working_hours").select("id, staff_id, weekday, starts, ends").eq("professional_id", pid).not("staff_id", "is", null).order("weekday").order("starts"),
    db.from("appointments").select("id, staff_id, starts_at, contact_name").eq("professional_id", pid).eq("kind", "booking").eq("status", "confirmed")
      .gte("starts_at", new Date().toISOString()).order("starts_at"),
  ]);
  if (services.error || hours.error || future.error) throw new Error("Falha ao carregar a equipe");
  // Sem a atualização 0014 do banco, só a parte do acesso fica de fora.
  const logins = await db.from("staff").select("id, user_id").eq("professional_id", pid);
  const linked = new Set((logins.data ?? []).filter((s) => s.user_id).map((s) => s.id));
  // Sem a atualização 0015, o acesso aparece sem as permissões.
  const grants = await db.from("staff").select("id, permissions").eq("professional_id", pid);
  const next = list.reduce((n, s) => Math.max(n, s.position + 1), 0);
  return (
    <>
      <BackLink href="/admin/ajustes" label="Ajustes" />
      <h1>Equipe</h1>
      <p className="dica mt-2">Quem atende no salão. Com mais de uma pessoa atendendo, a cliente escolhe com quem marcar ou fica sem preferência.</p>
      <Flash {...q} />
      <ul className="mt-6 space-y-3">
        {list.map((s) => {
          const own = hours.data.filter((h) => h.staff_id === s.id);
          const pending = s.active ? [] : future.data.filter((a) => a.staff_id === s.id);
          return (
            <li key={s.id} className="card p-4!">
              <p className="flex items-center justify-between gap-3"><span className="font-medium">{s.name}</span>{!s.active && <span className="dica">Não está atendendo</span>}</p>
              {pending.length > 0 && (
                <div className="erro mt-3"><p className="font-medium">Há horários marcados com {s.name}. Passe para outra pessoa:</p>
                  <ul className="mt-1">{pending.map((a) => <li key={a.id}><Link className="link inline-flex min-h-10 items-center" href={`/admin/novo?id=${a.id}`}>{dateLong(a.starts_at)}, {time(a.starts_at)}: {a.contact_name}</Link></li>)}</ul></div>
              )}
              <details><summary className="link inline-flex min-h-11 cursor-pointer items-center text-sm">Editar dados e serviços</summary>
                <Form s={s} services={services.data} pid={pid} position={s.position} /></details>
              {!logins.error && s.active && (
                <details><summary className="link inline-flex min-h-11 cursor-pointer items-center text-sm">Acesso ao painel{linked.has(s.id) ? " (ativo)" : ""}</summary>
                  <p className="dica mt-2">{linked.has(s.id) ? `${s.name} entra com o próprio e-mail. Ela sempre vê a própria agenda, e o resto conforme abaixo.` : "Com o convite, ela vê a própria agenda: conclui, cancela e bloqueia os horários dela. O resto, só o que você marcar abaixo."}</p>
                  <div className="mt-3">
                    {linked.has(s.id)
                      ? <form action={revokeStaff}><input type="hidden" name="id" value={s.id} /><Submit className="btn-perigo" busy="Um momento…">Retirar acesso</Submit></form>
                      : <InviteLink create={inviteStaff.bind(null, s.id)} label="Gerar convite" />}
                  </div>
                  {!grants.error && (
                    <form action={saveStaffPermissions} className="mt-4 border-t border-linha pt-3">
                      <input type="hidden" name="id" value={s.id} />
                      <fieldset><legend className="label">O que {s.name} também pode fazer</legend>
                        {PERMISSIONS.map((p) => (
                          <label key={p.id} className="flex min-h-12 cursor-pointer items-center gap-3 py-1">
                            <input type="checkbox" name="permissions" value={p.id} defaultChecked={grants.data.find((g) => g.id === s.id)?.permissions.includes(p.id)} />
                            <span>{p.label}<span className="dica block">{p.note}</span></span>
                          </label>
                        ))}
                      </fieldset>
                      <Submit className="btn mt-2">Salvar permissões</Submit>
                    </form>
                  )}
                </details>
              )}
              <details><summary className="link inline-flex min-h-11 cursor-pointer items-center text-sm">Horários próprios{own.length ? ` (${own.length})` : ""}</summary>
                <p className="dica mt-2">{own.length ? "Valem no lugar do expediente do salão. Dias sem horário aqui ficam fechados para ela." : "Sem horário próprio, segue o expediente do salão."}</p>
                {own.length > 0 && (
                  <ul className="mt-3 divide-y divide-linha border-y border-linha">
                    {own.map((h) => (
                      <li key={h.id} className="flex items-center justify-between gap-3 py-1">
                        <span className="tabular-nums">{DAYS[h.weekday]}, {h.starts.slice(0, 5)} às {h.ends.slice(0, 5)}</span>
                        <form action={remove}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="table" value="working_hours" />
                          <button className="grid size-11 place-items-center rounded-full text-taupe hover:bg-creme hover:text-perigo" aria-label={`Remover ${DAYS[h.weekday]}`}><X className="size-4" /></button></form>
                      </li>
                    ))}
                  </ul>
                )}
                <form action={addPeriod} className="mt-3 grid grid-cols-2 gap-3">
                  <input type="hidden" name="staff_id" value={s.id} />
                  <label className="col-span-2"><span className="label">Dia</span><select className="field" name="weekday" defaultValue={1}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
                  <label><span className="label">Das</span><input className="field" type="time" name="starts" required /></label>
                  <label><span className="label">Até</span><input className="field" type="time" name="ends" required /></label>
                  <Submit className="btn col-span-2" busy="…">Adicionar horário</Submit>
                </form>
              </details>
            </li>
          );
        })}
      </ul>
      <details className="mt-6"><summary className="btn">Nova profissional</summary>
        <div className="card mt-3"><Form services={services.data} pid={pid} position={next} /></div>
      </details>
    </>
  );
}
