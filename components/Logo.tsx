import { siteContent } from "@/lib/site";

/**
 * Assinatura do salão. A imagem (PNG de fundo transparente) é usada como máscara, então acompanha a cor do texto.
 * Sem imagem, mostra o nome na fonte dos títulos. Defina a largura em className.
 */
export default async function Logo({ name, className = "" }: { name: string; className?: string }) {
  const { logo_url } = await siteContent();
  if (!logo_url) return <span className={`block font-titulo leading-tight ${className}`}>{name}</span>;
  return <span role="img" aria-label={name} className={`logo ${className}`} style={{ maskImage: `url("${encodeURI(logo_url)}")` }} />;
}
