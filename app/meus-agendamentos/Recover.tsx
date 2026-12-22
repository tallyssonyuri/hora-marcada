"use client";
import { useActionState } from "react";
import { recover } from "@/app/actions";

export default function Recover() {
  const [state, action, pending] = useActionState(recover, {});
  if (state.done) return <p role="status" className="ok mt-4">Se houver horários futuros com esse e-mail, enviamos links novos agora. Os links antigos deixam de valer.</p>;
  return (
    <form action={action} className="mt-4 flex flex-col gap-3 sm:flex-row">
      <input className="field" type="email" name="email" required autoComplete="email" placeholder="voce@exemplo.com" aria-label="E-mail usado no agendamento" />
      <button className="btn shrink-0" disabled={pending}>{pending ? "Enviando…" : "Receber link"}</button>
      {state.error && <p role="alert" className="erro">{state.error}</p>}
    </form>
  );
}
