import type { Metadata, Viewport } from "next";
import { Cinzel, Roboto } from "next/font/google";
import ThemePreview from "@/components/ThemePreview";
import { siteUrl } from "@/lib/mail";
import { publicProfile } from "@/lib/supabase-server";
import { themeId } from "@/lib/themes";
import "./globals.css";

const titulo = Cinzel({ subsets: ["latin", "latin-ext"], variable: "--fonte-titulo" });
const texto = Roboto({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "700"], variable: "--fonte-texto" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Agendamento online", template: "%s" },
  description: "Escolha o serviço, o dia e o horário. Agende em poucos minutos.",
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#faf9f7", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Se o banco estiver fora do ar, a página de erro ainda precisa abrir.
  const theme = themeId(await publicProfile().then((p) => p.theme, () => undefined));
  return (
    <html lang="pt-BR" className={`${titulo.variable} ${texto.variable}`} data-tema={theme} suppressHydrationWarning>
      <body>{children}<ThemePreview saved={theme} /></body>
    </html>
  );
}
