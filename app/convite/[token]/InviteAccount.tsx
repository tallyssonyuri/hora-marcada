"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

/** Cria a conta da profissional ou entra em uma que já existe, sem sair do convite. */
export default function InviteAccount() {
  const router = useRouter();
  const [create, setCreate] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const credentials = { email: String(form.get("email")).trim(), password: String(form.get("password")) };
    setBusy(true); setError("");
    const auth = supabaseBrowser().auth;
    const { data, error } = create ? await auth.signUp(credentials) : await auth.signInWithPassword(credentials);
    setBusy(false);
    if (error) return setError(create ? "Não foi possível criar a conta. Se você já tem uma, toque em \"Já tenho conta\"." : "E-mail ou senha incorretos.");
    if (!data.session) return setError("Confirme o seu e-mail e abra o convite de novo.");
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <label className="block"><span className="label">E-mail</span><input className="field" name="email" type="email" required autoComplete="username" maxLength={200} /></label>
      <label className="block"><span className="label">Senha {create && <span className="font-normal text-taupe">(6 caracteres ou mais)</span>}</span>
        <input className="field" name="password" type="password" required minLength={create ? 6 : 1} maxLength={72} autoComplete={create ? "new-password" : "current-password"} /></label>
      {error && <p role="alert" className="erro">{error}</p>}
      <button className="btn w-full" disabled={busy}>{busy ? "Um momento…" : create ? "Criar conta" : "Entrar"}</button>
      <button type="button" className="link min-h-11 text-sm" onClick={() => { setError(""); setCreate(!create); }}>{create ? "Já tenho conta" : "Criar uma conta"}</button>
    </form>
  );
}
