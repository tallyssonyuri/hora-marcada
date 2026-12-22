import { login } from "../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1>Área da profissional</h1>
      {erro && <p role="alert" className="erro mt-4">{erro === "sem-acesso" ? "Esta conta não tem acesso ao painel." : "E-mail ou senha incorretos."}</p>}
      <form action={login} className="mt-6 space-y-4">
        <label className="block"><span className="label">E-mail</span><input className="field" name="email" type="email" autoComplete="username" required /></label>
        <label className="block"><span className="label">Senha</span><input className="field" name="password" type="password" autoComplete="current-password" required /></label>
        <button className="btn w-full">Entrar</button>
      </form>
    </main>
  );
}
