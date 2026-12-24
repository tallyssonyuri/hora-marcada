"use client";
import { ImagePlus } from "lucide-react";
import { useState } from "react";
import { shrink } from "@/lib/shrink";
import { supabaseBrowser } from "@/lib/supabase-browser";

export default function PhotoField({ name, value, folder, label, keepPng }: { name: string; value: string; folder: string; label: string; keepPng?: boolean }) {
  const [url, setUrl] = useState(value);
  const [state, setState] = useState<"" | "busy" | "error">("");
  async function pick(file?: File) {
    if (!file) return;
    setState("busy");
    try {
      // O logo precisa do fundo transparente, que se perde em JPEG.
      const type = keepPng ? "image/png" : "image/jpeg";
      const blob = await shrink(file, 1400, 0.85, type);
      const bucket = supabaseBrowser().storage.from("fotos");
      const path = `${folder}/${crypto.randomUUID()}.${keepPng ? "png" : "jpg"}`;
      const { error } = await bucket.upload(path, blob, { contentType: type, cacheControl: "31536000" });
      if (error) throw error;
      setUrl(bucket.getPublicUrl(path).data.publicUrl); setState("");
    } catch (e) { console.error(e); setState("error"); }
  }
  return (
    <div>
      <span className="label">{label}</span>
      <input type="hidden" name={name} value={url} />
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={`${label} atual`} className={`size-20 rounded-xl ${keepPng ? "bg-creme object-contain p-1" : "object-cover"}`} /> : <span className="grid size-20 place-items-center rounded-xl bg-creme text-taupe"><ImagePlus className="size-6" aria-hidden /></span>}
        <div className="flex flex-wrap gap-2">
          <label className="btn-2 cursor-pointer focus-within:outline-2 focus-within:outline-taupe">{state === "busy" ? "Enviando…" : url ? "Trocar foto" : "Escolher foto"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={state === "busy"} onChange={(e) => pick(e.target.files?.[0])} /></label>
          {url && <button type="button" className="btn-2" onClick={() => setUrl("")}>Remover</button>}
        </div>
      </div>
      <p className={`mt-2 text-sm ${state === "error" ? "text-perigo" : "text-taupe"}`} role={state === "error" ? "alert" : undefined}>
        {state === "error" ? "Não foi possível enviar. Use uma imagem JPG, PNG ou WebP e tente de novo." : "Depois de escolher, toque em Salvar."}</p>
    </div>
  );
}
