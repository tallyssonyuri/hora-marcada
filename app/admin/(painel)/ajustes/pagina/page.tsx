import Link from "next/link";
import BackLink from "@/components/BackLink";
import Flash from "@/components/Flash";
import GalleryField from "@/components/GalleryField";
import PhotoField from "@/components/PhotoField";
import Submit from "@/components/Submit";
import { salonPath } from "@/lib/salon";
import { publicProfile, requireAdmin } from "@/lib/supabase-server";
import { savePage } from "../../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const { data: p, error } = await db.from("professionals").select("*").eq("id", pid).single();
  if (error) throw new Error("Falha ao carregar a página inicial");
  const back = <BackLink href="/admin/ajustes" label="Ajustes" />;
  if (p.gallery === undefined) return <>{back}<h1>Página inicial</h1><p className="dica mt-3">Para editar a página, falta rodar a atualização 0011 no banco.</p></>;
  const text = (name: string, label: string, max: number, placeholder = "") => (
    <label className="block"><span className="label">{label}</span><input className="field" name={name} maxLength={max} defaultValue={p[name]} placeholder={placeholder} /></label>
  );
  return (
    <>
      {back}
      <h1>Página inicial</h1>
      <p className="dica mt-2">O que você deixar em branco não aparece. <Link className="link" href={salonPath(await publicProfile()) || "/"} target="_blank">Ver o site</Link></p>
      <Flash {...q} />
      <form action={savePage} className="mt-6 space-y-10">
        <section className="space-y-4">
          <h2>Marca</h2>
          <PhotoField name="logo_url" value={p.logo_url} folder={pid} label="Logo" keepPng />
          <p className="dica">Use um PNG com fundo transparente. Ele aparece na cor do site. Sem logo, mostramos o seu nome.</p>
          {p.icon_url !== undefined && (<>
            <PhotoField name="icon_url" value={p.icon_url} folder={pid} label="Ícone do app" keepPng />
            <p className="dica">Imagem quadrada, usada na aba do navegador e no celular. Sem ela, mostramos as suas iniciais.</p>
          </>)}
        </section>
        <section className="space-y-4">
          <h2>Topo</h2>
          {text("headline", "Linha acima da apresentação", 60, "Ex.: Atendimento no Centro")}
          {text("tagline", "Frase de apresentação", 160)}
          <PhotoField name="photo_url" value={p.photo_url} folder={pid} label="Foto principal" />
          <PhotoField name="hero_detail_url" value={p.hero_detail_url} folder={pid} label="Foto redonda de detalhe" />
        </section>
        <section>
          <h2 className="mb-4">Trabalhos</h2>
          <GalleryField value={p.gallery} folder={pid} />
        </section>
        <section className="space-y-4">
          <h2>Quem atende</h2>
          {text("about_title", "Título", 60, "Ex.: Atendimento individual")}
          <label className="block"><span className="label">Texto</span><textarea className="field" rows={5} name="about_text" maxLength={600} defaultValue={p.about_text} /></label>
          <PhotoField name="about_url" value={p.about_url} folder={pid} label="Sua foto" />
          <PhotoField name="space_url" value={p.space_url} folder={pid} label="Foto do espaço" />
        </section>
        <section className="space-y-4">
          <h2>Rodapé</h2>
          {text("footer_text", "Chamada antes do botão de agendar", 80)}
        </section>
        <Submit className="btn w-full sm:w-auto">Salvar página</Submit>
      </form>
    </>
  );
}
