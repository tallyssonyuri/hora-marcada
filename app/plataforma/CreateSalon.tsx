"use client";
import { useActionState, useState } from "react";
import { createSalon } from "./actions";

const toSlug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

export default function CreateSalon({ templates }: { templates: [string, string][] }) {
  const [state, action, busy] = useActionState(createSalon, {});
  const [name, setName] = useState("");
  const [slug, setSlug] = useState<string | null>(null);
  return (
    <>
      <form action={action} className="card mt-3 grid gap-4 sm:grid-cols-2">
        <label><span className="label">Nome do salão</span><input className="field" name="name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label><span className="label">Endereço no site</span><input className="field" name="slug" required maxLength={40} value={slug ?? toSlug(name)} onChange={(e) => setSlug(e.target.value)} autoCapitalize="none" /></label>
        <label className="sm:col-span-2"><span className="label">Serviços iniciais</span><select className="field" name="template">{templates.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <button className="btn sm:col-span-2" disabled={busy}>{busy ? "Criando…" : "Criar salão"}</button>
      </form>
      {state.error && <p role="alert" className="erro mt-3">{state.error}</p>}
      {state.link && (
        <div role="status" className="ok mt-3 space-y-2">
          <p>Salão criado. Site: <span className="select-all break-all font-medium">{state.address}</span></p>
          <p>Convite para a profissional (copie agora, ele não aparece de novo):</p>
          <p className="select-all break-all font-medium">{state.link}</p>
        </div>
      )}
    </>
  );
}
