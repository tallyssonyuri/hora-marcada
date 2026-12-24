"use client";
import PhoneField from "@/components/PhoneField";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import BirthdayField from "@/components/BirthdayField";
import GoogleButton from "@/components/GoogleButton";
import { returnTo } from "@/lib/return-to";
import { supabaseBrowser } from "@/lib/supabase-browser";

/** Cadastro opcional: entrar, criar conta e pedir uma senha nova. */
export default function Account({ login = false, back, onLogged, base = "" }: { login?: boolean; back?: string; onLogged?: () => void; base?: string }) {
  const router = useRouter();
  const [create, setCreate] = useState(!login);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const credentials = { email: email.trim(), password: String(form.get("password")) };
    setBusy(true); setError("");
    const auth = supabaseBrowser().auth;
    const { data, error } = create
      ? await auth.signUp({ ...credentials, options: { data: { name: String(form.get("name")).trim(), phone: String(form.get("phone")), birthday: String(form.get("birthday")) } } })
      : await auth.signInWithPassword(credentials);
    setBusy(false);
    if (error) return setError(create ? "Não foi possível criar a conta. Se você já tem uma, toque em \"Já tenho conta\"." : "E-mail ou senha incorretos.");
    if (!data.session) return setNotice("Confira o seu e-mail para confirmar o cadastro.");
    onLogged?.();
    router.refresh();
  }

  async function forgot() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Escreva o seu e-mail acima e toque de novo em \"Esqueci a senha\".");
    setBusy(true); setError("");
    returnTo(`${base}/nova-senha`);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/auth/callback` });
    setBusy(false);
    if (error) return setError("Não foi possível enviar o e-mail agora. Tente mais tarde ou fale com o salão.");
    setNotice("Se houver uma conta com esse e-mail, enviamos um link para criar outra senha. Abra neste mesmo navegador.");
  }

  if (notice) return <p role="status" className="ok mt-4">{notice}</p>;
  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      {process.env.NEXT_PUBLIC_GOOGLE_LOGIN && (<>
        <GoogleButton back={back} />
        <p className="dica text-center">ou com e-mail</p>
      </>)}
      <p className="dica"><span className="text-perigo" aria-hidden>*</span> campos obrigatórios</p>
      {create && (<>
        <label className="block"><span className="label">Nome</span>
          <input className="field" name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>
        <label className="block"><span className="label">WhatsApp com DDD</span>
          <PhoneField name="phone" required /></label>
        <label className="block"><span className="label">Data de aniversário</span>
          <BirthdayField name="birthday" required /></label>
      </>)}
      <label className="block"><span className="label">E-mail</span>
        <input className="field" type="email" name="email" required autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block"><span className="label">Senha {create && <span className="font-normal text-taupe">(6 caracteres ou mais)</span>}</span>
        <input className="field" type="password" name="password" required minLength={create ? 6 : 1} maxLength={72} autoComplete={create ? "new-password" : "current-password"} /></label>
      {error && <p role="alert" className="erro">{error}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn" disabled={busy}>{busy ? "Um momento…" : create ? "Criar conta" : "Entrar"}</button>
        <button type="button" className="link min-h-11 text-sm" onClick={() => { setError(""); setCreate(!create); }}>{create ? "Já tenho conta" : "Criar uma conta"}</button>
        {!create && <button type="button" className="link min-h-11 text-sm" disabled={busy} onClick={forgot}>Esqueci a senha</button>}
      </div>
    </form>
  );
}

export function SignOut() {
  const router = useRouter();
  return <button className="link min-h-11 text-sm" onClick={async () => { await supabaseBrowser().auth.signOut(); router.refresh(); }}>Sair da conta</button>;
}
