import { ChevronLeft, ChevronRight, MessageCircle } from "lucide-react";
import Link from "next/link";
import Flash from "@/components/Flash";
import StatusBadge from "@/components/StatusBadge";
import Submit from "@/components/Submit";
import { addDays, dayFull, money, time, toIso, whatsapp, ymd } from "@/lib/format";
import { requireStaff } from "@/lib/staff-session";
import { supabaseService } from "@/lib/supabase-service";
import { blockMyTime, setMyStatus } from "./actions";

export const dynamic = "force-dynamic";

type Item = {
  id: string; kind: string; starts_at: string; ends_at: string; status: string; name: string; phone: string | null; notes: string;
  total_cents: number; waiting_deposit: boolean; team_block: boolean; inspiration: string; services: string[];
};

function Status({ id, status, d, label, className = "btn-2" }: { id: string; status: string; d: string; label: string; className?: string }) {
  return (
    <form action={setMyStatus}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} /><input type="hidden" name="d" value={d} />
      <Submit className={className} busy="Um momento…">{label}</Submit>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ d?: string; erro?: string }> }) {
  const q = await searchParams;
  const { db, me } = await requireStaff();
  const today = ymd();
  const d = /^\d{4}-\d\d-\d\d$/.test(q.d ?? "") && !Number.isNaN(Date.parse(q.d!)) ? q.d! : today;
  const { data, error } = await db.rpc("staff_agenda", { p_from: toIso(d, "00:00"), p_to: toIso(addDays(d, 1), "00:00") });
  if (error) throw new Error("Falha ao carregar a agenda");
  const rows = data as Item[];
  const others = me.permissions.includes("team_agenda")
    ? ((await db.rpc("staff_team_agenda", { p_from: toIso(d, "00:00"), p_to: toIso(addDays(d, 1), "00:00") })).data ?? []) as
      { id: string; staff: string; kind: string; starts_at: string; ends_at: string; name: string; services: string[] }[]
    : [];

  // Só os caminhos que o banco devolveu para esta profissional ganham endereço temporário.
  const paths = rows.map((r) => r.inspiration).filter(Boolean);
  const signed = paths.length ? (await supabaseService()?.storage.from("inspiracoes").createSignedUrls(paths, 3600))?.data ?? [] : [];
  const photos = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const arrow = "grid size-11 place-items-center rounded-full hover:bg-creme";

  return (
    <>
        <h1>Minha agenda</h1>
        <div className="mt-5 flex items-center justify-between border-y border-linha py-1">
          <Link className={arrow} href={`/minha-agenda?d=${addDays(d, -1)}`} aria-label="Dia anterior"><ChevronLeft className="size-5" /></Link>
          <div className="text-center"><p className="font-medium first-letter:uppercase">{dayFull(d)}</p>
            {d !== today && <Link className="link text-sm" href="/minha-agenda">Ir para hoje</Link>}</div>
          <Link className={arrow} href={`/minha-agenda?d=${addDays(d, 1)}`} aria-label="Próximo dia"><ChevronRight className="size-5" /></Link>
        </div>
        <Flash erro={q.erro} />

        {rows.length === 0 ? <p className="dica mt-5 rounded-2xl border border-dashed border-areia px-5 py-6">Nenhum horário neste dia.</p> : (
          <ul className="mt-5 space-y-3">
            {rows.map((a) => {
              const open = a.status === "confirmed", block = a.kind === "block";
              return (
                <li key={a.id} className={`card flex gap-4 p-4! ${block ? "bg-creme! shadow-none!" : ""}`}>
                  <p className="w-13 shrink-0 font-medium tabular-nums">{time(a.starts_at)}<span className="dica block font-normal">{time(a.ends_at)}</span></p>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="font-medium">{block ? "Bloqueado" : a.name}</p>
                      {!block && <StatusBadge status={a.waiting_deposit ? "pending" : a.status} />}
                    </div>
                    <p className="dica">{block ? (a.team_block ? "Toda a equipe" : a.notes) : [a.services.join(", "), money(a.total_cents)].filter(Boolean).join(" · ")}</p>
                    {photos.get(a.inspiration) && (
                      <a href={photos.get(a.inspiration)!} target="_blank" rel="noreferrer" className="link mt-2 flex w-fit items-center gap-3 text-sm">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photos.get(a.inspiration)!} alt="" className="size-16 rounded-lg object-cover" />Ver foto de inspiração</a>
                    )}
                    {!block && a.notes && <p className="mt-2 rounded-lg bg-creme px-3 py-2 text-sm">{a.notes}</p>}
                    {(a.status === "completed" || a.status === "no_show") && <div className="mt-2"><Status id={a.id} status="confirmed" d={d} label="Desfazer" className="link text-sm" /></div>}
                    {open && block && !a.team_block && <div className="mt-3"><Status id={a.id} status="cancelled" d={d} label="Liberar horário" /></div>}
                    {open && !block && (<>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Status id={a.id} status="completed" d={d} label="Concluir" className="btn" />
                        <Status id={a.id} status="no_show" d={d} label="Faltou" />
                        {a.phone && <a className="btn-2" target="_blank" rel="noreferrer" href={whatsapp(a.phone, `Olá, ${a.name}! Sobre o seu horário ${dayFull(d)}, às ${time(a.starts_at)}:`)}><MessageCircle className="size-4" aria-hidden />WhatsApp</a>}
                      </div>
                      <details className="mt-2"><summary className="dica inline-flex min-h-11 items-center underline decoration-areia underline-offset-4">Cancelar horário</summary>
                        <form action={setMyStatus} className="mt-2 space-y-3">
                          <input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="cancelled" /><input type="hidden" name="d" value={d} />
                          <label className="block"><span className="label">Motivo (a cliente vê no e-mail)</span><input className="field" name="reason" maxLength={300} /></label>
                          <Submit className="btn-perigo" busy="Um momento…">Confirmar cancelamento</Submit>
                        </form>
                      </details>
                    </>)}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <details className="mt-6"><summary className="btn-2">Bloquear horário</summary>
          <form action={blockMyTime} className="card mt-3 grid grid-cols-2 gap-4">
            <label className="col-span-2"><span className="label">Data</span><input className="field" type="date" name="d" defaultValue={d} required /></label>
            <label><span className="label">De</span><input className="field" type="time" name="from" required /></label>
            <label><span className="label">Até</span><input className="field" type="time" name="to" required /></label>
            <label className="col-span-2"><span className="label">Motivo</span><input className="field" name="reason" maxLength={100} /></label>
            <Submit className="btn col-span-2" busy="Bloqueando…">Bloquear</Submit>
          </form>
        </details>

        {others.length > 0 && (
          <section className="mt-10">
            <h2>Agenda das colegas</h2>
            <ul className="card mt-3 divide-y divide-linha py-1!">
              {others.map((o) => (
                <li key={o.id} className="flex gap-4 py-3">
                  <span className="w-13 shrink-0 tabular-nums">{time(o.starts_at)}<span className="dica block">{time(o.ends_at)}</span></span>
                  <span className="min-w-0"><span className="font-medium">{o.staff}</span><span className="dica block">{o.kind === "block" ? "Bloqueado" : [o.name, o.services.join(", ")].filter(Boolean).join(" · ")}</span></span>
                </li>
              ))}
            </ul>
          </section>
        )}
    </>
  );
}
