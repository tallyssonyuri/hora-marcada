import type { Metadata, Viewport } from "next";
import { Cinzel, Roboto } from "next/font/google";
import ThemePreview from "@/components/ThemePreview";
import { siteUrl } from "@/lib/mail";
import { salonPath } from "@/lib/salon";
import { publicProfile } from "@/lib/supabase-server";
import { DARK_PAPER, THEMES, themeId } from "@/lib/themes";
import "./globals.css";

const titulo = Cinzel({ subsets: ["latin", "latin-ext"], variable: "--fonte-titulo" });
const texto = Roboto({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "700"], variable: "--fonte-texto" });

// Roda antes da primeira pintura, para a tela não piscar clara. A escolha da pessoa vale mais que a do aparelho.
const MODE = `try{var m=localStorage.getItem("modo");document.documentElement.dataset.modo=m||(matchMedia("(prefers-color-scheme: dark)").matches?"escuro":"claro")}catch(e){}`;

// Se o banco estiver fora do ar, a página de erro ainda precisa abrir.
const salon = () => publicProfile().catch(() => null);

export async function generateMetadata(): Promise<Metadata> {
  const p = await salon();
  const base = p ? salonPath(p) : "";
  const icon = p?.icon_url || `${base}/icone`;
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: "Agendamento online", template: "%s" },
    description: "Escolha o serviço, o dia e o horário. Agende em poucos minutos.",
    formatDetection: { telephone: false },
    manifest: `${base}/manifest.webmanifest`,
    icons: { icon, apple: icon },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const theme = themeId((await salon())?.theme);
  return {
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: THEMES.find((t) => t.id === theme)!.colors[0] },
      { media: "(prefers-color-scheme: dark)", color: DARK_PAPER[theme] },
    ],
    viewportFit: "cover",
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = themeId((await salon())?.theme);
  return (
    <html lang="pt-BR" className={`${titulo.variable} ${texto.variable}`} data-tema={theme} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: MODE }} /></head>
      <body>{children}<ThemePreview saved={theme} /></body>
    </html>
  );
}
