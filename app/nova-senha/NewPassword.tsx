"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

export default function NewPassword({ base }: { base: string }) {
  const [state, setState] = useState<"" | "busy" | "done">("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    setState("busy"); setError("");
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setState(error ? "" : "done");
    if (error) setError("Não foi possível trocar a senha. Escolha uma diferente da anterior ou peça um link novo.");
  }

  if (state === "done") return <><p role="status" className="ok mt-6">Senha trocada.</p><Link href={`${base}/meus-agendamentos`} className="btn mt-4">Ver meus agendamentos</Link></>;
  return (
    <form onSubmit={submit} className="card mt-6 space-y-3">
      <label className="block"><span className="label">Nova senha <span className="font-normal text-taupe">(6 caracteres ou mais)</span></span>
        <input className="field" type="password" name="password" required minLength={6} maxLength={72} autoComplete="new-password" /></label>
      {error && <p role="alert" className="erro">{error}</p>}
      <button className="btn" disabled={state === "busy"}>{state === "busy" ? "Salvando…" : "Salvar senha"}</button>
    </form>
  );
}
