import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach } from "vitest";

export const P = "00000000-0000-0000-0000-000000000001";
export const ADMIN = "00000000-0000-0000-0000-0000000000aa";
export const OTHER = "00000000-0000-0000-0000-0000000000bb";
export const token = () => randomBytes(32).toString("hex");

/** Banco próprio para o arquivo de teste, copiado do modelo. */
export function testDb(name: string) {
  let pool: pg.Pool;
  const svc: Record<string, string> = {};
  const ctx = { svc, day: "", q: (sql: string, args: unknown[] = []) => pool.query(sql, args).then((r) => r.rows) };

  async function as(role: "anon" | "authenticated" | "service_role", sql: string, args: unknown[] = [], sub = "", aal = "aal1") {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(`set local role ${role}`);
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, aal } : {})]);
      const r = await c.query(sql, args);
      await c.query("commit");
      return r.rows;
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  }
  const ids = (names: string[]) => names.map((n) => svc[n]);
  const slots = async (names: string[], d = ctx.day): Promise<string[]> =>
    (await as("anon", "select to_char(s at time zone 'America/Sao_Paulo','HH24:MI') h from available_slots($1,$2,$3) s",
      [P, ids(names), d])).map((r) => r.h);
  const book = (names: string[], time: string, o: { phone?: string; tok?: string; email?: string; source?: string; day?: string } = {}) =>
    as("service_role", "select book_appointment($1,$2,$3,'Cliente Teste',$4,$5,'',$6,true,null,$7) id",
      [P, ids(names), `${o.day ?? ctx.day} ${time}-03`, o.phone ?? "11988887777", o.email ?? "", o.tok ?? token(), o.source ?? ""]);
  const save = (o: { id?: string; names?: string[]; time: string; force?: boolean; email?: string }) =>
    as("authenticated", "select admin_save_booking($1,$2,$3,$4,'Cliente Teste','11988887777',$5,'',$6) id",
      [P, o.id ?? null, ids(o.names ?? ["Manicure"]), `${ctx.day} ${o.time}-03`, o.email ?? "", o.force ?? false], ADMIN);

  beforeAll(async () => {
    const base = process.env.TEST_DATABASE_URL!;
    const root = new pg.Client(base);
    await root.connect();
    await root.query("select pg_advisory_lock(42)"); // o modelo só pode ser copiado por um de cada vez
    await root.query(`drop database if exists ${name} with (force)`);
    await root.query(`create database ${name} template hora_marcada_modelo`);
    await root.end();
    pool = new pg.Pool({ connectionString: Object.assign(new URL(base), { pathname: `/${name}` }).toString(), max: 22 });
    await ctx.q("insert into auth.users (id) values ($1), ($2)", [ADMIN, OTHER]);
    await ctx.q("insert into admins values ($1,$2)", [ADMIN, P]);
    for (const r of await ctx.q("select name, id from services")) svc[r.name] = r.id;
    // uma terça-feira futura
    ctx.day = (await ctx.q("select to_char(d,'YYYY-MM-DD') d from generate_series(current_date+7, current_date+13, '1 day') d where extract(dow from d)=2"))[0].d;
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    await ctx.q(`truncate appointments, appointment_services, clients, schedule_exceptions, audit_log, notifications,
      consents, client_health, request_log, service_conflicts, auth.mfa_factors cascade`);
    await ctx.q("update professionals set cancel_limit_hours=24, notify_email='', policy_text='x', max_open_per_phone=3");
    await ctx.q("update services set active=true, archived_at=null, duration_minutes=60 where name='Manicure'");
  });
  return Object.assign(ctx, { as, slots, book, save, ids });
}
