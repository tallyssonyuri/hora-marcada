"use client";
import { useState } from "react";
import { newLink } from "@/app/admin/actions";
import { whatsapp } from "@/lib/format";

export default function LinkButton({ id, phone, name }: { id: string; phone?: string; name: string }) {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"" | "busy" | "error">("");
  if (url) return (
    <div className="w-full space-y-2">
      <input className="field" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link da cliente" />
      {phone && <a className="btn-2" target="_blank" rel="noreferrer" href={whatsapp(phone, `Olá, ${name}! Este é o link do seu agendamento: ${url}`)}>Enviar pelo WhatsApp</a>}
      <p className="dica">O link anterior deixou de funcionar.</p>
    </div>
  );
  return (
    <button type="button" className="btn-2" disabled={state === "busy"} onClick={async () => {
      setState("busy");
      const token = await newLink(id).catch(() => null);
      if (token) setUrl(`${location.origin}/agendamento/${token}`); else setState("error");
    }}>{state === "busy" ? "Gerando…" : state === "error" ? "Falhou. Tentar de novo" : "Gerar link da cliente"}</button>
  );
}
