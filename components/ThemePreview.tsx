"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { THEMES, themeId, type ThemeId } from "@/lib/themes";

/** Prévia das cores: só aparece para quem abre um link com ?tema=. Não muda nada para as clientes. */
export default function ThemePreview({ saved }: { saved: ThemeId }) {
  const [preview, setPreview] = useState<ThemeId>();
  const admin = usePathname().startsWith("/admin");
  useEffect(() => {
    const asked = new URLSearchParams(location.search).get("tema") ?? sessionStorage.getItem("tema");
    if (asked) setPreview(themeId(asked));
  }, []);
  useEffect(() => {
    document.documentElement.dataset.tema = preview ?? saved;
    if (preview) sessionStorage.setItem("tema", preview);
  }, [preview, saved]);
  if (!preview || admin) return null;
  return (
    <div role="group" aria-label="Prévia de cores" className="fixed inset-x-3 bottom-24 z-50 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-0.5 whitespace-nowrap rounded-full md:bottom-4 border border-linha bg-white p-1.5 shadow-suave">
      {THEMES.map((t) => (
        <button key={t.id} type="button" aria-label={t.name} title={t.name} aria-pressed={preview === t.id} onClick={() => setPreview(t.id)}
          className={`flex min-h-9 min-w-9 items-center justify-center gap-2 rounded-full text-xs lg:px-2.5 ${preview === t.id ? "bg-creme font-medium" : ""}`}>
          <span className="size-5 rounded-full border border-black/10 lg:size-4" style={{ background: t.colors[2] }} aria-hidden /><span className="hidden lg:inline">{t.name}</span>
        </button>
      ))}
      <button type="button" className="min-h-9 px-2 text-xs text-taupe" aria-label="Fechar prévia"
        onClick={() => { sessionStorage.removeItem("tema"); setPreview(undefined); history.replaceState(null, "", location.pathname); }}>✕</button>
    </div>
  );
}
