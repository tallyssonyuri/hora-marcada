"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

/** Botão fixo no celular: só aparece depois que os botões do topo saem da tela. */
export default function StickyCta({ base }: { base: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0));
    const top = document.getElementById("acoes");
    if (top) io.observe(top);
    return () => io.disconnect();
  }, []);
  return (
    <div inert={!show} className={`barra transition duration-300 md:hidden ${show ? "" : "translate-y-full opacity-0"}`}>
        <Link href={`${base}/agendar`} className="btn w-full">Agendar horário</Link>
    </div>
  );
}
