"use client";
import { useState } from "react";
import { newLink } from "@/app/admin/actions";

export default function LinkButton({ id }: { id: string }) {
  const [url, setUrl] = useState("");
  if (url) return <input className="field" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link da cliente" />;
  return (
    <button className="btn-2" onClick={async () => {
      const token = await newLink(id);
      setUrl(token ? `${location.origin}/agendamento/${token}` : "Não foi possível gerar o link");
    }}>Novo link</button>
  );
}
