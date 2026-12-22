import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Hora Marcada", description: "Agende seu horário online." };
export const viewport: Viewport = { themeColor: "#5c2e3e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=Manrope:wght@400;600&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
