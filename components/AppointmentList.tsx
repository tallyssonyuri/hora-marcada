import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { confirmDeposit, setStatus } from "@/app/admin/actions";
import { dateLong, dayLabel, money, phoneLabel, time, whatsapp, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { team } from "@/lib/team";
import { inspirations } from "./inspirations";
import LinkButton from "./LinkButton";
import StatusBadge from "./StatusBadge";
import Submit from "./Submit";

export const APPT_COLUMNS = "id, kind, starts_at, ends_at, status, notes, total_cents, contact_name, client_id, cancelled_by, cancel_reason, deposit_cents, deposit_due, deposit_claimed_at, deposit_paid_at, staff_id, block_group, staff(name, professional_id), clients(phone), appointment_services(name)";
export type Row = {
  id: string; kind: string; starts_at: string; ends_at: string; status: string; notes: string;
  total_cents: number; contact_name: string; client_id: string | null; cancelled_by: string | null; cancel_reason: string;
  deposit_cents: number; deposit_due: string | null; deposit_claimed_at: string | null; deposit_paid_at: string | null;
  clients: { phone: string } | null; appointment_services: { name: string }[];
  staff_id: string; block_group: string | null; staff: { name: string; professional_id: string } | null;
};

function StatusForm({ id, status, back, children, label, className = "btn-2" }: { id: string; status: string; back: string; children?: React.ReactNode; label: string; className?: string }) {
  return (
    <form action={setStatus} className={children ? "mt-3 w-full space-y-3" : ""}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} /><input type="hidden" name="back" value={back} />
      {children}
      <Submit className={className} busy="Um momento…">{label}</Submit>
    </form>
  );
}

export default async function AppointmentList({ rows, back, showDay, empty = "Nenhum horário marcado." }: { rows: Row[]; back: string; showDay?: boolean; empty?: string }) {
  if (rows.length === 0) return <p className="dica mt-3 rounded-2xl border border-dashed border-areia px-5 py-6">{empty}</p>;
  const photos = await inspirations(rows.map((r) => r.id));
  // Com uma só profissional, o nome não acrescenta nada. O bloqueio da equipe toda aparece uma vez.
  const { db, pid } = await requireAdmin();
  const several = (await team(db, pid)).filter((s) => s.active).length > 1;
  const blocks = new Set<string>();
  const shown = rows.filter((r) => !r.block_group || (!blocks.has(r.block_group) && !!blocks.add(r.block_group)));
  return (
    <ul className="mt-3 space-y-3">
      {shown.map((a) => {
        const open = a.status === "confirmed", block = a.kind === "block", pending = open && !!a.deposit_due;
        return (
          <li key={a.id} className={`card flex gap-4 p-4! ${block ? "bg-creme! shadow-none!" : ""} ${a.status === "cancelled" ? "opacity-70" : ""}`}>
            <p className="w-13 shrink-0 font-medium tabular-nums">{time(a.starts_at)}<span className="dica block font-normal">{time(a.ends_at)}</span></p>
            <div className="min-w-0 flex-1">
              {showDay && <p className="dica first-letter:uppercase">{dayLabel(ymd(new Date(a.starts_at)))}</p>}
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="font-medium">{block ? "Bloqueado" : a.client_id ? <Link className="hover:underline hover:decoration-areia hover:underline-offset-4" href={`/admin/clientes/${a.client_id}`}>{a.contact_name}</Link> : a.contact_name}</p>
                {!block && <StatusBadge status={pending ? "pending" : a.status} />}
              </div>
              {several && <p className="dica">{block && a.block_group ? "Toda a equipe" : `Com ${a.staff?.name}`}</p>}
              <p className="dica">{block ? a.notes : `${a.appointment_services.map((s) => s.name).join(", ")} · ${money(a.total_cents)}`}</p>
              {photos.has(a.id) && (
                <a href={photos.get(a.id)} target="_blank" rel="noreferrer" className="link mt-2 flex w-fit items-center gap-3 text-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photos.get(a.id)} alt="" className="size-16 rounded-lg object-cover" />Ver foto de inspiração</a>
              )}
              {!block && a.notes && <p className="mt-2 rounded-lg bg-creme px-3 py-2 text-sm">{a.notes}</p>}
              {a.status === "cancelled" && !block && <p className="dica mt-1">Cancelado {a.cancelled_by === "client" ? "pela cliente" : a.cancelled_by === "system" ? "automaticamente" : "por você"}{a.cancel_reason && `: ${a.cancel_reason}`}</p>}
              {pending && (
                <div className="mt-2 rounded-xl border border-areia px-3 py-3">
                  <p className="text-sm">{a.deposit_claimed_at
                    ? <><strong className="font-medium">A cliente avisou que pagou {money(a.deposit_cents)}.</strong> Confira no banco.</>
                    : <>Sinal de {money(a.deposit_cents)} ainda não pago. O horário é liberado se não pagar até {time(a.deposit_due!)}.</>}</p>
                  <form action={confirmDeposit} className="mt-2"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={back} />
                    <Submit className="btn" busy="Um momento…">Sinal recebido</Submit></form>
                </div>
              )}
              {a.status === "cancelled" && a.cancelled_by === "system" && a.deposit_paid_at && (
                <p className="erro mt-2">Pagou o sinal de {money(a.deposit_cents)} depois de perder o horário. Devolva o valor ou marque um novo horário.</p>
              )}
              {(a.status === "completed" || a.status === "no_show") && <div className="mt-2"><StatusForm id={a.id} status="confirmed" back={back} label="Desfazer" className="link text-sm" /></div>}
              {open && (block ? <div className="mt-3"><StatusForm id={a.id} status="cancelled" back={back} label="Liberar horário" /></div> : (<>
                <div className="mt-3 flex flex-wrap gap-2">
                  <StatusForm id={a.id} status="completed" back={back} label="Concluir" className="btn" />
                  <StatusForm id={a.id} status="no_show" back={back} label="Faltou" />
                  {a.clients && <a className="btn-2" target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${a.contact_name}, ${phoneLabel(a.clients.phone)}`}
                    href={whatsapp(a.clients.phone, `Olá, ${a.contact_name}! Sobre o seu horário de ${dateLong(a.starts_at)}, às ${time(a.starts_at)}:`)}><MessageCircle className="size-4" aria-hidden />WhatsApp</a>}
                </div>
                <details className="group mt-2">
                  <summary className="dica inline-flex min-h-11 items-center underline decoration-areia underline-offset-4">Mais opções</summary>
                  <div className="flex flex-wrap items-start gap-2">
                    <Link className="btn-2" href={`/admin/novo?id=${a.id}`}>Alterar ou remarcar</Link>
                    <LinkButton id={a.id} phone={a.clients?.phone} name={a.contact_name} />
                    <details className="w-full"><summary className="btn-perigo">Cancelar horário</summary>
                      <StatusForm id={a.id} status="cancelled" back={back} label="Confirmar cancelamento" className="btn-perigo">
                        <label className="block"><span className="label">Motivo (a cliente vê no e-mail)</span><input className="field" name="reason" maxLength={300} /></label>
                      </StatusForm></details>
                  </div>
                </details>
              </>))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
