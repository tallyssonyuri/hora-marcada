"use client";
import { Moon, Sun } from "lucide-react";

/** Alterna claro e escuro e guarda a escolha no aparelho. Sem escolha, vale a configuração dele (ver app/layout.tsx). */
export default function ModeToggle() {
  return (
    <button type="button" aria-label="Alternar modo escuro" title="Claro ou escuro" className="grid size-11 shrink-0 place-items-center rounded-full text-taupe hover:text-tinta"
      onClick={() => {
        const root = document.documentElement, next = root.dataset.modo === "escuro" ? "claro" : "escuro";
        root.dataset.modo = next;
        try { localStorage.setItem("modo", next); } catch { /* navegação privada: vale só nesta página */ }
      }}>
      <Moon className="so-claro size-5" aria-hidden /><Sun className="so-escuro size-5" aria-hidden />
    </button>
  );
}
