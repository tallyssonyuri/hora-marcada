"use client";
import { Check, Copy, MessageCircle } from "lucide-react";
import { useState } from "react";

/** Gera um convite e mostra o link uma única vez, para enviar a quem vai entrar no painel. */
export default function InviteLink({ create, label }: { create: () => Promise<{ link?: string; error?: string }>; label: string }) {
  const [state, setState] = useState<{ link?: string; error?: string }>({});
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  async function run() {
    setBusy(true); setCopied(false);
    try { setState(await create()); } catch { setState({ error: "A conexão falhou. Tente de novo." }); }
    setBusy(false);
  }
  return (
    <div>
      <button type="button" className="btn-2" disabled={busy} onClick={run}>{busy ? "Gerando…" : label}</button>
      {state.error && <p role="alert" className="erro mt-3">{state.error}</p>}
      {state.link && (
        <div className="mt-3 rounded-xl bg-creme p-4">
          <p className="select-all break-all text-sm">{state.link}</p>
          <p className="dica mt-2">Vale por 7 dias e uma única vez. Quem tiver o link entra no painel, então envie só para a pessoa certa.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-2" onClick={() => navigator.clipboard.writeText(state.link!).then(() => setCopied(true), () => {})}>{copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{copied ? "Copiado" : "Copiar"}</button>
            <a className="btn-2" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Seu convite para o painel: ${state.link}`)}`}><MessageCircle className="size-4" aria-hidden />WhatsApp</a>
          </div>
        </div>
      )}
    </div>
  );
}
