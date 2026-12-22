"use client";
import { useActionState } from "react";
import { logout, verifyMfa } from "../actions";

export default function Page() {
  const [state, action, pending] = useActionState(verifyMfa, {});
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center px-5 py-16">
      <h1>Código de verificação</h1>
      <p className="dica mt-2">Abra o aplicativo autenticador e digite o código de 6 números.</p>
      {state.error && <p role="alert" className="erro mt-4">{state.error}</p>}
      <form action={action} className="mt-6 space-y-4">
        <input className="field text-center text-xl tracking-[0.4em]" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus aria-label="Código" />
        <button className="btn w-full" disabled={pending}>{pending ? "Conferindo…" : "Entrar"}</button>
      </form>
      <form action={logout} className="mt-4 text-center"><button className="dica link min-h-11">Sair</button></form>
    </main>
  );
}
