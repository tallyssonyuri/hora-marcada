import { describe, expect, it, beforeEach } from "vitest";
import { testDb, ADMIN, OTHER, P, token } from "./db";

// Acesso limitado da profissional da equipe (OTHER é a conta dela).
const t = testDb("hm_acesso");
let owner = "", bia = "";
const asA = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, ADMIN);
const asBia = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, OTHER);
const agenda = async () => (await asBia("select staff_agenda($1,$2) a", [`${t.day} 00:00-03`, `${t.day} 23:59-03`])).map((r) => r.a);
const book = (time: string, who: string, phone = "11988887777") =>
  t.as("service_role", "select book_appointment($1,$2,$3,'Cliente Teste',$4,'','',$5,true,null,'',$6) id",
    [P, t.ids(["Manicure"]), `${t.day} ${time}-03`, phone, token(), who]).then((r) => r[0].id as string);
const link = async () => {
  const tok = token();
  await asA("select admin_invite_staff($1,$2,$3)", [P, bia, tok]);
  await asBia("select accept_invite($1)", [tok]);
};

beforeEach(async () => {
  owner = (await t.q("select id from staff where professional_id = $1 order by position, created_at limit 1", [P]))[0].id;
  await t.q("delete from staff where id <> $1", [owner]);
  bia = (await asA("select admin_save_staff($1,null,'Bia','',true,1,$2) id", [P, t.ids(["Manicure"])]))[0].id;
});

describe("acesso da profissional", () => {
  it("vê só a própria agenda", async () => {
    await link();
    await book("10:00", owner);
    await book("14:00", bia, "11911111111");
    const list = await agenda();
    expect(list).toHaveLength(1);
    expect(list[0].phone).toBe("11911111111");
  });

  it("não alcança nada do painel principal", async () => {
    await link();
    await book("10:00", owner);
    for (const table of ["clients", "appointments", "staff", "professionals", "services_log"].slice(0, 4))
      expect(await asBia(`select * from ${table}`), table).toHaveLength(0);
    expect(await asBia("update professionals set name = 'x' returning id")).toHaveLength(0);
    expect(await asBia("update services set price_cents = 1 returning id")).toHaveLength(0);
    await expect(asBia("select admin_save_staff($1,null,'Eu','',true,0,'{}')", [P])).rejects.toThrow("not_allowed");
    await expect(asBia("select admin_invite($1,$2)", [P, token()])).rejects.toThrow("not_allowed");
    await expect(asBia("select admin_block($1,$2,$3,'')", [P, `${t.day} 16:00-03`, `${t.day} 17:00-03`])).rejects.toThrow("not_allowed");
  });

  it("conclui e cancela só o que é dela", async () => {
    await link();
    const hers = await book("14:00", bia), notHers = await book("10:00", owner, "11911111111");
    await expect(asBia("select staff_set_status($1,'completed')", [notHers])).rejects.toThrow("not_found");
    await asBia("select staff_set_status($1,'cancelled','imprevisto')", [hers]);
    expect((await t.q("select cancelled_by from appointments where id = $1", [hers]))[0].cancelled_by).toBe("admin");
  });

  it("bloqueia só o próprio horário e não libera o da equipe toda", async () => {
    await link();
    await asBia("select staff_block($1,$2,'médico')", [`${t.day} 16:00-03`, `${t.day} 17:00-03`]);
    expect((await t.q("select staff_id from appointments where kind='block'"))[0].staff_id).toBe(bia);
    await asA("select admin_block($1,$2,$3,'')", [P, `${t.day} 09:00-03`, `${t.day} 10:00-03`]);
    const team = (await agenda()).find((a) => a.team_block);
    await expect(asBia("select staff_set_status($1,'cancelled')", [team.id])).rejects.toThrow("not_found");
  });

  it("perde o acesso ao ser desativada ou quando o salão retira", async () => {
    await link();
    await asA("select admin_save_staff($1,$2,'Bia','',false,1,'{}')", [P, bia]);
    await expect(agenda()).rejects.toThrow("not_allowed");
    await asA("select admin_save_staff($1,$2,'Bia','',true,1,'{}')", [P, bia]);
    expect(await agenda()).toEqual([]);
    await asA("select admin_revoke_staff($1,$2)", [P, bia]);
    await expect(agenda()).rejects.toThrow("not_allowed");
  });

  it("o convite dela não a torna administradora, e a administradora não o aceita", async () => {
    const tok = token();
    await asA("select admin_invite_staff($1,$2,$3)", [P, bia, tok]);
    await expect(asA("select accept_invite($1)", [tok])).rejects.toThrow("already_admin");
    await asBia("select accept_invite($1)", [tok]);
    expect(await t.q("select * from admins where user_id = $1", [OTHER])).toHaveLength(0);
    await expect(asBia("select admin_invite_staff($1,$2,$3)", [P, bia, token()])).rejects.toThrow("not_allowed");
  });
});
