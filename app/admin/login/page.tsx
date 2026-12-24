import Image from "next/image";
import Link from "next/link";
import Logo from "@/components/Logo";
import Submit from "@/components/Submit";
import { salonPath } from "@/lib/salon";
import { siteContent } from "@/lib/site";
import { publicProfile } from "@/lib/supabase-server";
import { login } from "../actions";

export const metadata = { title: "Entrar no painel", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  const [profile, { photo_url }] = await Promise.all([publicProfile(), siteContent()]);
  const { name } = profile;
  return (
    <div className={`grid min-h-dvh ${photo_url ? "md:grid-cols-2" : ""}`}>
      {photo_url && <div className="relative hidden md:block">
        <Image src={photo_url} unoptimized={!photo_url.startsWith("/")} alt="" fill sizes="50vw" className="object-cover" />
      </div>}
    <main className="mx-auto grid w-full max-w-sm content-center px-5 py-16">
      <Logo name={name} className="mx-auto mb-8 w-56" />
      <h1 className="text-center text-2xl!">Área da profissional</h1>
      {erro && <p role="alert" className="erro mt-4">{erro === "sem-acesso" ? "Esta conta não tem acesso ao painel." : "E-mail ou senha incorretos."}</p>}
      <form action={login} className="mt-6 space-y-4">
        <label className="block"><span className="label">E-mail</span><input className="field" name="email" type="email" autoComplete="username" required /></label>
        <label className="block"><span className="label">Senha</span><input className="field" name="password" type="password" autoComplete="current-password" required /></label>
        <Submit className="btn w-full" busy="Entrando…">Entrar</Submit>
      </form>
      <Link href={salonPath(profile) || "/"} className="dica link mt-6 text-center">Voltar ao site</Link>
    </main>
    </div>
  );
}
