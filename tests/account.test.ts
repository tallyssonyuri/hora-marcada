import { describe, expect, it } from "vitest";
import { testDb, token, ADMIN, OTHER } from "./db";

const t = testDb("hm_conta");
const claim = (tok: string, user: string) => t.as("authenticated", "select claim_appointment($1)", [tok], user);
const mine = (user: string) => t.as("authenticated", "select my_appointments() a", [], user);
const contact = async (user: string) => (await t.as("authenticated", "select my_contact() c", [], user))[0].c;

describe("conta da cliente", () => {
  it("guarda o horário de quem tem o link e devolve os dados só para essa conta", async () => {
    const tok = token();
    await t.book(["Manicure"], "09:00", { tok, phone: "11977776666" });
    await claim(tok, OTHER);
    await claim(tok, OTHER); // repetir não dá erro
    expect(await mine(OTHER)).toHaveLength(1);
    expect(await contact(OTHER)).toEqual({ name: "Cliente Teste", phone: "11977776666", birthday: null });
    expect(await contact(ADMIN)).toBeNull();
  });

  it("guarda aniversário e promoções, sem trocar a data já gravada, e a exclusão apaga", async () => {
    const tok = token(), save = (birthday: string, optin: boolean) => t.as("service_role", "select save_client_marketing($1,$2,$3)", [tok, birthday, optin]);
    await t.book(["Manicure"], "09:00", { tok });
    await save("1990-05-20", true);
    await save("2000-01-01", false);
    const read = async () => (await t.q("select id, to_char(birthday,'YYYY-MM-DD') birthday, promo_optin_at is not null promo from clients"))[0];
    expect(await read()).toMatchObject({ birthday: "1990-05-20", promo: true });
    await expect(t.as("anon", "select save_client_marketing($1,'1990-01-01',true)", [tok])).rejects.toThrow("permission denied");
    await t.q("update appointments set status='cancelled'");
    await t.as("authenticated", "select admin_erase_client($1)", [(await read()).id], ADMIN);
    expect(await read()).toMatchObject({ birthday: null, promo: false });
  });

  it("foto de inspiração: só o servidor grava, pelo link, e a exclusão tira a referência", async () => {
    const tok = token();
    const [{ id }] = await t.book(["Manicure"], "09:00", { tok });
    await expect(t.as("anon", "select set_inspiration($1,true)", [tok])).rejects.toThrow("permission denied");
    await expect(t.as("authenticated", "select inspiration_of($1)", [tok], OTHER)).rejects.toThrow("permission denied");
    await t.as("service_role", "select set_inspiration($1,true)", [tok]);
    const read = async () => (await t.q("select inspiration, client_id from appointments where id=$1", [id]))[0];
    const { inspiration, client_id } = await read();
    expect(inspiration).toMatch(new RegExp(`^[0-9a-f-]+/${id}\\.jpg$`));
    await expect(t.as("service_role", "select set_inspiration($1,true)", [token()])).rejects.toThrow("not_allowed");
    await t.q("update appointments set status='cancelled'");
    await expect(t.as("service_role", "select set_inspiration($1,true)", [tok])).rejects.toThrow("not_allowed");
    await t.as("authenticated", "select admin_erase_client($1)", [client_id], ADMIN);
    expect((await read()).inspiration).toBe("");
  });

  it("não troca de conta nem aceita link errado ou visitante", async () => {
    const tok = token();
    await t.book(["Manicure"], "09:00", { tok });
    await claim(tok, OTHER);
    await expect(claim(tok, ADMIN)).rejects.toThrow("not_allowed");
    await expect(claim(token(), OTHER)).rejects.toThrow("not_allowed");
    await expect(t.as("anon", "select claim_appointment($1)", [tok])).rejects.toThrow("permission denied");
    await expect(t.as("anon", "select my_contact()")).rejects.toThrow("permission denied");
  });
});
