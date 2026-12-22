"use client";
import { ImagePlus } from "lucide-react";
import { useState } from "react";
import { shrink } from "@/lib/shrink";

/** Escolhe e reduz a foto. Quem usa decide quando enviar. */
export default function InspirationPicker({ url, busy, onPick, onRemove }: {
  url: string; busy?: boolean; onPick: (photo: Blob) => void; onRemove: () => void;
}) {
  const [error, setError] = useState(false);
  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ""; // permite escolher a mesma foto de novo
    if (!file) return;
    setError(false);
    try { onPick(await shrink(file, 1280, 0.8)); } catch { setError(true); }
  }
  return (
    <div>
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="Sua foto de inspiração" className="size-24 rounded-xl object-cover" /> : <span className="grid size-24 shrink-0 place-items-center rounded-xl bg-creme text-taupe"><ImagePlus className="size-7" aria-hidden /></span>}
        <div className="flex flex-wrap gap-2">
          <label className="btn-2 cursor-pointer focus-within:outline-2 focus-within:outline-taupe">{busy ? "Enviando…" : url ? "Trocar foto" : "Escolher foto"}
            <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => pick(e.target)} /></label>
          {url && <button type="button" className="btn-2" disabled={busy} onClick={onRemove}>Remover</button>}
        </div>
      </div>
      {error && <p role="alert" className="erro mt-3">Não foi possível ler essa imagem. Tente uma foto JPG ou PNG.</p>}
    </div>
  );
}
