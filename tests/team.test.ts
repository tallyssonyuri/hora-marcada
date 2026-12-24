import { describe, expect, it, beforeEach } from "vitest";
import { testDb, ADMIN, OTHER, P, token } from "./db";

// Várias profissionais no mesmo salão.
const t = testDb("hm_equipe");
let first = "", second = "";

const asA = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, ADMIN);
const staff = async (name: string, services: string[], id: string | null = null, active = true) =>
  (await asA("select admin_save_staff($1,$2,$3,'',$4,1,$5) id", [P, id, name, active, t.ids(services)]))[0].id as string;
const book = (time: string, who: string | null = null, names = ["Manicure"], phone = "11988887777") =>
  t.as("service_role", "select book_appointment($1,$2,$3,'Cliente Teste',$4,'','',$5,true,null,'',$6) id",
    [P, t.ids(names), `${t.day} ${time}-03`, phone, token(), who]);
const who = async () => (await t.q("select staff_id from appointments where kind='booking' order by created_at")).map((r) => r.staff_id);
const slots = async (s: string | null, names = ["Manicure"]) =>
  (await t.as("anon", "select to_char(s at time zone 'America/Sao_Paulo','HH24:MI') h from available_slots($1,$2,$3,$4) s",
    [P, t.ids(names), t.day, s])).map((r) => r.h);

beforeEach(async () => {
  first = (await t.q("select id from staff where professional_id = $1 order by position, created_at limit 1", [P]))[0].id;
  await t.q("delete from staff where professional_id = $1 and id <> $2", [P, first]);
  await t.q("update staff set active = true, position = 0");
  await t.q("delete from working_hours where staff_id is not null");
  await t.q("insert into staff_services select $1, id from services where professional_id = $2 on conflict do nothing", [first, P]);
  second = await staff("Bia", ["Manicure"]);
});

describe("equipe", () => {
  it("duas atendem no mesmo horário; a mesma não atende duas", async () => {
    await book("10:00", first);
    await expect(book("10:00", first, ["Manicure"], "11911111111")).rejects.toThrow("slot_unavailable");
    await book("10:00", second, ["Manicure"], "11922222222");
    expect(await who()).toEqual([first, second]);
    await expect(t.q(`insert into appointments (professional_id, staff_id, kind, starts_at, ends_at, busy)
      values ($1,$2,'block',$3,$4,tstzrange($3,$4))`, [P, first, `${t.day} 10:00-03`, `${t.day} 11:00-03`])).rejects.toThrow("appointments_no_overlap");
  });

  it("sem preferência distribui e nunca passa do número de livres, mesmo ao mesmo tempo", async () => {
    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => book("10:00", null, ["Manicure"], `1190000000${i}`)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(new Set(await who()).size).toBe(2);
    expect(await slots(null)).not.toContain("10:00");
  });

  it("sem preferência escolhe quem está com o dia mais livre", async () => {
    await book("09:00", first);
    await book("14:00", null, ["Manicure"], "11922222222");
    expect((await who())[1]).toBe(second);
  });

  it("só oferece quem faz todos os serviços", async () => {
    expect(await slots(second, ["Alongamento em gel"]).catch(() => "erro")).toEqual([]);
    await book("13:00", first, ["Alongamento em gel"]);
    expect(await slots(null, ["Alongamento em gel"])).not.toContain("13:00");
    await expect(book("15:00", second, ["Alongamento em gel"], "11933333333")).rejects.toThrow("slot_unavailable");
  });

  it("horário e folga de uma não afetam a outra; folga do salão afeta todas", async () => {
    await asA("insert into working_hours (professional_id, staff_id, weekday, starts, ends) values ($1,$2,2,'13:00','15:00')", [P, second]);
    expect((await slots(second))[0]).toBe("13:00");
    expect((await slots(first))[0]).toBe("09:00");
    await asA("insert into schedule_exceptions (professional_id, staff_id, start_date, end_date, kind) values ($1,$2,$3,$3,'closed')", [P, first, t.day]);
    expect(await slots(first)).toHaveLength(0);
    expect((await slots(null))[0]).toBe("13:00");
    await asA("insert into schedule_exceptions (professional_id, start_date, end_date, kind) values ($1,$2,$2,'closed')", [P, t.day]);
    expect(await slots(null)).toHaveLength(0);
  });

  it("bloqueio vale para uma ou para a equipe toda, inclusive para quem entra depois", async () => {
    await asA("select admin_block($1,$2,$3,'',$4)", [P, `${t.day} 10:00-03`, `${t.day} 11:00-03`, first]);
    expect(await slots(null)).toContain("10:00");
    await asA("select admin_block($1,$2,$3,'almoço')", [P, `${t.day} 14:00-03`, `${t.day} 15:00-03`]);
    await staff("Carla", ["Manicure"]);
    expect(await slots(null)).not.toContain("14:00");
  });

  it("remarca com a mesma profissional, ou troca se a cliente quiser", async () => {
    const tok = token();
    await t.book(["Manicure"], "10:00", { tok });
    const mine = (await who())[0];
    const other = mine === first ? second : first;
    await book("15:00", mine, ["Manicure"], "11922222222");
    await expect(t.as("anon", "select reschedule_appointment($1,$2)", [tok, `${t.day} 15:00-03`])).rejects.toThrow("slot_unavailable");
    await t.as("anon", "select reschedule_appointment($1,$2,$3)", [tok, `${t.day} 15:00-03`, other]);
    expect((await who())[0]).toBe(other);
  });

  it("o painel transfere um horário e não desativa a última", async () => {
    await book("10:00", first);
    const id = (await t.q("select id from appointments"))[0].id;
    await asA("select admin_save_booking($1,$2,$3,$4,'Cliente Teste','11988887777','','',false,$5)", [P, id, t.ids(["Manicure"]), `${t.day} 10:00-03`, second]);
    expect((await who())[0]).toBe(second);
    await staff("Bia", ["Manicure"], second, false);
    await expect(staff("Dona", ["Manicure"], first, false)).rejects.toThrow("last_staff");
  });

  it("com uma só, a confirmação não cita o nome; com duas, cita", async () => {
    const tok = token();
    await t.book(["Manicure"], "10:00", { tok });
    const read = async () => (await t.as("anon", "select get_appointment($1) a", [tok]))[0].a;
    expect((await read()).staff).toBeTruthy();
    await t.q("update staff set active = false where id <> (select staff_id from appointments limit 1)");
    expect((await read()).staff).toBeNull();
  });

  it("outro salão não vê nem mexe na equipe", async () => {
    await expect(t.as("authenticated", "select admin_save_staff($1,null,'Invasora','',true,0,'{}')", [P], OTHER)).rejects.toThrow("not_allowed");
    expect(await t.as("authenticated", "select * from staff", [], OTHER)).toHaveLength(0);
    await expect(t.as("anon", "select * from staff")).rejects.toThrow();
  });
});
