import { ArrowRight, ArrowUpRight, CalendarDays, CircleUserRound, Clock, MapPin, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import Logo from "@/components/Logo";
import Unavailable from "@/components/Unavailable";
import StickyCta from "@/components/StickyCta";
import { dateLong, duration, mapsUrl, money, time, whatsapp } from "@/lib/format";
import { salonPath } from "@/lib/salon";
import FramePreview from "@/components/FramePreview";
import { frameId } from "@/lib/frames";
import { siteContent } from "@/lib/site";
import { publicData, publicProfile, supabaseServer } from "@/lib/supabase-server";
import type { Service } from "@/lib/types";
import ModeToggle from "@/components/ModeToggle";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const p = await publicProfile();
  const title = `${p.name} | Agendamento online`;
  const { photo_url } = await siteContent();
  return { title, openGraph: { title, locale: "pt_BR", type: "website", ...(photo_url ? { images: [photo_url] } : {}) } };
}

const STEPS = [["Escolha o serviço", "Veja preços e duração de cada procedimento."], ["Marque o horário", "Só aparecem os dias e horas realmente livres."], ["Pronto", "Cadastro opcional. Envie para o seu WhatsApp o link para remarcar ou cancelar."]];

function Title({ over, children }: { over: string; children: React.ReactNode }) {
  return (
    <div className="text-center">
      <p className="sobretitulo">{over}</p>
      <h2 className="mt-2 sm:text-3xl!">{children}</h2>
      <span className="filete mx-auto mt-4" aria-hidden />
    </div>
  );
}

/** As fotos do próprio projeto passam pelo otimizador; as enviadas no painel já chegam reduzidas. */
const remote = (src: string) => !src.startsWith("/");

function ServiceCard({ s, base }: { s: Service; base: string }) {
  return (
    <li className="w-full sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.667rem)]">
      <Link href={`${base}/agendar?servicos=${s.id}`} className="group card flex h-full gap-4 transition hover:-translate-y-0.5 hover:border-areia">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.image_url && <img src={s.image_url} alt="" loading="lazy" className="moldura moldura-mini size-20 shrink-0 rounded-t-full rounded-b-xl object-cover" />}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-titulo text-lg leading-snug">{s.name}</span>
          {s.description && <span className="dica mt-1">{s.description}</span>}
          <span className="mt-auto flex items-end justify-between gap-3 pt-4">
            <span><span className="block text-lg font-medium tabular-nums">{money(s.price_cents)}</span>
              <span className="dica flex items-center gap-1.5"><Clock className="size-3.5" aria-hidden />{duration(s.duration_minutes)}</span></span>
            <span className="grid size-10 shrink-0 place-items-center rounded-full border border-areia transition group-hover:border-tinta group-hover:bg-tinta group-hover:text-white"><ArrowUpRight className="size-4" aria-hidden /></span>
          </span>
        </span>
      </Link>
    </li>
  );
}

