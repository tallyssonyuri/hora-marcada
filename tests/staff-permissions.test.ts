import { describe, expect, it, beforeEach } from "vitest";
import { testDb, ADMIN, OTHER, P, token } from "./db";

// Permissões da profissional da equipe (OTHER é a conta dela).
const t = testDb("hm_permissoes");
let owner = "", bia = "";
const asA = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, ADMIN);
const asBia = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, OTHER);
const allow = (...p: string[]) => asA("select admin_set_permissions($1,$2,$3)", [P, bia, p]);
const range = () => [`${t.day} 00:00-03`, `${t.day} 23:59-03`];
const book = (time: string, who: string, phone = "11988887777") =>
  t.as("service_role", "select book_appointment($1,$2,$3,'Cliente Teste',$4,'','',$5,true,null,'',$6) id",
    [P, t.ids(["Manicure"]), `${t.day} ${time}-03`, phone, token(), who]);
const save = (who: string, time: string, force = false, id: string | null = null) =>
  asBia("select admin_save_booking($1,$2,$3,$4,'Nova Cliente','11955554444','','',$5,$6) id",
    [P, id, t.ids(["Manicure"]), `${t.day} ${time}-03`, force, who]);
const newService = () => asBia("insert into services (professional_id,name,price_cents,duration_minutes) values ($1,'Blindagem',9000,60) returning id", [P]);
const hours = (who: string | null) => asBia("insert into working_hours (professional_id,staff_id,weekday,starts,ends) values ($1,$2,0,'10:00','12:00') returning id", [P, who]);

beforeEach(async () => {
  owner = (await t.q("select id from staff where professional_id = $1 order by position, created_at limit 1", [P]))[0].id;
  await t.q("delete from staff where id <> $1", [owner]);
  await t.q("delete from services where name = 'Blindagem'");
  await t.q("delete from working_hours where staff_id is not null");
  await t.q("update services set price_cents = 5000 where name = 'Manicure'");
  bia = (await asA("select admin_save_staff($1,null,'Bia','',true,1,$2) id", [P, t.ids(["Manicure"])]))[0].id;
  const tok = token();
  await asA("select admin_invite_staff($1,$2,$3)", [P, bia, tok]);
  await asBia("select accept_invite($1)", [tok]);
});

describe("permissões da profissional", () => {
  it("começa sem nenhuma", async () => {
    await expect(asBia("select staff_report($1,$2,false)", range())).rejects.toThrow("not_allowed");
    await expect(asBia("select staff_report($1,$2,true)", range())).rejects.toThrow("not_allowed");
    await expect(asBia("select staff_team_agenda($1,$2)", range())).rejects.toThrow("not_allowed");
    await expect(save(bia, "10:00")).rejects.toThrow("not_allowed");
    await expect(newService()).rejects.toThrow(/row-level security/);
    await expect(hours(bia)).rejects.toThrow(/row-level security/);
    expect(await asBia("update services set price_cents = 1 returning id")).toHaveLength(0);
  });

  it("só a administradora muda permissões", async () => {
    await expect(asBia("select admin_set_permissions($1,$2,$3)", [P, bia, ["salon_revenue"]])).rejects.toThrow("not_allowed");
    await expect(allow("tudo")).rejects.toThrow(/check constraint/);
  });

  it("separa o faturamento próprio do geral", async () => {
    await book("10:00", owner);
    await book("14:00", bia, "11911111111");
    await allow("own_revenue");
    expect(await asBia("select staff_report($1,$2,false)", range())).toHaveLength(1);
    await expect(asBia("select staff_report($1,$2,true)", range())).rejects.toThrow("not_allowed");
    await allow("salon_revenue");
    expect(await asBia("select staff_report($1,$2,true)", range())).toHaveLength(2);
    await expect(asBia("select staff_report($1,$2,false)", range())).rejects.toThrow("not_allowed");
  });

  it("vê a agenda das colegas sem telefone", async () => {
    await book("10:00", owner);
    await allow("team_agenda");
    const [row] = await asBia("select staff_team_agenda($1,$2) a", range());
    expect(row.a.name).toBe("Cliente Teste");
    expect(JSON.stringify(row.a)).not.toContain("11988887777");
    expect(await asBia("select * from clients")).toHaveLength(0);
  });

  it("marca só na própria agenda, dentro do expediente e sem alterar os existentes", async () => {
    await allow("book");
    const [{ id }] = await save(bia, "10:00");
    await expect(save(owner, "14:00")).rejects.toThrow("not_allowed");
    await expect(save(bia, "22:00")).rejects.toThrow("outside_hours");
    await expect(save(bia, "22:00", true)).rejects.toThrow("not_allowed");
    await expect(save(bia, "15:00", false, id)).rejects.toThrow("not_allowed");
    await expect(save(bia, "10:00")).rejects.toThrow("slot_unavailable");
  });

  it("muda serviços e valores só quando liberado", async () => {
    await allow("services");
    expect(await asBia("update services set price_cents = 6000 where name = 'Manicure' returning id")).toHaveLength(1);
    expect(await newService()).toHaveLength(1);
    expect(await asBia("update professionals set name = 'x' returning id")).toHaveLength(0);
    await allow();
    expect(await asBia("update services set price_cents = 1 returning id")).toHaveLength(0);
  });

  it("muda só o próprio expediente", async () => {
    await allow("hours");
    expect(await hours(bia)).toHaveLength(1);
    await expect(hours(owner)).rejects.toThrow(/row-level security/);
    await expect(hours(null)).rejects.toThrow(/row-level security/);
    expect(await asBia("select * from working_hours where staff_id is distinct from $1", [bia])).toHaveLength(0);
    expect(await asBia("delete from working_hours where staff_id is null returning id")).toHaveLength(0);
  });

  it("perde tudo quando é desativada", async () => {
    await allow("salon_revenue", "services");
    await asA("select admin_save_staff($1,$2,'Bia','',false,1,'{}')", [P, bia]);
    await expect(asBia("select staff_report($1,$2,true)", range())).rejects.toThrow("not_allowed");
    expect(await asBia("update services set price_cents = 1 returning id")).toHaveLength(0);
  });
});
