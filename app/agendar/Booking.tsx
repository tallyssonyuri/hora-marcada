"use client";
import PhoneField from "@/components/PhoneField";
import { salonPath } from "@/lib/salon";
import { ArrowLeft, Clock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { book, saveInspiration } from "@/app/actions";
import InspirationPicker from "@/components/InspirationPicker";
import BirthdayField from "@/components/BirthdayField";
import Account from "@/components/Account";
import SlotPicker from "@/components/SlotPicker";
import Turnstile, { TURNSTILE_KEY } from "@/components/Turnstile";
import { dateLong, duration, errorText, money, brDate, phoneLabel, time, whatsapp } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase-browser";
import StaffPicker from "@/components/StaffPicker";
import type { Conflict, Profile, Service, TeamMember } from "@/lib/types";
import ModeToggle from "@/components/ModeToggle";

const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
const STEPS = ["Serviços", "Dia e horário", "Seus dados", "Confirmação"];

export default function Booking({ profile, services, conflicts, initial, account, team }: {
  profile: Profile; services: Service[]; conflicts: Conflict[]; initial: string[]; team: TeamMember[];
  account: { email: string; name: string; phone: string; birthday: string } | null;
}) {
  const router = useRouter();
  const base = salonPath(profile);
  const db = useMemo(supabaseBrowser, []);
  const [token] = useState(newToken); // o mesmo token em cliques repetidos evita reserva duplicada
  const [step, setStep] = useState(1);
  const [ids, setIds] = useState<string[]>(initial);
  const [start, setStart] = useState("");
  const [staff, setStaff] = useState(""); // vazio: sem preferência
  const [form, setForm] = useState({ name: "", phone: "", birthday: "", promos: false, email: "", notes: "", accept: false, website: "" });
  const [login, setLogin] = useState(false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [captcha, setCaptcha] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0);
  const [ready, setReady] = useState(false); // evita toques antes de a página terminar de carregar
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => setReady(true), []);
  // Com a conta aberta, preenche o que ainda está em branco.
  const { email: savedEmail = "", name: savedName = "", phone: savedPhone = "", birthday: savedBirthday = "" } = account ?? {};
  useEffect(() => {
    setForm((f) => ({ ...f, name: f.name || savedName, phone: f.phone || phoneLabel(savedPhone), email: f.email || savedEmail, birthday: f.birthday || savedBirthday }));
  }, [savedEmail, savedName, savedPhone, savedBirthday]);
  useEffect(() => { if (step > 1) title.current?.focus(); window.scrollTo(0, 0); }, [step]);

  const chosen = services.filter((s) => ids.includes(s.id));
  const total = chosen.reduce((n, s) => n + s.price_cents, 0);
  const minutes = chosen.reduce((n, s) => n + s.duration_minutes, 0);
  const clash = (s: Service) => services.find((o) => ids.includes(o.id) && conflicts.some((c) => (c.a === s.id && c.b === o.id) || (c.b === s.id && c.a === o.id)));

  // Só quem faz todos os serviços escolhidos. Com uma só, não há o que perguntar.
  const eligible = team.filter((m) => ids.every((i) => m.service_ids.includes(i)));
  const nobody = team.length > 0 && ids.length > 0 && eligible.length === 0;
  const who = eligible.find((m) => m.id === staff);

  const loadDays = useCallback(async (d_from: string, d_to: string) => {
    void version; // recarrega depois de um conflito
    const { data, error } = await db.rpc("available_days", { p: profile.id, ids, d_from, d_to, ...(staff ? { p_staff: staff } : {}) });
    return error ? null : (data as string[]);
  }, [db, profile.id, ids, staff, version]);
  const loadSlots = useCallback(async (d: string) => {
    void version;
    const { data, error } = await db.rpc("available_slots", { p: profile.id, ids, d, ...(staff ? { p_staff: staff } : {}) });
    return error ? null : (data as string[]);
  }, [db, profile.id, ids, staff, version]);

  function toggle(s: Service) {
    setStart(""); setStaff("");
    setIds((cur) => {
      if (cur.includes(s.id)) return cur.filter((i) => i !== s.id);
      if (!profile.allow_multiple && !s.is_addon) return [...cur.filter((i) => services.find((x) => x.id === i)?.is_addon), s.id];
      return [...cur, s.id];
    });
  }

  async function confirm() {
    setSending(true); setError("");
    const { accept, ...data } = form;
    let code: string | undefined;
    try { code = (await book({ ...data, accept: accept as true, website: data.website as "", p: profile.id, ids, start, token, captcha, staff: staff || undefined })).error; }
    catch { code = "network"; }
    // Só para montar o link do WhatsApp na próxima tela; o telefone não vai no endereço.
    if (!code) try { sessionStorage.setItem(`zap:${token}`, data.phone); } catch {}
    // O horário já está marcado: se a foto falhar, dá para enviar de novo na próxima tela.
    if (!code && photo) {
      const body = new FormData(); body.set("photo", photo.blob, "foto.jpg");
      try { await saveInspiration(token, body); } catch (e) { console.error(e); }
    }
    if (!code) return router.push(`/agendamento/${token}?novo=1`);
    setSending(false); setCaptcha("");
    setError(code === "network" ? "A conexão falhou. Tente de novo: não há risco de reservar duas vezes." : errorText(code));
    setVersion((v) => v + 1);
    if (code === "slot_unavailable") { setStart(""); setStep(2); }
  }

  const phoneOk = /^(55)?[1-9]\d{9,10}$/.test(form.phone.replace(/\D/g, ""));
  const emailOk = form.email.trim() === "" || /^\S+@\S+\.\S+$/.test(form.email.trim());
  const birthdayOk = !!form.birthday;
  const valid = [chosen.some((s) => !s.is_addon) && !nobody, !!start, form.name.trim().length > 1 && phoneOk && emailOk && birthdayOk, form.accept && (!TURNSTILE_KEY || !!captcha)][step - 1];
  const heading = (text: string) => <h1 ref={title} tabIndex={-1} className="outline-none!">{text}</h1>;

  const option = (s: Service) => {
    const on = ids.includes(s.id), other = on ? undefined : clash(s);
    return (
      <li key={s.id}>
        <label className={`card flex items-center gap-4 p-4! transition ${other ? "opacity-60" : "cursor-pointer hover:border-areia"} has-checked:border-tinta has-checked:bg-creme/60 has-checked:ring-1 has-checked:ring-tinta`}>
          <input type="checkbox" disabled={!ready || !!other} checked={on} onChange={() => toggle(s)} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {s.image_url && <img src={s.image_url} alt="" loading="lazy" className="size-14 rounded-t-full rounded-b-lg object-cover" />}
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3"><span className="font-medium">{s.name}</span><span className="shrink-0 tabular-nums">{s.is_addon && "+ "}{money(s.price_cents)}</span></span>
            {s.description && <span className="dica block">{s.description}</span>}
            <span className="dica block">{other ? `Não combina com ${other.name}` : duration(s.duration_minutes)}</span>
          </span>
        </label>
      </li>
    );
  };
  const main = services.filter((s) => !s.is_addon), addons = services.filter((s) => s.is_addon);

  return (
    <>
      <header className="border-b border-linha bg-white">
        <div className="mx-auto flex min-h-16 max-w-2xl items-center justify-between px-4">
          {step === 1 ? <Link href={base || "/"} className="btn-2 pl-3! pr-5!"><ArrowLeft className="size-4" aria-hidden />Início</Link>
            : <button className="btn-2 pl-3! pr-5!" disabled={sending} onClick={() => { setError(""); setStep(step - 1); }}><ArrowLeft className="size-4" aria-hidden />Voltar</button>}
          <div className="flex items-center gap-2"><p className="dica">Passo {step} de 4<span className="sr-only">: {STEPS[step - 1]}</span></p><ModeToggle /></div>
        </div>
        <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-4" aria-hidden>
          {STEPS.map((s, i) => <span key={s} className={`h-1 rounded-full transition-colors ${i < step ? "bg-tinta" : "bg-linha"}`} />)}
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-40 pt-8">
        {error && <p role="alert" className="erro mb-5">{error} {/salão/.test(error) && <a className="link" href={whatsapp(profile.phone, "Olá! Quero agendar um horário.")} target="_blank" rel="noreferrer">Abrir WhatsApp</a>}</p>}

        {step === 1 && (<>
          {heading("O que vamos fazer?")}
          <p className="dica mt-2">{profile.allow_multiple ? "Escolha um ou mais serviços." : "Escolha um serviço e, se quiser, complementos."}</p>
          <ul className="mt-6 space-y-3">{main.map(option)}</ul>
          {addons.length > 0 && (<><h2 className="mt-8 text-lg!">Complementos</h2><ul className="mt-3 space-y-3">{addons.map(option)}</ul></>)}
          {nobody && <p role="alert" className="erro mt-6">Nenhuma profissional faz todos esses serviços juntos. Marque um de cada vez.</p>}
        </>)}

        {step === 2 && (<>
          {heading("Escolha o horário")}
          {eligible.length > 1 && <StaffPicker team={eligible} value={staff} anyLabel="Sem preferência" onChange={(id) => { setStaff(id); setStart(""); }} />}
          <div className="mt-6"><SlotPicker key={`${version}-${staff}`} days={profile.max_days_ahead} loadDays={loadDays} loadSlots={loadSlots} value={start} onChange={setStart} /></div>
        </>)}

        {step === 3 && (<>
          {heading("Seus dados")}
          {account ? <p className="dica mt-2 break-words">Conta aberta: {account.email}</p> : (
            <div className="mt-4 rounded-2xl bg-creme px-5 py-3">
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm" aria-expanded={login} onClick={() => setLogin(!login)}>
                <span>Já tem conta? <span className="link font-medium">Entrar</span></span><span className="dica">opcional</span>
              </button>
              {login && <Account base={base} login back={`/agendar?servicos=${ids.join(",")}`} />}
            </div>
          )}
          <p className="dica mt-4"><span className="text-perigo" aria-hidden>*</span> campos obrigatórios</p>
          <form className="mt-4 space-y-5" onSubmit={(e) => { e.preventDefault(); if (valid) setStep(4); }}>
            <label className="block"><span className="label">Nome</span>
              <input className="field" autoComplete="name" maxLength={80} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="block"><span className="label">WhatsApp com DDD</span>
              <PhoneField required value={form.phone} onChange={(phone) => setForm((f) => ({ ...f, phone }))} /></label>
            <label className="block"><span className="label">Data de aniversário</span>
              <BirthdayField required value={form.birthday} onChange={(birthday) => setForm((f) => ({ ...f, birthday }))} /></label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={form.promos} onChange={(e) => setForm({ ...form, promos: e.target.checked })} />
              <span>Quero receber promoções e mimos de aniversário pelo WhatsApp.</span></label>
            <label className="block"><span className="label">E-mail <span className="font-normal text-taupe">(opcional)</span></span>
              <input className="field" type="email" autoComplete="email" maxLength={200} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <span className="dica mt-1.5 block">Você recebe a confirmação e recupera o link se perder.</span></label>
            <label className="block"><span className="label">Observações <span className="font-normal text-taupe">(opcional)</span></span>
              <textarea className="field" rows={3} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              <span className="dica mt-1.5 block">Não inclua informações de saúde aqui. Se tiver alergia, conte pessoalmente ou pelo WhatsApp.</span></label>
            <div><span className="label">Foto de inspiração <span className="font-normal text-taupe">(opcional)</span></span>
              <InspirationPicker url={photo?.url ?? ""} onPick={(blob) => setPhoto({ blob, url: URL.createObjectURL(blob) })} onRemove={() => setPhoto(null)} />
              <span className="dica mt-1.5 block">Tem um modelo que você quer? Envie para a profissional se preparar.</span></div>
            <input className="hidden" name="website" tabIndex={-1} autoComplete="off" aria-hidden value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            <button className="hidden">Continuar</button>
          </form>
        </>)}

        {step === 4 && (<>
          {heading("Confira e confirme")}
          <div className="faixa-escura mt-6 rounded-t-2xl bg-tinta px-5 py-5 text-center text-white">
            <p className="text-xs uppercase tracking-[0.18em] text-white/70">Seu horário</p>
            <p className="mt-2 font-titulo text-4xl tabular-nums">{time(start)}</p>
            <p className="mt-1 first-letter:uppercase">{dateLong(start)}</p>
          </div>
          <dl className="card divide-y divide-linha rounded-t-none! py-1!">
            {[["Serviços", chosen.map((s) => s.name).join(", ")],
              ["Profissional", eligible.length > 1 ? who?.name ?? "Sem preferência" : ""], ["Onde", profile.address], ["Nome", form.name], ["WhatsApp", form.phone], ["Aniversário", brDate(form.birthday)], ["E-mail", form.email], ["Foto", photo ? "Anexada" : ""], ["Total", money(total)]].map(([label, value]) => value && (
              <div key={label as string} className="grid grid-cols-[6rem_1fr] gap-3 py-3"><dt className="dica">{label}</dt><dd className="break-words">{value}</dd></div>
            ))}
          </dl>
          {!!profile.deposit_cents && total > 0 && (
            <p className="mt-6 rounded-2xl bg-creme px-5 py-4 text-sm">Para confirmar, você vai pagar um <strong className="font-medium">sinal de {money(Math.min(profile.deposit_cents, total))} por Pix em até {duration(profile.deposit_minutes ?? 60)}</strong>. O Pix aparece na próxima tela. O valor é descontado do procedimento.</p>
          )}
          {profile.policy_text && <section className="mt-6"><h2 className="text-lg!">Política de atendimento</h2><p className="dica mt-2 whitespace-pre-line">{profile.policy_text}</p></section>}
          <label className="mt-5 flex items-start gap-3 text-sm">
            <input type="checkbox" checked={form.accept} onChange={(e) => setForm({ ...form, accept: e.target.checked })} />
            <span>Li e aceito a política de atendimento e a <Link href={`${base}/privacidade`} target="_blank" className="link">política de privacidade</Link>. <span className="text-perigo" aria-hidden>*</span></span>
          </label>
          {TURNSTILE_KEY && <Turnstile key={version} onToken={setCaptcha} />}
        </>)}
      </main>

      <div className="barra">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
          <p className="min-w-0 text-sm" aria-live="polite">
            {chosen.length === 0 ? <span className="dica">Nenhum serviço</span> : (<>
              <span className="block text-base font-medium tabular-nums">{money(total)}</span>
              <span className="dica flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{duration(minutes)}</span></>)}
          </p>
          <button className="btn min-w-40" disabled={!valid || sending} onClick={() => (step === 4 ? confirm() : setStep(step + 1))}>
            {step === 4 ? (sending ? "Confirmando…" : "Confirmar horário") : "Continuar"}
          </button>
        </div>
      </div>
    </>
  );
}
