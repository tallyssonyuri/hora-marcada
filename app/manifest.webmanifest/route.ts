import { salonPath } from "@/lib/salon";
import { publicProfile } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/** Nome, ícone e endereço inicial do app instalado, conforme o salão. */
export async function GET() {
  const p = await publicProfile().catch(() => null);
  const base = p ? salonPath(p) : "";
  const name = p?.name ?? "Agendamento";
  const icon = p?.icon_url || `${base}/icone`;
  return Response.json({
    id: base || "/", name, short_name: name.split(" ")[0], start_url: base || "/", scope: "/", display: "standalone", lang: "pt-BR",
    background_color: "#faf9f7", theme_color: "#faf9f7",
    icons: [{ src: icon, sizes: "512x512", type: "image/png" }],
  }, { headers: { "content-type": "application/manifest+json" } });
}
