"use client";
import { ArrowLeft, ArrowRight, ImagePlus, X } from "lucide-react";
import { useState } from "react";
import { shrink } from "@/lib/shrink";
import { supabaseBrowser } from "@/lib/supabase-browser";

const MAX = 8;
const tool = "grid size-9 place-items-center rounded-full bg-white/90 text-tinta disabled:opacity-40";

/** Fotos do portfólio: incluir, tirar e mudar a ordem. Vale depois de salvar. */
export default function GalleryField({ value, folder }: { value: string[]; folder: string }) {
  const [list, setList] = useState(value);
  const [state, setState] = useState<"" | "busy" | "error">("");

  async function add(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []).slice(0, MAX - list.length);
    input.value = "";
    if (!files.length) return;
    setState("busy");
    try {
      const bucket = supabaseBrowser().storage.from("fotos");
      for (const file of files) {
        const path = `${folder}/${crypto.randomUUID()}.jpg`;
        const { error } = await bucket.upload(path, await shrink(file), { contentType: "image/jpeg", cacheControl: "31536000" });
        if (error) throw error;
        setList((l) => [...l, bucket.getPublicUrl(path).data.publicUrl]);
      }
      setState("");
    } catch (e) { console.error(e); setState("error"); }
  }
  const move = (i: number, to: number) => setList((l) => { const next = [...l]; [next[i], next[to]] = [next[to], next[i]]; return next; });

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {list.map((url, i) => (
          <li key={url} className="relative overflow-hidden rounded-xl">
            <input type="hidden" name="gallery" value={url} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Foto ${i + 1} do portfólio`} className="aspect-[3/4] w-full object-cover" />
            <div className="absolute inset-x-1 bottom-1 flex justify-between">
              <button type="button" className={tool} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Mover a foto ${i + 1} para antes`}><ArrowLeft className="size-4" /></button>
              <button type="button" className={`${tool} text-perigo!`} onClick={() => setList((l) => l.filter((u) => u !== url))} aria-label={`Tirar a foto ${i + 1}`}><X className="size-4" /></button>
              <button type="button" className={tool} disabled={i === list.length - 1} onClick={() => move(i, i + 1)} aria-label={`Mover a foto ${i + 1} para depois`}><ArrowRight className="size-4" /></button>
            </div>
          </li>
        ))}
        {list.length < MAX && (
          <li><label className="grid aspect-[3/4] cursor-pointer place-items-center rounded-xl border border-dashed border-areia text-center text-sm text-taupe focus-within:outline-2 focus-within:outline-taupe">
            <span className="grid justify-items-center gap-2"><ImagePlus className="size-6" aria-hidden />{state === "busy" ? "Enviando…" : "Adicionar fotos"}</span>
            <input type="file" accept="image/*" multiple className="sr-only" disabled={state === "busy"} onChange={(e) => add(e.target)} />
          </label></li>
        )}
      </ul>
      {state === "error" && <p role="alert" className="erro mt-3">Não foi possível enviar. Use uma imagem JPG ou PNG e tente de novo.</p>}
      <p className="dica mt-2">Até {MAX} fotos. Depois de mudar, toque em Salvar.</p>
    </div>
  );
}
