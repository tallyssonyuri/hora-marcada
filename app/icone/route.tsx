import { ImageResponse } from "next/og";
import { publicProfile } from "@/lib/supabase-server";
import { THEMES, themeId } from "@/lib/themes";

export const dynamic = "force-dynamic";

/** Ícone de quem ainda não enviou o seu: as iniciais do salão nas cores dele. */
export async function GET() {
  const p = await publicProfile().catch(() => null);
  const [background, , , color] = THEMES.find((t) => t.id === themeId(p?.theme))!.colors;
  const initials = (p?.name ?? "Agenda").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background, color, fontSize: 220 }}>{initials}</div>,
    { width: 512, height: 512 },
  );
}
