"use client";
import { useFormStatus } from "react-dom";

/** Botão de formulário que evita envio repetido e mostra que está salvando. */
export default function Submit({ children, className = "btn", busy = "Salvando…" }: { children: React.ReactNode; className?: string; busy?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending}>{pending ? busy : children}</button>;
}
