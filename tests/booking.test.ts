import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Precisa de um PostgreSQL com permissão para criar bancos.
const base = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres";
const name = "hora_marcada_test";
const url = Object.assign(new URL(base), { pathname: `/${name}` }).toString();
const P = "00000000-0000-0000-0000-000000000001";
const ADMIN = "00000000-0000-0000-0000-0000000000aa";
let db: pg.Pool;
let svc: Record<string, string> = {};
let day: string; // uma terça-feira futura

const token = () => randomBytes(32).toString("hex");

async function as<T = any>(role: "anon" | "authenticated", sql: string, args: unknown[] = [], sub = "") {
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${role}`);
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [sub]);
    const r = await c.query(sql, args);
    await c.query("commit");
    return r.rows as T[];
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

const slots = async (names: string[], d = day) =>
  (await as("anon", "select to_char(s at time zone 'America/Sao_Paulo','HH24:MI') h from available_slots($1,$2,$3) s",
    [P, names.map((n) => svc[n]), d])).map((r) => r.h as string);

const book = (names: string[], time: string, phone = "11988887777", tok = token()) =>
  as("anon", "select book_appointment($1,$2,$3,$4,$5,'',$6,true) id",
    [P, names.map((n) => svc[n]), `${day} ${time}-03`, "Cliente Teste", phone, tok]);

beforeAll(async () => {
  const root = new pg.Client(base);
  await root.connect();
  await root.query(`drop database if exists ${name} with (force)`);
  await root.query(`create database ${name}`);
  await root.end();
  db = new pg.Pool({ connectionString: url, max: 25 });
  for (const f of ["tests/supabase-shim.sql", "supabase/migrations/0001_schema.sql", "supabase/seed.sql"])
    await db.query(readFileSync(f, "utf8"));
  await db.query("insert into auth.users values ($1)", [ADMIN]);
  await db.query("insert into admins values ($1,$2)", [ADMIN, P]);
  svc = Object.fromEntries((await db.query("select name, id from services")).rows.map((r) => [r.name, r.id]));
  day = (await db.query("select to_char(d,'YYYY-MM-DD') d from generate_series(current_date+7, current_date+13, '1 day') d where extract(dow from d)=2")).rows[0].d;
});
afterAll(() => db.end());
beforeEach(async () => {
  await db.query("truncate appointments, appointment_services, clients, schedule_exceptions, audit_log cascade");
});

describe("disponibilidade", () => {
  it("respeita expediente, almoço e limpeza", async () => {
    const s = await slots(["Manicure"]); // 60 + 15 min
    expect(s[0]).toBe("09:00");
    expect(s).toContain("10:30");
    expect(s).not.toContain("11:00"); // terminaria 12:15
    expect(s).toContain("13:00");
    expect(s.at(-1)).toBe("16:30");
  });
  it("soma a duração de vários serviços", async () => {
    expect((await slots(["Manicure", "Nail art"])).filter((h) => h < "12:00")).toEqual(["09:00", "09:30", "10:00"]); // 105 min; 10:30 passaria do meio-dia;
  });
  it("remove horários ocupados, incluindo a limpeza", async () => {
    await book(["Manicure"], "09:00");
    const s = await slots(["Manicure"]);
    expect(s).not.toContain("10:00"); // 09:00-10:15 ocupado
    expect(s).toContain("10:30");
  });
  it("não oferece folga, bloqueio nem dia sem expediente", async () => {
    await as("authenticated", "select admin_block($1,$2,$3,'curso')", [P, `${day} 09:00-03`, `${day} 12:00-03`], ADMIN);
    expect((await slots(["Manicure"]))[0]).toBe("13:00");
    await db.query("insert into schedule_exceptions (professional_id,start_date,end_date,kind) values ($1,$2,$2,'closed')", [P, day]);
    expect(await slots(["Manicure"])).toEqual([]);
  });
  it("não aceita adicional sozinho", async () => {
    await expect(slots(["Nail art"])).rejects.toThrow("invalid_services");
  });
});

describe("conflitos", () => {
  it("20 pedidos simultâneos: só 1 confirmado", async () => {
    const r = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => book(["Manicure"], "09:00", `119000000${String(i).padStart(2, "0")}`)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
  it("reenviar o mesmo pedido não duplica", async () => {
    const t = token();
    const [a] = await book(["Manicure"], "09:00", "11988887777", t);
    const [b] = await book(["Manicure"], "09:00", "11988887777", t);
    expect(b.id).toBe(a.id);
  });
  it("recusa horário fora do expediente", async () => {
    await expect(book(["Manicure"], "20:00")).rejects.toThrow("slot_unavailable");
  });
  it("limita reservas abertas por telefone", async () => {
    for (const h of ["09:00", "10:30", "13:00"]) await book(["Manicure"], h);
    await expect(book(["Manicure"], "14:30")).rejects.toThrow("too_many");
  });
});

describe("remarcar e cancelar", () => {
  it("libera o horário antigo só quando o novo é aceito", async () => {
    const t = token();
    await book(["Manicure"], "09:00", "11988887777", t);
    await book(["Manicure"], "13:00", "11977776666");
    await expect(as("anon", "select reschedule_appointment($1,$2)", [t, `${day} 13:00-03`])).rejects.toThrow("slot_unavailable");
    expect(await slots(["Manicure"])).not.toContain("09:00");
    await as("anon", "select reschedule_appointment($1,$2)", [t, `${day} 09:30-03`]); // sobrepõe o próprio horário
    await as("anon", "select cancel_appointment($1)", [t]);
    expect(await slots(["Manicure"])).toContain("09:00");
  });
  it("bloqueia alterações fora do prazo", async () => {
    const t = token();
    await book(["Manicure"], "09:00", "11988887777", t);
    await db.query("update professionals set cancel_limit_hours = 1000");
    await expect(as("anon", "select cancel_appointment($1)", [t])).rejects.toThrow("too_late");
    await db.query("update professionals set cancel_limit_hours = 24");
  });
});

describe("segurança", () => {
  it("anônimo não lê clientes nem agenda, nem usa funções de admin", async () => {
    for (const t of ["clients", "appointments", "appointment_services", "admins", "audit_log", "professionals"])
      await expect(as("anon", `select * from ${t}`)).rejects.toThrow("permission denied");
    await expect(as("anon", "select admin_block($1, now(), now() + interval '1h', '')", [P])).rejects.toThrow("permission denied");
    await expect(as("anon", "select * from free_slots($1,$2,current_date,null)", [P, [svc.Manicure]])).rejects.toThrow("permission denied");
    await expect(as("anon", "update services set price_cents = 0")).rejects.toThrow("permission denied");
  });
  it("usuária logada que não é admin não vê nem altera nada", async () => {
    await book(["Manicure"], "09:00");
    const other = "00000000-0000-0000-0000-0000000000bb";
    expect(await as("authenticated", "select * from clients", [], other)).toEqual([]);
    expect(await as("authenticated", "update appointments set status='cancelled' returning id", [], other)).toEqual([]);
    expect(await as("authenticated", "select * from my_appointments()", [], other)).toEqual([]);
    await expect(as("authenticated", "insert into admins values ($1,$2)", [other, P], other)).rejects.toThrow("permission denied");
    await expect(as("authenticated", "select admin_block($1, now(), now() + interval '1h', '')", [P], other)).rejects.toThrow("not_allowed");
  });
  it("admin vê a agenda e marca atendimento concluído", async () => {
    await book(["Manicure"], "09:00");
    const r = await as("authenticated", "update appointments set status='completed' returning status", [], ADMIN);
    expect(r).toEqual([{ status: "completed" }]);
  });
});
