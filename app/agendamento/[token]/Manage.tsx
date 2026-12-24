"use client";
import { CalendarPlus, Check, Copy, MapPin, MessageCircle, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cancel, checkPayment, claimDeposit, reschedule, saveInspiration } from "@/app/actions";
import InspirationPicker from "@/components/InspirationPicker";
import Account from "@/components/Account";
import SlotPicker from "@/components/SlotPicker";
import StaffPicker from "@/components/StaffPicker";
import type { TeamMember } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import { dateLong, errorText, mapsUrl, money, time, whatsapp } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { salonPath } from "@/lib/salon";
import type { Appointment, Profile } from "@/lib/types";

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");

export default function Manage({ team, token, initial: a, profile, isNew, photo }: { team: TeamMember[];
  token: string; initial: Appointment; profile: Profile; isNew: boolean; photo: string;
}) {
  const router = useRouter();
  const base = salonPath(profile);
  const db = useMemo(supabaseBrowser, []);
  const [mode, setMode] = useState<"" | "cancel" | "move">("");
  const [start, setStart] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pix, setPix] = useState(false);
  const [version, setVersion] = useState(0);
  const [account, setAccount] = useState<"" | "out" | "in" | "saved">("");
  const [signing, setSigning] = useState(false);
  const checkAccount = useCallback(async () => {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return setAccount("out");
    const { data } = await db.rpc("my_appointments", profile.slug ? { p_slug: profile.slug } : {});
    setAccount((data as Appointment[] | null)?.some((x) => x.id === a.id) ? "saved" : "in");
  }, [db, a.id, profile.slug]);
  useEffect(() => { checkAccount(); }, [checkAccount]);
  const keep = useCallback(async () => {
    const { error } = await db.rpc("claim_appointment", { p_token: token });
    if (error) return setError("Não foi possível guardar este horário na conta.");
    setError(""); setAccount("saved");
  }, [db, token]);
  const [staff, setStaff] = useState(""); // vazio: continua com a mesma
  const [own, setOwn] = useState({ phone: "", link: "" });
  useEffect(() => {
    let phone = "";
    try { phone = sessionStorage.getItem(`zap:${token}`) ?? ""; } catch {}
    setOwn({ phone: phone.replace(/\D/g, ""), link: location.href.split("?")[0] });
  }, [token]);

  const loadDays = useCallback(async (d_from: string, d_to: string) => {
    const { data, error } = await db.rpc("reschedule_days", { p_token: token, d_from, d_to, ...(staff ? { p_staff: staff } : {}) });
    return error ? null : (data as string[]);
  }, [db, token, staff]);
  const loadSlots = useCallback(async (d: string) => {
    const { data, error } = await db.rpc("reschedule_slots", { p_token: token, d, ...(staff ? { p_staff: staff } : {}) });
    return error ? null : (data as string[]);
  }, [db, token, staff]);

  async function run(call: () => Promise<{ error?: string }>, message: string) {
    setBusy(true); setError(""); setDone("");
    let code: string | undefined;
    try { code = (await call()).error; } catch { code = "network"; }
    setBusy(false); setStart(""); setVersion((v) => v + 1);
    if (code) return setError(errorText(code));
    setMode(""); setDone(message); router.refresh();
  }
  const send = (blob: Blob | null) => {
    const body = new FormData();
    if (blob) body.set("photo", blob, "foto.jpg");
    return run(() => saveInspiration(token, body), blob ? "Foto enviada." : "Foto removida.");
  };
  async function copy() {
    try { await navigator.clipboard.writeText(location.href.split("?")[0]); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setError("Não foi possível copiar. Copie o endereço da barra do navegador."); }
  }

  const google = "https://calendar.google.com/calendar/render?" + new URLSearchParams({
    action: "TEMPLATE", text: `${profile.name}: ${a.services.join(", ")}`,
    dates: `${stamp(a.starts_at)}/${stamp(a.ends_at)}`, location: profile.address,
  });
  const active = a.status === "confirmed";
  const deposit = active ? a.deposit : null;
  const paying = deposit?.auto && deposit.code ? deposit.due : "";
  useEffect(() => {
    if (!paying) return;
    const timer = setInterval(async () => {
      if (Date.now() > Date.parse(paying) + 60_000) clearInterval(timer);
      const { paid } = await checkPayment(token);
      if (paid) { clearInterval(timer); setDone("Pagamento recebido. Seu horário está confirmado!"); router.refresh(); }
    }, 6000);
    return () => clearInterval(timer);
  }, [paying, token, router]);
  async function copyPix() {
    try { await navigator.clipboard.writeText(deposit!.auto ? deposit!.code! : deposit!.pix_key); setPix(true); setTimeout(() => setPix(false), 2500); }
    catch { setError("Não foi possível copiar. Selecione a chave e copie."); }
  }
  const future = new Date(a.ends_at) > new Date();
  const message = [
    `*Meu horário com ${profile.name}*`,
    `Atendimento: ${a.services.join(", ")}`,
    a.staff && `Com: ${a.staff}`,
    `Quando: ${dateLong(a.starts_at)}, às ${time(a.starts_at)}`,
    `Valor: ${money(a.total_cents)}`,
    profile.address && `Onde: ${profile.address}`,
    deposit && !deposit.claimed && `Falta o sinal de ${money(deposit.cents)}, até ${time(deposit.due)} de ${dateLong(deposit.due)}.`,
    `Ver, remarcar ou cancelar: ${own.link}`,
  ].filter(Boolean).join("\n");
  // Sem o telefone (link aberto depois), o WhatsApp pergunta para qual conversa enviar.
  const toMe = own.phone ? whatsapp(own.phone, message) : `https://wa.me/?text=${encodeURIComponent(message)}`;

  return (
    <>
      <h1>{deposit ? (deposit.claimed && !deposit.auto ? "Aguardando confirmação" : "Falta o sinal") : isNew && active && !done ? "Horário confirmado" : "Seu agendamento"}</h1>
      {done && <p role="status" className="ok mt-4">{done}</p>}
      {deposit && (
        <section className="mt-6 rounded-2xl border-2 border-tinta bg-white p-5">
          {deposit.auto ? (<>
            <p>Para confirmar, pague o sinal de <strong className="font-medium">{money(deposit.cents)}</strong> por Pix <strong className="font-medium">até {time(deposit.due)} de {dateLong(deposit.due)}</strong>. A confirmação aparece sozinha aqui.</p>
            {!deposit.code ? <p className="erro mt-4" role="alert">Não foi possível gerar o Pix agora. Atualize a página ou fale pelo WhatsApp.</p> : (<>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {deposit.qr && <img src={`data:image/png;base64,${deposit.qr}`} alt="QR Code do Pix" width={220} height={220} className="mx-auto mt-4 rounded-xl" />}
              <p className="label mt-4">Pix copia e cola</p>
              <p className="max-h-24 select-all overflow-y-auto break-all rounded-xl bg-creme px-4 py-3 text-sm">{deposit.code}</p>
              <button className="btn mt-3 w-full" onClick={copyPix}>{pix ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}<span aria-live="polite">{pix ? "Código copiado" : "Copiar código Pix"}</span></button>
              <p className="dica mt-3" role="status">Aguardando o pagamento… O valor é descontado do procedimento.</p>
            </>)}
          </>) : deposit.claimed ? (
            <p>Recebemos o seu aviso. Seu horário está guardado e será confirmado assim que o pagamento for conferido.</p>
          ) : (<>
            <p>Para confirmar, pague o sinal de <strong className="font-medium">{money(deposit.cents)}</strong> por Pix <strong className="font-medium">até {time(deposit.due)} de {dateLong(deposit.due)}</strong>. Depois disso o horário é liberado.</p>
            <p className="label mt-4">Chave Pix</p>
            <p className="select-all break-all rounded-xl bg-creme px-4 py-3 font-medium">{deposit.pix_key}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-2" onClick={copyPix}>{pix ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}<span aria-live="polite">{pix ? "Chave copiada" : "Copiar chave"}</span></button>
              <button className="btn" disabled={busy} onClick={() => run(() => claimDeposit(token), "Aviso enviado.")}>{busy ? "Enviando…" : "Já paguei"}</button>
            </div>
            <p className="dica mt-3">O valor é descontado do procedimento. Depois de pagar, toque em "Já paguei" para não perder o horário.</p>
          </>)}
          {!deposit.auto && <a className="link mt-3 inline-flex min-h-11 items-center gap-2 text-sm" target="_blank" rel="noreferrer"
            href={whatsapp(profile.phone, `Olá! Segue o comprovante do sinal do meu horário de ${dateLong(a.starts_at)}, ${time(a.starts_at)}.`)}><MessageCircle className="size-4" aria-hidden />Enviar comprovante pelo WhatsApp</a>}
        </section>
      )}
      <section className="card mt-6">
        <StatusBadge status={deposit ? "pending" : a.status} />
        <p className="mt-3 font-titulo text-xl first-letter:uppercase sm:text-2xl">{dateLong(a.starts_at)}</p>
        <p className="font-titulo text-3xl tabular-nums">{time(a.starts_at)}</p>
        <p className="mt-4">{a.services.join(", ")}</p>
        {a.staff && <p className="dica">Com {a.staff}</p>}
        <p className="dica">{money(a.total_cents)}</p>
        {profile.address && <a href={mapsUrl(profile.address)} target="_blank" rel="noreferrer" className="mt-4 flex gap-2 border-t border-linha pt-4 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-taupe" aria-hidden /><span>{profile.address} <span className="link">Como chegar</span></span></a>}
        {a.notes && <p className="dica mt-3">Observações: {a.notes}</p>}
      </section>

      {active && future && (
        <section className="card mt-4">
          <h2 className="text-lg!">Foto de inspiração <span className="dica font-normal">(opcional)</span></h2>
          <p className="dica mb-3 mt-2">Só a profissional vê.</p>
          <InspirationPicker url={photo} busy={busy} onPick={send} onRemove={() => send(null)} />
        </section>
      )}

      {active && future && !deposit && (
        <section className="card mt-4">
          <h2 className="text-lg!">Salve na sua agenda</h2>
          <p className="dica mt-2">Assim o seu celular lembra você do horário.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a className="btn-2" href={google} target="_blank" rel="noreferrer"><CalendarPlus className="size-4" aria-hidden />Google Agenda</a>
            <a className="btn-2" href={`/agendamento/${token}/calendario`}><CalendarPlus className="size-4" aria-hidden />Apple, Outlook ou outra</a>
          </div>
        </section>
      )}
      {active && future && (
        <section className="mt-4 rounded-2xl bg-creme p-5">
          <p className="text-sm">Guarde o link desta página no seu WhatsApp. É com ele que você consulta, remarca ou cancela.</p>
          <a className="btn mt-3 w-full" href={toMe} target="_blank" rel="noreferrer"><MessageCircle className="size-4" aria-hidden />Enviar para meu WhatsApp</a>
          <button className="btn-2 mt-2 w-full" onClick={copy}>{copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}<span aria-live="polite">{copied ? "Link copiado" : "Copiar link"}</span></button>
        </section>
      )}
      {active && future && account && (
        <section className="card mt-4">
          {account === "saved" ? <p className="text-sm">Este horário está guardado na <Link href={`${base}/meus-agendamentos`} className="link">sua conta</Link>.</p> : (<>
            <h2 className="text-lg!">Guardar na sua conta? <span className="dica font-normal">(opcional)</span></h2>
            <p className="dica mt-2">Seus horários ficam juntos e os dados já vêm preenchidos na próxima vez.</p>
            {account === "in" ? <button className="btn-2 mt-3" onClick={keep}>Guardar na minha conta</button>
              : signing ? <Account base={base} back={`/agendamento/${token}`} onLogged={keep} />
              : <button className="btn-2 mt-3" onClick={() => setSigning(true)}>Criar conta ou entrar</button>}
          </>)}
        </section>
      )}
      {error && <p role="alert" className="erro mt-4">{error}</p>}

      <div className="mt-6 flex flex-wrap gap-2">
        <a className="btn-2" target="_blank" rel="noreferrer"
          href={whatsapp(profile.phone, `Olá! Sobre meu horário de ${dateLong(a.starts_at)}, ${time(a.starts_at)}.`)}><MessageCircle className="size-4" aria-hidden />Falar com o salão</a>
        {(!active || !future) && <Link className="btn-2" href={`${base}/agendar?servicos=${a.service_ids.join(",")}`}><RotateCcw className="size-4" aria-hidden />Agendar de novo</Link>}
      </div>

      {a.can_change && mode === "" && (
        <div className="mt-8 flex gap-6 border-t border-linha pt-6 text-sm">
          <button className="link min-h-11" onClick={() => { setDone(""); setMode("move"); }}>Remarcar</button>
          <button className="link min-h-11 text-perigo" onClick={() => { setDone(""); setMode("cancel"); }}>Cancelar horário</button>
        </div>
      )}
      {active && future && !a.can_change && <p className="dica mt-6">Alterações pelo site vão até {profile.cancel_limit_hours}h antes. Agora, só pelo WhatsApp.</p>}

      {mode === "cancel" && (
        <section className="card mt-8">
          <h2>Cancelar este horário?</h2>
          <label className="mt-4 block"><span className="label">Motivo <span className="font-normal text-taupe">(opcional)</span></span>
            <input className="field" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-perigo" disabled={busy} onClick={() => run(() => cancel(token, reason), "Horário cancelado.")}>{busy ? "Cancelando…" : "Sim, cancelar"}</button>
            <button className="btn-2" disabled={busy} onClick={() => setMode("")}>Manter horário</button>
          </div>
        </section>
      )}
      {mode === "move" && (
        <section className="mt-8 border-t border-linha pt-6">
          <h2>Novo horário</h2>
          <p className="dica mb-5 mt-1">O horário atual só é liberado quando o novo for confirmado.</p>
          {(() => {
            const options = team.filter((m) => a.service_ids.every((i) => m.service_ids.includes(i)));
            return options.length > 1 && <div className="mb-5"><StaffPicker team={options} value={staff || a.staff_id || ""} onChange={(id) => { setStaff(id); setStart(""); }} /></div>;
          })()}
          <SlotPicker key={`${version}-${staff}`} days={profile.max_days_ahead} loadDays={loadDays} loadSlots={loadSlots} value={start} onChange={setStart} />
          <div className="mt-6 flex flex-wrap gap-2">
            <button className="btn" disabled={!start || busy} onClick={() => run(() => reschedule(token, start, staff || undefined), "Horário remarcado.")}>{busy ? "Remarcando…" : start ? `Remarcar para ${time(start)}` : "Escolha um horário"}</button>
            <button className="btn-2" disabled={busy} onClick={() => setMode("")}>Voltar</button>
          </div>
        </section>
      )}
    </>
  );
}