export default async function Home() {
  const [{ profile, services }, site] = await Promise.all([publicData(), siteContent()]);
  const { data: next } = await (await supabaseServer()).rpc("next_available", { p: profile.id });
  const main = services.filter((s) => !s.is_addon), addons = services.filter((s) => s.is_addon);
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  const chat = whatsapp(profile.phone, "Olá! Tenho uma dúvida.");
  const base = salonPath(profile);
  if (profile.status === "suspended") return <Unavailable profile={profile} />;
  return (
    <div id="pagina" data-moldura={frameId(site.frame)}>
      <FramePreview />
      <header className="overflow-hidden bg-creme">
        <div className="mx-auto flex max-w-5xl items-center justify-end gap-2 px-5 pt-3">
          <ModeToggle />
          <Link href={`${base}/meus-agendamentos`} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium">
            <CircleUserRound className="size-5" aria-hidden />{user ? "Minha conta" : "Entrar"}
          </Link>
        </div>
        <div className={`mx-auto grid max-w-5xl items-center gap-12 px-5 pb-14 pt-4 md:pb-20 md:pt-10 ${site.photo_url ? "md:grid-cols-[1.1fr_1fr]" : ""}`}>
          <div className={`surge text-center ${site.photo_url ? "md:text-left" : ""}`}>
            <h1><Logo name={profile.name} className={`mx-auto w-full max-w-80 text-4xl md:max-w-md md:text-5xl ${site.photo_url ? "md:mx-0" : ""}`} /></h1>
            {site.headline && <p className="sobretitulo mt-5">{site.headline}</p>}
            <p className="mx-auto mt-4 max-w-md text-lg text-taupe md:mx-0">{site.tagline || "Escolha o serviço, o dia e o horário."}</p>
            <div id="acoes" className="mt-8 flex flex-wrap justify-center gap-3 md:justify-start">
              <Link href={`${base}/agendar`} className="btn min-h-13! px-8! text-base!">Agendar horário <ArrowRight className="size-4" aria-hidden /></Link>
              <Link href={`${base}/meus-agendamentos`} className="btn-2 min-h-13! bg-transparent!">Já tenho horário</Link>
            </div>
            {next && (
              <p className="mx-auto mt-7 flex w-fit items-center gap-3 rounded-2xl bg-white/70 px-4 py-3 text-left text-sm md:mx-0">
                <CalendarDays className="size-5 shrink-0 text-taupe" aria-hidden />
                <span><span className="dica block">Próximo horário livre</span><strong className="block font-medium first-letter:uppercase">{dateLong(next as string)}, {time(next as string)}</strong></span>
              </p>
            )}
          </div>
          {site.photo_url && (
            <div className="surge relative mx-auto w-full max-w-sm pb-8 [animation-delay:120ms] md:max-w-none">
              <div className={`relative ${site.hero_detail_url ? "mr-[14%]" : ""}`}>
                <span className="moldura absolute -inset-3 rounded-t-full rounded-b-4xl border border-areia" aria-hidden />
                <Image src={site.photo_url} unoptimized={remote(site.photo_url)} alt={`Trabalho de ${profile.name}`} width={900} height={1125} preload sizes="(min-width: 768px) 380px, 80vw" className="moldura relative aspect-[4/5] w-full rounded-t-full rounded-b-3xl object-cover shadow-suave" />
              </div>
              {site.hero_detail_url && <Image src={site.hero_detail_url} unoptimized={remote(site.hero_detail_url)} alt="" width={900} height={1125} sizes="(min-width: 768px) 180px, 38vw" className="moldura moldura-detalhe absolute bottom-0 right-0 aspect-square w-[40%] rounded-full border-6 border-creme object-cover" />}
            </div>
          )}
        </div>
      </header>

      <main>
        <section className="border-b border-linha bg-white">
          <ol className="mx-auto grid max-w-5xl gap-6 px-5 py-8 md:grid-cols-3">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border border-areia font-titulo" aria-hidden>{i + 1}</span>
                <span><span className="block font-medium">{title}</span><span className="dica block">{text}</span></span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-5xl px-5 py-16">
          <Title over="O que fazemos">Serviços</Title>
          {main.length === 0 ? <p className="dica mt-8 text-center">Os serviços serão publicados em breve. Fale pelo WhatsApp para agendar.</p>
            : <ul className="mt-10 flex flex-wrap justify-center gap-4">{main.map((s) => <ServiceCard key={s.id} s={s} base={base} />)}</ul>}
          {addons.length > 0 && (
            <div className="mx-auto mt-10 max-w-xl rounded-2xl bg-creme px-6 py-5">
              <h3 className="sobretitulo">Para complementar</h3>
              <ul className="mt-2 divide-y divide-areia/60">
                {addons.map((s) => (
                  <li key={s.id} className="flex items-baseline justify-between gap-4 py-3">
                    <span><span className="font-medium">{s.name}</span>{s.description && <span className="dica block">{s.description}</span>}</span>
                    <span className="shrink-0 text-right tabular-nums">+ {money(s.price_cents)}<span className="dica block">{duration(s.duration_minutes)}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {site.gallery.length > 0 && (
          <section className="bg-creme py-16">
            <div className="mx-auto max-w-5xl px-5">
              <Title over="Portfólio">Trabalhos</Title>
              <ul className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
                {site.gallery.map((src, i) => (
                  <li key={src} className={`moldura group overflow-hidden rounded-b-2xl ${i % 2 ? "rounded-t-2xl md:mt-10" : "rounded-t-full md:mb-10"}`}>
                    <Image src={src} unoptimized={remote(src)} alt={`Trabalho ${i + 1} de ${profile.name}`} width={900} height={1125} sizes="(min-width: 768px) 240px, 50vw" className="aspect-[3/4] w-full object-cover transition duration-700 group-hover:scale-105" />
                  </li>
                ))}
              </ul>
              {profile.instagram && <p className="mt-8 text-center"><a className="btn-2 bg-transparent!" href={`https://www.instagram.com/${profile.instagram}/`} target="_blank" rel="noreferrer">Ver mais no Instagram <ArrowUpRight className="size-4" aria-hidden /></a></p>}
            </div>
          </section>
        )}

        {(site.about_text || site.about_url || site.space_url) && (
          <section className={`mx-auto grid max-w-5xl items-center gap-10 px-5 py-16 md:gap-16 ${site.about_url || site.space_url ? "md:grid-cols-2" : ""}`}>
            {(site.about_url || site.space_url) && (
              <div className="relative mx-auto w-full max-w-sm pb-10">
                <Image src={site.about_url || site.space_url} unoptimized={remote(site.about_url || site.space_url)} alt={site.about_url ? profile.name : "Espaço de atendimento"} width={800} height={800} sizes="(min-width: 768px) 320px, 80vw" className="moldura mr-[12%] aspect-[4/5] w-[88%] rounded-t-full rounded-b-3xl object-cover" />
                {site.about_url && site.space_url && <Image src={site.space_url} unoptimized={remote(site.space_url)} alt="Espaço de atendimento" width={900} height={1125} sizes="160px" className="moldura absolute bottom-0 right-0 aspect-[4/5] w-[42%] rounded-2xl border-6 border-papel object-cover" />}
              </div>
            )}
            <div className={`text-center ${site.about_url || site.space_url ? "md:text-left" : ""}`}>
              <p className="sobretitulo">Quem vai te atender</p>
              <h2 className="mt-2 sm:text-3xl!">{site.about_title || profile.name}</h2>
              <span className={`filete mx-auto mt-4 ${site.about_url || site.space_url ? "md:mx-0" : ""}`} aria-hidden />
              {site.about_text && <p className="mt-5 whitespace-pre-line text-taupe">{site.about_text}</p>}
            </div>
          </section>
        )}

        <section className="mx-auto grid max-w-5xl gap-4 px-5 pb-16 md:grid-cols-[1fr_1.4fr]">
          <div className="card p-6!">
            <h2 className="text-lg!">Contato</h2>
            <ul className="mt-4 space-y-4">
              {profile.address && <li><a className="flex gap-3" href={mapsUrl(profile.address)} target="_blank" rel="noreferrer"><MapPin className="mt-1 size-4 shrink-0 text-taupe" aria-hidden /><span>{profile.address}<span className="link block text-sm">Ver no mapa</span></span></a></li>}
              <li><a className="flex gap-3" href={chat} target="_blank" rel="noreferrer"><MessageCircle className="mt-1 size-4 shrink-0 text-taupe" aria-hidden /><span className="link">Falar no WhatsApp</span></a></li>
              {profile.instagram && <li className="pl-7"><a className="link break-all" href={`https://www.instagram.com/${profile.instagram}/`} target="_blank" rel="noreferrer">@{profile.instagram}</a></li>}
            </ul>
          </div>
          {profile.policy_text && <div className="card p-6!"><h2 className="text-lg!">Informações importantes</h2><p className="dica mt-4 whitespace-pre-line">{profile.policy_text}</p></div>}
        </section>
      </main>

      <footer className="faixa-escura bg-tinta pb-24 text-white md:pb-0">
        <div className="mx-auto max-w-5xl px-5 py-14 text-center">
          <Logo name={profile.name} className="mx-auto w-52 text-2xl" />
          {site.footer_text && <p className="mt-6 text-white/80">{site.footer_text}</p>}
          <Link href={`${base}/agendar`} className="botao-inverso mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-8 text-sm font-medium text-tinta transition hover:bg-creme">Escolher meu horário <ArrowRight className="size-4" aria-hidden /></Link>
          <p className="mt-10 border-t border-white/15 pt-6 text-sm"><Link className="text-white/75 underline underline-offset-4 hover:text-white" href={`${base}/privacidade`}>Privacidade</Link></p>
        </div>
      </footer>
      <StickyCta base={base} />
    </div>
  );
}
