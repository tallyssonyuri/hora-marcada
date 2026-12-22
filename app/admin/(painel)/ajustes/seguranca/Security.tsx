"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

export default function Security({ factorId }: { factorId?: string }) {
  const router = useRouter();
  const db = useMemo(supabaseBrowser, []);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string }>();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<string>) {
    setBusy(true); setMsg({});
    try { setMsg({ ok: await work() }); router.refresh(); }
    catch (e) { setMsg({ error: e instanceof Error ? e.message : "Algo deu errado. Tente novamente." }); }
    setBusy(false);
  }
  const begin = () => run(async () => {
    // Remove tentativas anteriores que não foram concluídas.
    const { data: old } = await db.auth.mfa.listFactors();
    for (const f of old?.all ?? []) if (f.status === "unverified") await db.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: `Painel ${Date.now()}` });
    if (error) throw new Error("Não foi possível iniciar. Tente novamente.");
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    return "";
  });

  return (
    <>
      {msg.error && <p role="alert" className="erro mt-4">{msg.error}</p>}
      {msg.ok && <p role="status" className="ok mt-4">{msg.ok}</p>}
      <section className="card mt-6">
        <h2 className="text-lg!">Verificação em duas etapas</h2>
        <p className="dica mt-2">Além da senha, o painel pede um código do aplicativo autenticador (Google Authenticator, por exemplo). Protege os dados das clientes se a senha vazar.</p>
        {factorId ? (<>
          <p className="mt-4 font-medium text-sucesso">Ativada</p>
          <button className="btn-2 mt-3" disabled={busy} onClick={() => run(async () => {
            const { error } = await db.auth.mfa.unenroll({ factorId });
            if (error) throw new Error("Não foi possível desativar."); await db.auth.refreshSession(); return "Verificação desativada.";
          })}>Desativar</button>
        </>) : !enroll ? <button className="btn mt-4" disabled={busy} onClick={begin}>Ativar</button> : (
          <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); const code = String(new FormData(e.currentTarget).get("code")); run(async () => {
            const { error } = await db.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
            if (error) throw new Error("Código incorreto ou vencido. Tente o próximo que aparecer."); setEnroll(undefined); return "Verificação em duas etapas ativada.";
          }); }}>
            <p>1. No aplicativo autenticador, leia este código:</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enroll.qr} alt="Código QR da verificação" className="size-48 rounded-xl border border-linha bg-white p-2" />
            <p className="dica">Está no celular? Digite esta chave no aplicativo: <code className="break-all text-tinta">{enroll.secret}</code>. Guarde uma cópia em lugar seguro: ela recupera o acesso se você trocar de aparelho.</p>
            <label className="block"><span className="label">2. Digite o código de 6 números</span><input className="field max-w-40 text-center text-lg tracking-widest" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
            <button className="btn" disabled={busy}>{busy ? "Conferindo…" : "Confirmar"}</button>
          </form>
        )}
      </section>
      <section className="card mt-4">
        <h2 className="text-lg!">Trocar senha</h2>
        <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const password = String(new FormData(form).get("password")); run(async () => {
          const { error } = await db.auth.updateUser({ password });
          if (error) throw new Error("Não foi possível trocar. Use uma senha diferente da atual ou entre de novo no painel."); form.reset(); return "Senha alterada.";
        }); }}>
          <label className="block"><span className="label">Nova senha</span><input className="field" type="password" name="password" minLength={10} autoComplete="new-password" required /><span className="dica mt-1.5 block">No mínimo 10 caracteres.</span></label>
          <button className="btn" disabled={busy}>Trocar senha</button>
        </form>
      </section>
    </>
  );
}
