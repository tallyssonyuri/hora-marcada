"use client";
import { useEffect } from "react";
import { frameId } from "@/lib/frames";

/** Prévia do formato das fotos: só vale para quem abre um link com ?moldura=. */
export default function FramePreview() {
  useEffect(() => {
    const asked = new URLSearchParams(location.search).get("moldura");
    const page = document.getElementById("pagina");
    if (asked && page) page.dataset.moldura = frameId(asked);
  }, []);
  return null;
}
