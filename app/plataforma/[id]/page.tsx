import { notFound } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import BackLink from "@/components/BackLink";
import Flash from "@/components/Flash";
import InviteLink from "@/components/InviteLink";
import PhoneField from "@/components/PhoneField";
import Submit from "@/components/Submit";
import { brDate, ymd } from "@/lib/format";
import { requireOwner } from "@/lib/owner";
import { PERMISSIONS } from "@/lib/permissions";
import { ownerInvite, removeAccess, updateSalon } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Salão", robots: { index: false } };

type Access = { user_id: string; email: string; role: "admin" | "staff"; name: string; permissions: string[]; last_sign_in_at: string | null; me: boolean };
type Salon = {
  id: string; name: string; slug: string; status: string; is_default: boolean; phone: string; address: string; instagram: string;
  notify_email: string; created_at: string; access: Access[];
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const db = await requireOwner();
  if (!z.guid().safeParse(id).success) notFound();
  const { data, error } = await db.rpc("owner_salon", { p: id });
  if (error) throw new Error("Falha ao carregar o salão. Confira se a atualização 0017 foi aplicada no banco.");
  if (!data) notFound();
  const s = data as Salon;
  const date = (iso: string) => brDate(ymd(new Date(iso)));
  const field = (label: string, name: keyof Salon, max: number, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block"><span className="label">{label}</span><input className="field" name={name} maxLength={max} defaultValue={s[name] as string} {...extra} /></label>
  );
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <BackLink href="/plataforma" label="Plataforma" />
      <h1>{s.name}</h1>
      <p className="dica mt-2">{s.status === "suspended" ? "Suspenso" : "Ativo"} · desde {date(s.created_at)} · <Link className="link" href={s.is_default ? "/" : `/${s.slug}`} target="_blank">ver o site</Link></p>
      <Flash {...q} />

      <section className="mt-8">
        <h2>Acessos</h2>
        {s.access.length === 0 ? <p className="dica mt-2">Ninguém entra neste salão ainda. Gere um convite abaixo.</p> : (
          <ul className="mt-4 divide-y divide-linha border-y border-linha">
            {s.access.map((a) => (
              <li key={a.user_id} className="py-3">
                <p className="break-all font-medium">{a.email}{a.me && <span className="dica"> (você)</span>}</p>
                <p className="dica">{a.role === "admin" ? "Administradora do salão" : `Profissional: ${a.name}`} · {a.last_sign_in_at ? `entrou em ${date(a.last_sign_in_at)}` : "nunca entrou"}</p>
                {a.role === "staff" && <p className="dica">{a.permissions.length ? PERMISSIONS.filter((p) => a.permissions.includes(p.id)).map((p) => p.label).join(", ") : "Só a própria agenda"}</p>}
                <details><summary className="link min-h-11 cursor-pointer py-3 text-sm">Retirar acesso</summary>
                  <form action={removeAccess} className="space-y-2">
                    <input type="hidden" name="id" value={s.id} /><input type="hidden" name="user" value={a.user_id} />
                    <p className="text-sm">{a.email} deixa de entrar neste salão. A conta não é apagada.</p>
                    <Submit className="btn-perigo" busy="Retirando…">Confirmar</Submit>
                  </form></details>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4"><InviteLink create={ownerInvite.bind(null, s.id)} label="Gerar convite de administradora" /></div>
        <p className="dica mt-2">Para trocar a senha, a própria pessoa usa &quot;Esqueci a senha&quot; na tela de entrada.</p>
      </section>

      <section className="mt-12">
        <h2>Dados do salão</h2>
        <form action={updateSalon} className="card mt-4 space-y-4">
          <input type="hidden" name="id" value={s.id} />
          {field("Nome", "name", 80, { required: true, minLength: 2 })}
          {s.is_default ? <input type="hidden" name="slug" value={s.slug} /> : (
            <div>{field("Endereço no site", "slug", 40, { required: true, autoCapitalize: "none" })}<p className="dica mt-1">Ao trocar, os links já enviados do endereço antigo param de abrir.</p></div>
          )}
          <label className="block"><span className="label">WhatsApp com DDD</span><PhoneField name="phone" defaultValue={s.phone} /></label>
          {field("Endereço de atendimento", "address", 200)}
          {field("Instagram (sem @)", "instagram", 60, { autoCapitalize: "none" })}
          {field("E-mail que recebe os avisos", "notify_email", 200, { type: "email" })}
          <Submit>Salvar dados</Submit>
        </form>
      </section>
    </main>
  );
}
