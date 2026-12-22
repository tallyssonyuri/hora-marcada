"use client";
import { useEffect, useRef } from "react";

type Api = { render: (el: HTMLElement, o: object) => string; remove: (id: string) => void };
declare global { interface Window { turnstile?: Api } }
export const TURNSTILE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Proteção contra robôs. Troque a `key` para pedir uma verificação nova. */
export default function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = "", gone = false;
    const draw = () => {
      if (gone || !box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, { sitekey: TURNSTILE_KEY, language: "pt-br", callback: onToken, "expired-callback": () => onToken("") });
    };
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (window.turnstile) draw();
    else {
      if (!script) { script = document.createElement("script"); script.src = SRC; script.async = true; document.head.append(script); }
      script.addEventListener("load", draw);
    }
    return () => { gone = true; script?.removeEventListener("load", draw); if (id) window.turnstile?.remove(id); };
  }, [onToken]);
  return <div ref={box} className="mt-4 min-h-16" />;
}
