import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port } = s.address() as { port: number };
    s.close(() => resolve(port));
  });
});

/** Sobe um PostgreSQL temporário (ou usa TEST_DATABASE_URL) e prepara o banco-modelo que cada arquivo copia. */
export default async function setup() {
  let url = process.env.TEST_DATABASE_URL;
  let stop = async () => {};
  if (!url) {
    const dir = mkdtempSync(join(tmpdir(), "hora-marcada-"));
    const port = await freePort();
    const server = new EmbeddedPostgres({
      databaseDir: dir, port, user: "postgres", password: "postgres", persistent: false,
      initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-c", "fsync=off"], onLog: () => {}, onError: () => {},
    });
    await server.initialise();
    await server.start();
    url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;
    stop = async () => { await server.stop(); rmSync(dir, { recursive: true, force: true }); };
  }
  process.env.TEST_DATABASE_URL = url;

  const root = new pg.Client(url);
  await root.connect();
  await root.query("drop database if exists hora_marcada_modelo with (force)");
  await root.query("create database hora_marcada_modelo");
  await root.end();
  const db = new pg.Client(Object.assign(new URL(url), { pathname: "/hora_marcada_modelo" }).toString());
  await db.connect();
  for (const f of ["tests/supabase-shim.sql", "supabase/migrations/0001_schema.sql", "supabase/seed.sql", "supabase/migrations/0002_mvp_completo.sql", "supabase/migrations/0003_tema.sql", "supabase/migrations/0004_mais_cores.sql", "supabase/migrations/0005_sinal.sql", "supabase/migrations/0006_sinal_automatico.sql", "supabase/migrations/0007_conta_cliente.sql", "supabase/migrations/0008_aniversario.sql", "supabase/migrations/0009_lembretes.sql", "supabase/migrations/0010_foto_inspiracao.sql", "supabase/migrations/0011_pagina_inicial.sql", "supabase/migrations/0012_multi_salao.sql", "supabase/migrations/0013_equipe.sql", "supabase/migrations/0014_login_profissional.sql", "supabase/migrations/0015_permissoes.sql", "supabase/migrations/0016_moldura.sql", "supabase/migrations/0017_painel_dono.sql", "supabase/migrations/0018_dono_2fa_opcional.sql"])
    await db.query(readFileSync(f, "utf8"));
  await db.end();
  return stop;
}
